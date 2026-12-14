"""Teste T12 (auth) și T13 (roluri).

    pytest -q                                   # doar testele fără BD
    TEST_DATABASE_URL=postgresql://... pytest   # + fluxurile complete pe o bază de test
"""
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app  # noqa: E402
from app.config import ConfigTest  # noqa: E402
from app.db import tranzactie  # noqa: E402
from app.securitate import autentificat, doar_admin, verifica_parola, hash_parola  # noqa: E402

DB_URL = os.getenv("TEST_DATABASE_URL")
cu_bd = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL nesetat")


def _app(db_url=None, **extra):
    cfg = type("Cfg", (ConfigTest,), {"DATABASE_URL": db_url, **extra})
    app = create_app(cfg)

    @app.get("/api/_test/privat")
    @autentificat
    def _privat():
        return {"ok": True}

    @app.get("/api/_test/admin")
    @doar_admin
    def _admin():
        return {"ok": True}

    return app


# ------------------------------------------------------------------ fără BD
def test_parola_bcrypt():
    h = hash_parola("parola-sigura")
    assert len(h) == 60 and h.startswith("$2b$")
    assert verifica_parola("parola-sigura", h)
    assert not verifica_parola("alta-parola", h)
    assert not verifica_parola("orice", None)


@pytest.mark.parametrize("antet", [None, "Bearer", "Basic abc", "Bearer    "])
def test_fara_token_401(antet):
    h = {"Authorization": antet} if antet else {}
    r = _app().test_client().get("/api/_test/privat", headers=h)
    assert r.status_code == 401 and r.json["eroare"]["cod"] == "NEAUTENTIFICAT"


def test_token_semnat_gresit_401():
    tok = jwt.encode({"sub": "1", "ver": 0, "iat": 0, "exp": 9999999999}, "alt-secret-" + "y" * 40, "HS256")
    r = _app().test_client().get("/api/_test/privat", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 401 and r.json["eroare"]["cod"] == "TOKEN_INVALID"


def test_token_expirat_401():
    acum = datetime.now(timezone.utc)
    tok = jwt.encode({"sub": "1", "ver": 0, "iat": acum - timedelta(hours=9), "exp": acum - timedelta(hours=1)},
                     ConfigTest.JWT_SECRET, "HS256")
    r = _app().test_client().get("/api/_test/admin", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 401 and r.json["eroare"]["cod"] == "TOKEN_EXPIRAT"


def test_token_alg_none_respins():
    tok = jwt.encode({"sub": "1", "ver": 0, "iat": 0, "exp": 9999999999}, None, algorithm="none")
    r = _app().test_client().get("/api/_test/privat", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 401


def test_inregistrare_validare_fara_bd():
    r = _app().test_client().post("/api/auth/inregistrare",
                                  json={"email": "nu-e-email", "nume_afisat": "A", "parola": "scurt"})
    assert r.status_code == 400
    assert set(r.json["eroare"]["campuri"]) == {"email", "nume_afisat", "parola"}


def test_limitare_rata_login():
    app = _app(RATELIMIT_ENABLED=True)
    c = app.test_client()
    coduri = [c.post("/api/auth/autentificare", json={}).status_code for _ in range(11)]
    assert coduri[:10] == [400] * 10 and coduri[10] == 429


# ------------------------------------------------------------------ cu BD
@pytest.fixture(scope="module")
def app_bd():
    app = _app(DB_URL)
    yield app
    with app.app_context(), tranzactie() as conn:
        conn.execute("delete from app.utilizatori where email like 'test-%%@exemplu.ro'")


def _cont_nou(c, parola="parola-de-test"):
    email = f"test-{uuid.uuid4().hex[:10]}@exemplu.ro"
    r = c.post("/api/auth/inregistrare", json={"email": email.upper(), "nume_afisat": "  Ada   Test ", "parola": parola})
    assert r.status_code == 201, r.json
    return email, r.json["token"], r.json["utilizator"]


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


@cu_bd
def test_inregistrare_si_profil(app_bd):
    c = app_bd.test_client()
    email, tok, u = _cont_nou(c)
    assert u["email"] == email and u["nume_afisat"] == "Ada Test" and u["rol"] == "user"
    assert "parola_hash" not in u and "versiune_token" not in u
    r = c.get("/api/auth/profil", headers=_h(tok))
    assert r.status_code == 200 and r.json["utilizator"]["id"] == u["id"]


@cu_bd
def test_email_duplicat_409(app_bd):
    c = app_bd.test_client()
    email, _, _ = _cont_nou(c)
    r = c.post("/api/auth/inregistrare", json={"email": email, "nume_afisat": "Altcineva", "parola": "parola-de-test"})
    assert r.status_code == 409 and r.json["eroare"]["cod"] == "EMAIL_EXISTENT"


@cu_bd
def test_autentificare(app_bd):
    c = app_bd.test_client()
    email, _, _ = _cont_nou(c)
    ok = c.post("/api/auth/autentificare", json={"email": email.upper(), "parola": "parola-de-test"})
    assert ok.status_code == 200 and ok.json["token"]
    gresit = c.post("/api/auth/autentificare", json={"email": email, "parola": "gresita!!"})
    inexistent = c.post("/api/auth/autentificare", json={"email": "nimeni@exemplu.ro", "parola": "gresita!!"})
    assert gresit.status_code == inexistent.status_code == 401
    assert gresit.json == inexistent.json  # nu dezvăluim dacă emailul există


@cu_bd
def test_actualizeaza_profil(app_bd):
    c = app_bd.test_client()
    _, tok, _ = _cont_nou(c)
    r = c.patch("/api/auth/profil", headers=_h(tok), json={"nume_afisat": "Ada", "vizibilitate_harta": "public"})
    assert r.status_code == 200
    assert r.json["utilizator"]["nume_afisat"] == "Ada" and r.json["utilizator"]["vizibilitate_harta"] == "public"
    rau = c.patch("/api/auth/profil", headers=_h(tok), json={"vizibilitate_harta": "toti", "rol": "admin"})
    assert rau.status_code == 400 and "vizibilitate_harta" in rau.json["eroare"]["campuri"]


@cu_bd
def test_schimba_parola_invalideaza_tokenurile_vechi(app_bd):
    c = app_bd.test_client()
    email, tok_vechi, _ = _cont_nou(c)
    gresit = c.post("/api/auth/schimba-parola", headers=_h(tok_vechi),
                    json={"parola_curenta": "nu-e-asta", "parola_noua": "parola-noua-123"})
    assert gresit.status_code == 401
    r = c.post("/api/auth/schimba-parola", headers=_h(tok_vechi),
               json={"parola_curenta": "parola-de-test", "parola_noua": "parola-noua-123"})
    assert r.status_code == 200
    assert c.get("/api/auth/profil", headers=_h(tok_vechi)).status_code == 401
    assert c.get("/api/auth/profil", headers=_h(r.json["token"])).status_code == 200
    assert c.post("/api/auth/autentificare", json={"email": email, "parola": "parola-noua-123"}).status_code == 200


@cu_bd
def test_deconectare_toate(app_bd):
    c = app_bd.test_client()
    _, tok, _ = _cont_nou(c)
    assert c.post("/api/auth/deconectare-toate", headers=_h(tok)).status_code == 204
    assert c.get("/api/auth/profil", headers=_h(tok)).status_code == 401


@cu_bd
def test_roluri_si_blocare(app_bd):
    c = app_bd.test_client()
    email, tok, u = _cont_nou(c)
    assert c.get("/api/_test/admin", headers=_h(tok)).status_code == 403

    with app_bd.app_context(), tranzactie() as conn:
        conn.execute("update app.utilizatori set rol = 'admin' where id = %s", (u["id"],))
    # rolul se citește din BD: același token (emis ca 'user') are acum acces de admin
    assert c.get("/api/_test/admin", headers=_h(tok)).status_code == 200

    with app_bd.app_context(), tranzactie() as conn:
        conn.execute("update app.utilizatori set blocat = true where id = %s", (u["id"],))
    r = c.get("/api/_test/privat", headers=_h(tok))
    assert r.status_code == 403 and r.json["eroare"]["cod"] == "CONT_BLOCAT"
    r = c.post("/api/auth/autentificare", json={"email": email, "parola": "parola-de-test"})
    assert r.status_code == 403 and r.json["eroare"]["cod"] == "CONT_BLOCAT"
