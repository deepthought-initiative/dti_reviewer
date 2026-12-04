import os
from pathlib import Path

from flask import Flask
from flask_cors import CORS
from flask_wtf.csrf import CSRFProtect

from routes.auth import init_auth
from storage.db import init_db


def create_app(test_config=None):
    """Create the Flask application and initialize its database and authentication.

    Parameters
    ----------
    test_config : mapping, optional
        These settings override the defaults read from environment variables.
        If omitted, the app reads ``config.py`` from its instance directory.

    Returns
    -------
    flask.Flask
        The app is ready to handle login and API requests.

    Raises
    ------
    ValueError
        The app raises this error if ``SECRET_KEY`` is missing, ``AUTH_MODE``
        is invalid, or required external login settings are missing.

    Notes
    -----
    This function also creates the database directory and user table.
    """
    app = Flask(__name__, instance_relative_config=True)
    CORS(app, origins="*")
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("SECRET_KEY"),
        DATABASE=os.environ.get("DATABASE", str(Path(app.instance_path) / "reviewer.sqlite")),
        AUTH_MODE=os.environ.get("AUTH_MODE", "local"),
        APPLICATION_ROOT=os.environ.get("APP_BASE_PATH", "/").rstrip("/") + "/",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=(
            os.environ.get("SESSION_COOKIE_SECURE", "false").lower() == "true"
        ),
        WTF_CSRF_CHECK_DEFAULT=False,
    )
    for key in ("OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "OIDC_METADATA_URL", "OIDC_REDIRECT_URI"):
        app.config[key] = os.environ.get(key)
    if test_config is None:
        app.config.from_pyfile("config.py", silent=True)
    else:
        app.config.from_mapping(test_config)
    if not app.config["SECRET_KEY"]:
        raise ValueError(
            "Set SECRET_KEY to a persistent random secret before starting the backend"
        )

    CSRFProtect(app)
    init_db(app)
    init_auth(app)

    from routes.api import api_bp
    from routes.panel_presets import panel_presets_bp
    from routes.exports import exports_bp
    from routes.panels import panels_bp
    app.register_blueprint(exports_bp)
    app.register_blueprint(api_bp)
    app.register_blueprint(panel_presets_bp)
    app.register_blueprint(panels_bp)
    return app


app = create_app()
