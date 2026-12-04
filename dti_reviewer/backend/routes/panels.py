import json

from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_required

from routes.admin import no_cache
from storage.db import get_db


panels_bp = Blueprint("panels", __name__, url_prefix="/api/panels")
panels_bp.after_request(no_cache)
COLUMNS = "id, search_id, title, description, selection, created_at, updated_at"


@panels_bp.before_request
@login_required
def protect_panels():
    """Require a logged-in user, and a valid CSRF token for changes."""
    if request.method in {"POST", "PUT", "DELETE"}:
        current_app.extensions["csrf"].protect()


def load(row):
    """Return a panel row as a dict with ``selection`` parsed from JSON."""
    return {**dict(row), "selection": json.loads(row["selection"])}


@panels_bp.get("")
def list_panels():
    """List the current user's panels at ``GET /api/panels``, newest first."""
    rows = get_db().execute(
        f"SELECT {COLUMNS} FROM panels WHERE user_id = ? ORDER BY updated_at DESC",
        (current_user.id,),
    ).fetchall()
    return jsonify(panels=[load(row) for row in rows])


@panels_bp.get("/<int:panel_id>")
def get_panel(panel_id):
    """Return one of the current user's panels, or status 404."""
    row = get_db().execute(
        f"SELECT {COLUMNS} FROM panels WHERE id = ? AND user_id = ?",
        (panel_id, current_user.id),
    ).fetchone()
    if row is None:
        return jsonify(message="Panel not found"), 404
    return jsonify(panel=load(row))


@panels_bp.delete("/<int:panel_id>")
def delete_panel(panel_id):
    """Delete one of the current user's panels."""
    db = get_db()
    with db:
        result = db.execute(
            "DELETE FROM panels WHERE id = ? AND user_id = ?",
            (panel_id, current_user.id),
        )
    if not result.rowcount:
        return jsonify(message="Panel not found"), 404
    return "", 204


@panels_bp.post("")
@panels_bp.put("/<int:panel_id>")
def save_panel(panel_id=None):
    """
    Create or replace one of the current user's panels.

    The JSON body holds ``title`` (1 to 120 characters), ``description``
    (up to 2,000 characters), ``search_id`` (one of the user's searches)
    and ``selection``, an object the frontend owns. People in
    ``selection`` are indexes into the search's ``authors`` list.
    """
    data = request.get_json()
    if not isinstance(data, dict):
        return jsonify(message="Expected a JSON object"), 400
    title, description = data.get("title"), data.get("description", "")
    search_id, selection = data.get("search_id"), data.get("selection")
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
        return jsonify(message="Use a panel name between 1 and 120 characters"), 400
    if not isinstance(description, str) or len(description) > 2000:
        return jsonify(message="Use a description up to 2,000 characters"), 400
    if not isinstance(selection, dict):
        return jsonify(message="Invalid selection"), 400

    db = get_db()
    if db.execute(
        "SELECT id FROM searches WHERE id = ? AND user_id = ?",
        (search_id, current_user.id),
    ).fetchone() is None:
        return jsonify(message="Search not found"), 400

    values = (search_id, title.strip(), description.strip(), json.dumps(selection))
    with db:
        if panel_id is None:
            panel_id = db.execute(
                "INSERT INTO panels (search_id, title, description, selection, user_id) "
                "VALUES (?, ?, ?, ?, ?)",
                (*values, current_user.id),
            ).lastrowid
        elif not db.execute(
            "UPDATE panels SET search_id = ?, title = ?, description = ?, selection = ?, "
            "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') "
            "WHERE id = ? AND user_id = ?",
            (*values, panel_id, current_user.id),
        ).rowcount:
            return jsonify(message="Panel not found"), 404
    return get_panel(panel_id)
