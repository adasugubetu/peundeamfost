"""Teste T16 — /api/locatii. Necesită TEST_DATABASE_URL (schema + teritorii + 03_tara_judet.sql)."""
import os
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app  # noqa: E402
from app.config import ConfigTest  # noqa: E402
from app.db import tranzactie  # noqa: E402

DB_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL nesetat")


@pytest.fixture(scope="module")
def app():
    a = create_app(type("Cfg", (ConfigTest,), {"DATABASE_URL": DB_URL}))
    yield a
    with a.app_context(), tranzactie() as conn:
        conn.execute("delete from app.utilizatori where email like 'test-loc-%%@exemplu.ro'")
        conn.execute("delete from app.obiective where nume = 'Test T16 Peleș'")


@pytest.fixture()
def c(app):
    return app.test_client()


def _cont(c):
    r = c.post("/api/auth/inregistrare", json={"email": f"test-loc-{uuid.uuid4().hex[:8]}@exemplu.ro",
                                              "nume_afisat": "Test", "parola": "parola-de-test"})
    return {"Authorization": f"Bearer {r.json['token']}"}, r.json["utilizator"]["id"]


CLUJ = {"nume": "Piața Unirii", "categorie": "oras", "lon": 23.5899, "lat": 46.7712, "sursa": "click"}


def test_fara_token(c):
    assert c.get("/api/locatii").status_code == 401


def test_crud_complet(c):
    h, _ = _cont(c)
    r = c.post("/api/locatii", headers=h, json={**CLUJ, "rating": 5, "nota": "  frumos ", "data_vizita": "2026-07-01"})
    assert r.status_code == 201, r.json
    loc = r.json["locatie"]
    assert (loc["tara_cod"], loc["judet_cod"], loc["judet"]) == ("ROU", "RO-CJ", "Cluj")
    assert loc["nota"] == "frumos" and loc["data_vizita"] == "2026-07-01"

    # mutarea pin-ului recalculează țara și județul
    r = c.patch(f"/api/locatii/{loc['id']}", headers=h, json={"lon": 2.2945, "lat": 48.8584, "rating": None})
    assert r.status_code == 200
    assert (r.json["locatie"]["tara_cod"], r.json["locatie"]["judet_cod"], r.json["locatie"]["rating"]) == ("FRA", None, None)

    assert len(c.get("/api/locatii", headers=h).json["locatii"]) == 1
    assert c.delete(f"/api/locatii/{loc['id']}", headers=h).status_code == 204
    assert c.get(f"/api/locatii/{loc['id']}", headers=h).status_code == 404


def test_validare(c):
    h, _ = _cont(c)
    maine = (date.today() + timedelta(days=1)).isoformat()
    r = c.post("/api/locatii", headers=h, json={"nume": "", "categorie": "bar", "lon": 200, "lat": 0,
                                                "sursa": "click", "rating": 7, "data_vizita": maine})
    assert r.status_code == 400
    assert {"nume", "categorie", "lon", "rating", "data_vizita"} <= set(r.json["eroare"]["campuri"])
    assert c.post("/api/locatii", headers=h, json={**CLUJ, "sursa": "telepatie"}).status_code == 400


def test_izolare_intre_utilizatori(c):
    h1, _ = _cont(c)
    h2, _ = _cont(c)
    lid = c.post("/api/locatii", headers=h1, json=CLUJ).json["locatie"]["id"]
    assert c.get(f"/api/locatii/{lid}", headers=h2).status_code == 404
    assert c.patch(f"/api/locatii/{lid}", headers=h2, json={"nume": "furat"}).status_code == 404
    assert c.delete(f"/api/locatii/{lid}", headers=h2).status_code == 404
    assert c.get("/api/locatii", headers=h2).json["locatii"] == []


def test_calatorie_straina_respinsa(app, c):
    h1, u1 = _cont(c)
    h2, _ = _cont(c)
    with app.app_context(), tranzactie() as conn:
        cid = conn.execute("insert into app.calatorii (utilizator_id, titlu) values (%s, 'A mea') returning id",
                           (u1,)).fetchone()["id"]
    assert c.post("/api/locatii", headers=h1, json={**CLUJ, "calatorie_id": cid}).status_code == 201
    r = c.post("/api/locatii", headers=h2, json={**CLUJ, "calatorie_id": cid})
    assert r.status_code == 400 and "calatorie_id" in r.json["eroare"]["campuri"]
    assert len(c.get(f"/api/locatii?calatorie_id={cid}", headers=h1).json["locatii"]) == 1


def test_geojson_si_vizitate(c):
    h, _ = _cont(c)
    c.post("/api/locatii", headers=h, json=CLUJ)
    c.post("/api/locatii", headers=h, json={**CLUJ, "nume": "Cetățuia"})
    c.post("/api/locatii", headers=h, json={**CLUJ, "nume": "Luvru", "categorie": "muzeu", "lon": 2.3376, "lat": 48.8606})

    fc = c.get("/api/locatii/geojson", headers=h)
    assert fc.mimetype == "application/geo+json" and len(fc.json["features"]) == 3
    assert fc.json["features"][0]["geometry"]["type"] == "Point"
    assert len(c.get("/api/locatii/geojson?categorie=muzeu", headers=h).json["features"]) == 1

    viz = c.get("/api/locatii/vizitate", headers=h).json
    assert {t["cod_iso3"]: t["nr_locuri"] for t in viz["tari"]} == {"ROU": 2, "FRA": 1}
    assert [(j["cod_iso"], j["nr_locuri"]) for j in viz["judete"]] == [("RO-CJ", 2)]


def test_am_fost_din_catalog(app, c):
    h, uid = _cont(c)
    with app.app_context(), tranzactie() as conn:
        oid = conn.execute(
            """insert into app.obiective (sursa, nume, categorie, geom)
               values ('manual', 'Test T16 Peleș', 'castel', st_setsrid(st_makepoint(25.5426, 45.36), 4326)::geography)
               returning id""").fetchone()["id"]
        conn.execute("insert into app.dorinte (utilizator_id, obiectiv_id) values (%s, %s)", (uid, oid))

    r = c.post("/api/locatii", headers=h, json={"sursa": "catalog", "obiectiv_id": oid, "rating": 5})
    assert r.status_code == 201, r.json
    loc = r.json["locatie"]
    assert (loc["nume"], loc["categorie"], loc["judet_cod"], loc["obiectiv_id"]) == ("Test T16 Peleș", "castel", "RO-PH", oid)

    with app.app_context(), tranzactie() as conn:
        n = conn.execute("select count(*) as n from app.dorinte where utilizator_id = %s", (uid,)).fetchone()["n"]
    assert n == 0  # a ieșit din „Vreau să merg”

    dublu = c.post("/api/locatii", headers=h, json={"sursa": "catalog", "obiectiv_id": oid})
    assert dublu.status_code == 409
    assert c.post("/api/locatii", headers=h, json={"sursa": "catalog", "obiectiv_id": 10**12}).status_code == 404
