"""Teste T18 — /api/calatorii. Necesită TEST_DATABASE_URL (schema + teritorii + 03 + 05)."""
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


@pytest.fixture(scope="module")
def app():
    a = create_app(type("Cfg", (ConfigTest,), {"DATABASE_URL": DB_URL}))
    yield a
    with a.app_context(), tranzactie() as conn:
        conn.execute("delete from app.utilizatori where email like 'test-cal-%%@exemplu.ro'")


@pytest.fixture()
def c(app):
    return app.test_client()


def _cont(c):
    r = c.post("/api/auth/inregistrare", json={"email": f"test-cal-{uuid.uuid4().hex[:8]}@exemplu.ro",
                                              "nume_afisat": "Test", "parola": "parola-de-test"})
    return {"Authorization": f"Bearer {r.json['token']}"}


def _loc(c, h, cid, nume, lon, lat, data=None):
    r = c.post("/api/locatii", headers=h, json={"nume": nume, "categorie": "oras", "lon": lon, "lat": lat,
                                                "sursa": "click", "calatorie_id": cid, "data_vizita": data})
    assert r.status_code == 201, r.json
    return r.json["locatie"]["id"]


def test_crud_si_validare(c):
    h = _cont(c)
    assert c.post("/api/calatorii", headers=h, json={"titlu": ""}).status_code == 400
    rau = c.post("/api/calatorii", headers=h, json={"titlu": "X", "data_inceput": "2026-07-10", "data_sfarsit": "2026-07-01"})
    assert rau.status_code == 400 and "data_sfarsit" in rau.json["eroare"]["campuri"]

    r = c.post("/api/calatorii", headers=h, json={"titlu": "  Vara   2026 ", "data_inceput": "2026-07-01"})
    assert r.status_code == 201
    cal = r.json["calatorie"]
    assert (cal["titlu"], cal["nr_locuri"], cal["km"]) == ("Vara 2026", 0, 0.0)

    assert c.patch(f"/api/calatorii/{cal['id']}", headers=h, json={"data_sfarsit": "2026-06-01"}).status_code == 400
    r = c.patch(f"/api/calatorii/{cal['id']}", headers=h, json={"data_sfarsit": "2026-07-15", "descriere": "Ardeal"})
    assert r.status_code == 200 and r.json["calatorie"]["data_sfarsit"] == "2026-07-15"
    assert len(c.get("/api/calatorii", headers=h).json["calatorii"]) == 1

    h2 = _cont(c)
    assert c.get(f"/api/calatorii/{cal['id']}", headers=h2).status_code == 404
    assert c.delete(f"/api/calatorii/{cal['id']}", headers=h2).status_code == 404


def test_traseu_km_si_ordine(c):
    h = _cont(c)
    cid = c.post("/api/calatorii", headers=h, json={"titlu": "Turul"}).json["calatorie"]["id"]
    # adăugate în altă ordine decât cea a vizitei
    paris = _loc(c, h, cid, "Paris", 2.3522, 48.8566, "2026-07-03")
    buc = _loc(c, h, cid, "București", 26.1025, 44.4268, "2026-07-01")
    cluj = _loc(c, h, cid, "Cluj", 23.5899, 46.7712, "2026-07-02")

    det = c.get(f"/api/calatorii/{cid}", headers=h).json
    assert [l["id"] for l in det["locatii"]] == [buc, cluj, paris]
    assert det["calatorie"]["nr_locuri"] == 3 and 1900 < det["calatorie"]["km"] < 1960

    tr = c.get(f"/api/calatorii/{cid}/traseu", headers=h)
    assert tr.mimetype == "application/geo+json"
    f = tr.json
    assert f["geometry"]["type"] == "LineString"
    assert len(f["geometry"]["coordinates"]) > 3  # segmentat (arc de cerc mare)
    assert f["geometry"]["coordinates"][0] == [26.1025, 44.4268]
    seg = f["properties"]["segmente_km"]
    assert len(seg) == 2 and 290 < seg[0] < 340 and abs(sum(seg) - f["properties"]["km"]) < 1

    # aceeași zi: ordinea manuală decide
    c.patch(f"/api/locatii/{paris}", headers=h, json={"data_vizita": "2026-07-01"})
    c.patch(f"/api/locatii/{cluj}", headers=h, json={"data_vizita": "2026-07-01"})
    assert c.put(f"/api/calatorii/{cid}/ordine", headers=h, json={"locatii": [paris, buc]}).status_code == 400
    r = c.put(f"/api/calatorii/{cid}/ordine", headers=h, json={"locatii": [paris, cluj, buc]})
    assert [l["id"] for l in r.json["locatii"]] == [paris, cluj, buc]


def test_traseu_un_punct_si_stergere(c):
    h = _cont(c)
    cid = c.post("/api/calatorii", headers=h, json={"titlu": "Scurtă"}).json["calatorie"]["id"]
    lid = _loc(c, h, cid, "Sibiu", 24.1256, 45.7983)
    f = c.get(f"/api/calatorii/{cid}/traseu", headers=h).json
    assert f["geometry"] is None and f["properties"]["km"] == 0 and f["properties"]["segmente_km"] == []

    assert c.delete(f"/api/calatorii/{cid}", headers=h).status_code == 204
    loc = c.get(f"/api/locatii/{lid}", headers=h).json["locatie"]
    assert loc["calatorie_id"] is None  # locul rămâne
