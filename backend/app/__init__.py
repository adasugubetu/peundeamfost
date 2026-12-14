"""PeUndeAmFost — API REST (Flask, app factory)."""
from __future__ import annotations

from flask import Flask
from flask_cors import CORS

from .config import Config
from .db import init_db
from .erori import init_erori
from .extensii import limiter

# (nume modul, prefix URL) — câte un Blueprint pe domeniu, conform Documentației §4.3
BLUEPRINTS = [
    ("sanatate", "/api"),
    ("auth", "/api/auth"),
    ("locatii", "/api/locatii"),
    ("calatorii", "/api/calatorii"),
    ("obiective", "/api/obiective"),
    ("statistici", "/api/statistici"),
    ("insigne", "/api/insigne"),
    ("recomandari", "/api/recomandari"),
    ("geocodare", "/api/geocodare"),
    ("prieteni", "/api/prieteni"),
    ("harti", "/api/harti"),
    ("raportari", "/api/raportari"),
    ("admin", "/api/admin"),
]


def create_app(config: type[Config] | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(config or Config)
    app.json.ensure_ascii = False
    app.json.sort_keys = False

    if not app.config.get("JWT_SECRET") and not app.config.get("TESTING"):
        app.logger.warning("JWT_SECRET nu e setat în .env")

    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
         allow_headers=["Authorization", "Content-Type"])

    init_erori(app)
    limiter.init_app(app)
    init_db(app)

    from importlib import import_module

    for nume, prefix in BLUEPRINTS:
        bp = import_module(f".blueprints.{nume}", __name__).bp
        app.register_blueprint(bp, url_prefix=prefix)

    return app
