"""Teste pentru scheletul M1.

    pytest -q                                   # fără BD: structură + format erori
    TEST_DATABASE_URL=postgresql://... pytest   # + /api/sanatate pe o bază de test cu schema aplicată
"""
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import BLUEPRINTS, create_app  # noqa: E402
from app.config import ConfigTest  # noqa: E402
from app.erori import ApiError  # noqa: E402


def _app(db_url=None):
    cfg = type("Cfg", (ConfigTest,), {"DATABASE_URL": db_url})
    app = create_app(cfg)

    @app.get("/api/_test_eroare")
    def _eroare():
        raise ApiError("VALIDARE", "Date invalide", 400, {"rating": "între 1 și 5"})

    return app


def test_toate_blueprinturile_inregistrate():
    app = _app()
    assert {n for n, _ in BLUEPRINTS} <= set(app.blueprints)
    assert len(app.blueprints) == 13


def test_format_eroare_api():
    r = _app().test_client().get("/api/_test_eroare")
    assert r.status_code == 400
    assert r.json == {"eroare": {"cod": "VALIDARE", "mesaj": "Date invalide",
                                 "campuri": {"rating": "între 1 și 5"}}}


def test_404_uniform():
    r = _app().test_client().get("/api/nu-exista")
    assert r.status_code == 404 and r.json["eroare"]["cod"] == "NEGASIT"


def test_fara_bd_raspunde_503():
    r = _app().test_client().get("/api/sanatate")
    assert r.status_code == 503 and r.json["eroare"]["cod"] == "BD_INDISPONIBILA"


def test_cors_doar_pentru_frontend():
    c = _app().test_client()
    ok = c.get("/api/nu-exista", headers={"Origin": "http://localhost:4200"})
    rau = c.get("/api/nu-exista", headers={"Origin": "http://evil.example"})
    assert ok.headers.get("Access-Control-Allow-Origin") == "http://localhost:4200"
    assert "Access-Control-Allow-Origin" not in rau.headers


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL nesetat")
def test_sanatate_cu_bd():
    app = _app(os.environ["TEST_DATABASE_URL"])
    r = app.test_client().get("/api/sanatate")
    assert r.status_code == 200, r.json
    assert r.json["stare"] == "ok" and r.json["bd"]["judete"] == 42
