import sqlite3
from secrets import token_hex

from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_required
from werkzeug.security import generate_password_hash

from storage.db import get_db


admin_bp = Blueprint("admin", __name__, url_prefix="/admin/users")


@admin_bp.before_request
@login_required
def require_admin():
    """Require a logged-in admin for every route in this blueprint."""
    if not current_user.is_admin:
        return jsonify(message="Admin access required"), 403


@admin_bp.after_request
def no_cache(response):
    """Tell the browser not to cache *response*, and return it."""
    response.headers["Cache-Control"] = "no-store"
    return response


@admin_bp.route("", methods=["GET", "POST"])
def users():
    """
    List users or create a local user at ``/auth/admin/users``.

    ``GET`` returns every user. ``POST`` takes a JSON body with
    ``username``, ``password`` and an optional boolean ``is_admin``,
    and works only in local login mode.

    Returns
    -------
    flask.Response or tuple of (flask.Response, int)
        ``GET`` returns ``{"users": [...]}``. ``POST`` returns the new
        ``user_id`` with status 201, status 400 for invalid input or
        OIDC mode, or status 409 if the username already exists.
    """
    db = get_db()

    if request.method == "GET":
        rows = db.execute(
            "SELECT id, username, issuer, subject, is_admin, is_blocked, "
            "password_hash IS NOT NULL AS is_local FROM users ORDER BY id"
        ).fetchall()
        return jsonify(users=[dict(row) for row in rows])

    if current_app.config["AUTH_MODE"] != "local":
        return jsonify(message="Use your identity provider to create users"), 400
    data = request.get_json()

    if not isinstance(data, dict):
        return jsonify(message="Expected a JSON object"), 400

    username = data.get("username")
    password = data.get("password")
    is_admin = data.get("is_admin", False)

    if not isinstance(username, str) or not username.strip():
        return jsonify(message="Username is required"), 400
    if not isinstance(password, str) or not password:
        return jsonify(message="Password is required"), 400
    if type(is_admin) is not bool:
        return jsonify(message="is_admin must be a boolean"), 400

    try:
        with db:
            result = db.execute(
                "INSERT INTO users (username, password_hash, session_id, is_admin) "
                "VALUES (?, ?, ?, ?)",
                (username.strip(), generate_password_hash(password),
                 token_hex(32), is_admin),
            )
    except sqlite3.IntegrityError:
        return jsonify(message="Username already exists"), 409
        
    return jsonify(user_id=result.lastrowid), 201


@admin_bp.route(
    "/<int:user_id>", methods=["PATCH", "DELETE"]
)
def update_user(user_id):
    """
    Change or remove the user *user_id* at ``/auth/admin/users/<user_id>``.

    ``PATCH`` takes one of ``{"is_admin": bool}``,
    ``{"is_blocked": bool}`` or ``{"password": ..., "confirm_password": ...}``.
    Blocking and password resets replace the user's session ID, which
    logs them out. Password resets work only for local accounts.
    ``DELETE`` removes a local account. An OIDC account is blocked
    instead, because the next external login would create it again.
    Admins cannot use these routes to remove their own admin access,
    block or delete themselves, or reset their own password.

    Parameters
    ----------
    user_id : int
        ID of the user to change.

    Returns
    -------
    tuple of (str or flask.Response, int)
        An empty 204 response on success, status 400 for invalid input
        or a change to the admin's own account, or status 404 if the
        user does not exist or the action does not apply to the account.
    """
    if request.method == "DELETE" and user_id == current_user.id:
        return jsonify(message="You cannot delete your own account"), 400
    db = get_db()
    if request.method == "PATCH":
        data = request.get_json()
        if not isinstance(data, dict):
            return jsonify(message="Expected a JSON object"), 400
        if "is_admin" in data:
            is_admin = data["is_admin"]
            if set(data) != {"is_admin"} or type(is_admin) is not bool:
                return jsonify(
                    message="Provide only a boolean is_admin"
                ), 400
            if not is_admin and user_id == current_user.id:
                return jsonify(message="You cannot remove your own admin access"), 400
            with db:
                result = db.execute(
                    "UPDATE users SET is_admin = ? WHERE id = ?",
                    (is_admin, user_id),
                )
        elif "is_blocked" in data:
            blocked = data["is_blocked"]
            if type(blocked) is not bool or "password" in data:
                return jsonify(message="Provide only a boolean is_blocked"), 400
            if blocked and user_id == current_user.id:
                return jsonify(message="You cannot block your own account"), 400
            with db:
                result = db.execute(
                    "UPDATE users SET is_blocked = ?, session_id = ? "
                    "WHERE id = ?",
                    (blocked, token_hex(32), user_id),
                )
        else:
            if user_id == current_user.id:
                return jsonify(
                    message="Change your own password from Account"
                ), 400
            password = data.get("password")
            if not isinstance(password, str) or not password:
                return jsonify(message="Password is required"), 400
            if data.get("confirm_password") != password:
                return jsonify(message="New passwords do not match"), 400
            with db:
                result = db.execute(
                    "UPDATE users SET password_hash = ?, session_id = ? "
                    "WHERE id = ? AND password_hash IS NOT NULL",
                    (generate_password_hash(password), token_hex(32), user_id),
                )
    else:
        with db:
            result = db.execute(
                "DELETE FROM users WHERE id = ? AND password_hash IS NOT NULL",
                (user_id,),
            )
            if not result.rowcount:
                result = db.execute(
                    "UPDATE users SET is_blocked = 1, session_id = ? "
                    "WHERE id = ? AND password_hash IS NULL",
                    (token_hex(32), user_id),
                )
    if not result.rowcount:
        return jsonify(
            message="User not found or action unavailable for this account"
        ), 404
    return "", 204
