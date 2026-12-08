import json
import logging
from uuid import uuid4

from celery.result import AsyncResult
from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_required

from celery_app import celery
from search.options import validate_options
from search.tasks import initialize_similarity_engine, query_experts_task
from storage.vector_store import save_vector
from storage.db import get_db
from storage.search_history import save_search_state
from routes.admin import no_cache
from storage.paper_metadata import FIRST_YEAR, LAST_YEAR, is_valid_year_range


logger = logging.getLogger(__name__)
api_bp = Blueprint("api", __name__)
api_bp.after_request(no_cache)


@api_bp.before_request
@login_required
def require_login():
    """Require a logged-in user for every route in this blueprint."""
    return None


def get_query(client_ip):
    """
    Read and check the ``abstract`` field of the JSON request body.

    Parameters
    ----------
    client_ip : str
        Address of the client, used only in log messages.

    Returns
    -------
    query : str or None
        The abstract without surrounding whitespace, or None if it is
        invalid.
    error : tuple of (flask.Response, int) or None
        A 400 response that names the problem, or None if the abstract
        is valid.
    """
    data = request.get_json()
    query = data.get("abstract") if data else None

    if query is None:
        logger.warning(f"Missing abstract parameter from {client_ip}")
        return None, (jsonify(message="Missing 'abstract' parameter"), 400)
    if not isinstance(query, str):
        logger.warning(f"Non string abstract received from {client_ip}")
        return None, (jsonify(message="Abstract must be a string"), 400)

    query = query.strip()
    if not query:
        logger.warning(f"Empty abstract received from {client_ip}")
        return None, (jsonify(message="Abstract cannot be empty"), 400)
    if len(query) < 3:
        logger.warning(f"Abstract under three characters from {client_ip}")
        return None, (
            jsonify(message="Abstract too short. Minimum 3 characters"),
            400,
        )

    return query, None


@api_bp.route("/vectorize", methods=["POST"])
def vectorize():
    """
    Turn an abstract into a query vector at ``POST /vectorize``.

    The JSON body holds ``abstract``. The vector is kept in Redis for
    one hour and is passed to `search` by its ID.

    Returns
    -------
    tuple of (flask.Response, int)
        ``{"vector_id": ...}`` with status 201, or status 400 if the
        abstract is missing, empty or shorter than three characters.
    """
    client_ip = request.environ.get("HTTP_X_FORWARDED_FOR", request.remote_addr)
    logger.info(f"Search request received from {client_ip}")

    query, error = get_query(client_ip)
    if error:
        return error

    engine = initialize_similarity_engine()
    vector_id = save_vector(engine.vectorize(query))
    logger.info(f"Query vector {vector_id} created for {client_ip}")
    return jsonify(vector_id=vector_id), 201


@api_bp.route("/search", methods=["POST"])
def search():
    """
    Start a reviewer search at ``POST /search``.

    The JSON body holds ``abstract``, ``vector_id`` (from `vectorize`),
    ``objective``, ``title``, ``year_start``, ``year_end`` and
    ``options`` (see `validate_options`). The search is saved for the
    current user and queued as a Celery task whose ID is the search ID.
    If the task cannot be queued, the search is saved as failed.

    Returns
    -------
    tuple of (flask.Response, int)
        ``{"task_id": ...}`` with status 202, or status 400 with a
        message for invalid input.
    """
    client_ip = request.environ.get("HTTP_X_FORWARDED_FOR", request.remote_addr)
    data = request.get_json()
    vector_id = data.get("vector_id") if data else None
    objective = data.get("objective") if data else None
    title = data.get("title") if data else None

    abstract, error = get_query(client_ip)
    if error:
        return error

    fields = {
        "vector_id": vector_id,
        "objective": objective,
        "title": title,
    }
    for name, value in fields.items():
        if not isinstance(value, str) or not value.strip():
            return jsonify(message=f"Missing '{name}' parameter"), 400

    year_start = data.get("year_start")
    year_end = data.get("year_end")
    if not is_valid_year_range(year_start, year_end):
        message = (
            f"Choose whole years from {FIRST_YEAR} to {LAST_YEAR}, "
            "start before end"
        )
        return jsonify(message=message), 400

    try:
        options = validate_options(data.get("options"))
    except ValueError as error:
        return jsonify(message=str(error)), 400

    search_id = str(uuid4())
    db = get_db()
    db.execute(
        "INSERT INTO searches (id, user_id, title, objective, abstract, progress) VALUES (?, ?, ?, ?, ?, ?)",
        (search_id, current_user.id, title, objective, abstract,
         json.dumps({"options": options})),
    )
    db.commit()
    try:
        query_experts_task.apply_async(
            args=[vector_id, objective, title],
            kwargs={
                "database": current_app.config["DATABASE"],
                "options": options,
                "year_start": year_start,
                "year_end": year_end,
            },
            task_id=search_id,
        )
    except Exception:
        logger.exception("Could not queue search %s", search_id)
        save_search_state(
            current_app.config["DATABASE"],
            search_id,
            "FAILURE",
            error="Search could not be queued. Please start a new search.",
            progress={"options": options},
        )
    return jsonify(message="Task submitted", task_id=search_id), 202


@api_bp.route("/api/history", methods=["GET"])
def search_history():
    """
    List the current user's searches at ``GET /api/history``, newest first.

    Each page holds up to 50 searches. The optional ``before`` query
    parameter takes the ``next_cursor`` of the previous page.

    Returns
    -------
    flask.Response
        ``{"searches": [...], "next_cursor": ...}``, where
        ``next_cursor`` is None on the last page.
    """
    before = request.args.get("before", "9999")
    rows = get_db().execute(
        "SELECT id, title, objective, created_at, state FROM searches "
        "WHERE user_id = ? AND (created_at || id) < ? "
        "ORDER BY (created_at || id) DESC LIMIT 51",
        (current_user.id, before),
    ).fetchall()
    entries = [dict(row) for row in rows[:50]]
    return jsonify(searches=entries, next_cursor=(
        entries[-1]["created_at"] + entries[-1]["id"] if len(rows) > 50 else None
    ))


@api_bp.route("/status/<task_id>", methods=["GET"])
def task_status(task_id):
    """
    Report the state of a search at ``GET /status/<task_id>``.

    A search that is still pending or in progress is checked against
    Celery, and is saved as failed if its task failed or was revoked.

    Parameters
    ----------
    task_id : str
        ID of the search.

    Returns
    -------
    flask.Response or tuple of (flask.Response, int)
        The search fields and ``state``, plus ``results`` on success,
        the progress details while running, or ``message`` on failure.
        Status 404 if the search does not exist or belongs to another
        user.
    """
    row = get_db().execute(
        "SELECT * FROM searches WHERE id = ? AND user_id = ?",
        (task_id, current_user.id),
    ).fetchone()
    if row is None:
        return jsonify(message="Search not found"), 404
    state = row["state"]
    if state in {"PENDING", "PROGRESS"}:
        async_result = AsyncResult(task_id, app=celery)
        if async_result.state in {"FAILURE", "REVOKED"}:
            state = "FAILURE"
            save_search_state(current_app.config["DATABASE"], task_id, state,
                              error="Search was interrupted. Please start a new search.")
    response = {
        "id": row["id"], "title": row["title"], "objective": row["objective"],
        "abstract": row["abstract"], "created_at": row["created_at"], "state": state,
    }
    if row["progress"]:
        response["options"] = json.loads(row["progress"]).get("options")
    if state == "SUCCESS":
        response["results"] = json.loads(row["results"])
        response["options"] = response["results"].get("options")
    elif state == "PROGRESS":
        response.update(json.loads(row["progress"]))
    elif state == "FAILURE":
        response["message"] = row["error"] or "Search was interrupted. Please start a new search."
    return jsonify(response)
