"""Teste T17 — /api/obiective. Necesită TEST_DATABASE_URL (schema + teritorii + 03)."""
import os
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app  # noqa: E402
from app.config import ConfigTest  # noqa: E402
from app.db import tranzactie  # noqa: E402

DB_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL nesetat")

PREFIX = "Test17 "
OBIECTIVE = [  # nume, categorie, lon, lat
    ("Castelul Peleș", "castel", 25.5426, 45.3600),
    ("Castelul Bran", "castel", 25.3672, 45.5149),
    ("Muzeul Național de Artă", "muzeu", 26.0961, 44.4393),
    ("Vârful Omu", "varf", 25.4569, 45.4453),
    ("Turnul Eiffel", "monument", 2.2945, 48.8584),
    ("Ascuns", "altele", 25.0, 45.0),
]


@pytest.fixture(scope="module")
def app():
    a = create_app(type("Cfg", (ConfigTest,), {"DATABASE_URL": DB_URL}))
    with a.app_context(), tranzactie() as conn:
        ids = {}
        for nume, cat, lon, lat in OBIECTIVE:
            ids[nume] = conn.execute(
                """insert into app.obiective (sursa, nume, categorie, geom, activ)
                   values ('manual', %s, %s, st_setsrid(st_makepoint(%s, %s), 4326)::geography, %s) returning id""",
                (PREFIX + nume, cat, lon, lat, nume != "Ascuns")).fetchone()["id"]
    a.config["IDS"] = ids
    yield a
    with a.app_context(), tranzactie() as conn:
        conn.execute("delete from app.utilizatori where email like 'test-ob-%%@exemplu.ro'")
        conn.execute("delete from app.obiective where nume like 'Test17 %%'")


@pytest.fixture()
def c(app):
    return app.test_client()


def _cont(c):
    r = c.post("/api/auth/inregistrare", json={"email": f"test-ob-{uuid.uuid4().hex[:8]}@exemplu.ro",
                                              "nume_afisat": "Test", "parola": "parola-de-test"})
    return {"Authorization": f"Bearer {r.json['token']}"}


def _nume(rows):
    return sorted(r["nume"].removeprefix(PREFIX) for r in rows if r["nume"].startswith(PREFIX))


def test_catalog_public_si_filtre(c):
    toate = c.get("/api/obiective?q=test17").json
    assert _nume(toate["obiective"]) == sorted(n for n, *_ in OBIECTIVE if n != "Ascuns")  # inactivul lipsește
    assert all(o["stare"] is None for o in toate["obiective"])

    assert _nume(c.get("/api/obiective?q=test17&categorie=castel").json["obiective"]) == ["Castelul Bran", "Castelul Peleș"]
    assert _nume(c.get("/api/obiective?q=test17 peles").json["obiective"]) == []  # q e un singur subșir
    assert _nume(c.get("/api/obiective?q=castelul peles").json["obiective"]) == ["Castelul Peleș"]  # fără diacritice
    assert _nume(c.get("/api/obiective?q=test17&judet=RO-BV").json["obiective"]) == ["Castelul Bran"]
    assert _nume(c.get("/api/obiective?q=test17&tara=fra").json["obiective"]) == ["Turnul Eiffel"]
    bbox = c.get("/api/obiective?q=test17&bbox=25.3,45.3,25.6,45.6").json["obiective"]
    assert _nume(bbox) == ["Castelul Bran", "Castelul Peleș", "Vârful Omu"]


def test_validari(c):
    for qs in ("bbox=1,2,3", "categorie=bar", "q=a", "limit=0", "limit=99999", "stare=pierdut"):
        assert c.get(f"/api/obiective?{qs}").status_code == 400, qs
    assert c.get("/api/obiective?stare=dorit").status_code == 401  # stare fără token


def test_limita_si_trunchiere(c):
    r = c.get("/api/obiective?q=test17&limit=2").json
    assert r["total"] == 2 and r["trunchiat"] is True


def test_geojson_si_categorii(c):
    fc = c.get("/api/obiective/geojson?q=test17&categorie=castel,varf")
    assert fc.mimetype == "application/geo+json" and len(fc.json["features"]) == 3
    assert fc.json["features"][0]["geometry"]["type"] == "Point"
    cats = {r["categorie"]: r["obiective"] for r in c.get("/api/obiective/categorii?q=test17").json["categorii"]}
    assert cats == {"castel": 2, "muzeu": 1, "varf": 1, "monument": 1}


def test_dorinte_si_stari(app, c):
    h = _cont(c)
    ids = app.config["IDS"]
    bran, peles = ids["Castelul Bran"], ids["Castelul Peleș"]

    assert c.put(f"/api/obiective/{bran}/dorinta", headers=h).status_code == 201
    assert c.put(f"/api/obiective/{bran}/dorinta", headers=h).status_code == 200
    assert c.put(f"/api/obiective/{ids['Ascuns']}/dorinta", headers=h).status_code == 404
    assert c.put(f"/api/obiective/{bran}/dorinta").status_code == 401

    assert c.post("/api/locatii", headers=h, json={"sursa": "catalog", "obiectiv_id": peles}).status_code == 201
    assert c.put(f"/api/obiective/{peles}/dorinta", headers=h).status_code == 409  # deja vizitat

    stari = {o["nume"].removeprefix(PREFIX): o["stare"] for o in c.get("/api/obiective?q=test17", headers=h).json["obiective"]}
    assert stari["Castelul Bran"] == "dorit" and stari["Castelul Peleș"] == "vizitat" and stari["Turnul Eiffel"] is None
    assert _nume(c.get("/api/obiective?q=test17&stare=nevizitat", headers=h).json["obiective"]) == \
        ["Muzeul Național de Artă", "Turnul Eiffel", "Vârful Omu"]

    d = c.get("/api/obiective/dorinte", headers=h).json["obiective"]
    assert _nume(d) == ["Castelul Bran"] and d[0]["adaugat_la"]

    det = c.get(f"/api/obiective/{peles}", headers=h).json["obiectiv"]
    assert det["stare"] == "vizitat" and det["nr_vizitatori"] == 1 and det["judet_cod"] == "RO-PH"

    assert c.delete(f"/api/obiective/{bran}/dorinta", headers=h).status_code == 204
    assert c.get("/api/obiective/dorinte", headers=h).json["obiective"] == []
    assert c.get(f"/api/obiective/{ids['Ascuns']}").status_code == 404
