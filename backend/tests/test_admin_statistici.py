"""Teste T19 (admin catalog) și T20 (statistici). Necesită TEST_DATABASE_URL (schema + teritorii + 03 + 05)."""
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
        conn.execute("delete from app.utilizatori where email like 'test-as-%%@exemplu.ro'")
        conn.execute("delete from app.obiective where nume like 'Test19 %%'")


@pytest.fixture()
def c(app):
    return app.test_client()


def _cont(app, c, admin=False):
    r = c.post("/api/auth/inregistrare", json={"email": f"test-as-{uuid.uuid4().hex[:8]}@exemplu.ro",
                                              "nume_afisat": "Test", "parola": "parola-de-test"})
    if admin:
        with app.app_context(), tranzactie() as conn:
            conn.execute("update app.utilizatori set rol = 'admin' where id = %s", (r.json["utilizator"]["id"],))
    return {"Authorization": f"Bearer {r.json['token']}"}


def test_admin_catalog(app, c):
    user, admin = _cont(app, c), _cont(app, c, admin=True)
    corp = {"nume": "Test19 Cetatea Rupea", "categorie": "castel", "lon": 25.2207, "lat": 46.0381}

    assert c.post("/api/admin/obiective", headers=user, json=corp).status_code == 403
    assert c.get("/api/admin/obiective").status_code == 401

    r = c.post("/api/admin/obiective", headers=admin, json={**corp, "descriere": "Cetate țărănească"})
    assert r.status_code == 201, r.json
    ob = r.json["obiectiv"]
    assert (ob["sursa"], ob["judet_cod"], ob["activ"]) == ("manual", "RO-BV", True)
    assert c.post("/api/admin/obiective", headers=admin, json={**corp, "categorie": "bar"}).status_code == 400

    r = c.patch(f"/api/admin/obiective/{ob['id']}", headers=admin, json={"categorie": "monument", "lon": 25.5426, "lat": 45.36})
    assert r.json["obiectiv"]["categorie"] == "monument" and r.json["obiectiv"]["judet_cod"] == "RO-PH"

    # un utilizator îl vizitează, apoi adminul îl dezactivează: locația rămâne
    assert c.post("/api/locatii", headers=user, json={"sursa": "catalog", "obiectiv_id": ob["id"]}).status_code == 201
    assert c.delete(f"/api/admin/obiective/{ob['id']}", headers=admin).status_code == 204
    assert c.get(f"/api/obiective/{ob['id']}").status_code == 404
    assert len(c.get("/api/locatii", headers=user).json["locatii"]) == 1

    lst = c.get("/api/admin/obiective?q=test19&activ=false", headers=admin).json
    assert lst["total"] == 1 and lst["obiective"][0]["nr_vizite"] == 1
    assert c.patch(f"/api/admin/obiective/{ob['id']}", headers=admin, json={"activ": True}).json["obiectiv"]["activ"]
    assert c.patch("/api/admin/obiective/999999999", headers=admin, json={"activ": True}).status_code == 404


def test_statistici(app, c):
    h = _cont(app, c)
    gol = c.get("/api/statistici", headers=h).json
    assert gol["sumar"]["nr_locuri"] == 0 and gol["sumar"]["procent_judete"] == 0.0
    assert len(gol["regiuni"]) == 8 and not any(r["completa"] for r in gol["regiuni"])

    cid = c.post("/api/calatorii", headers=h, json={"titlu": "Tur"}).json["calatorie"]["id"]
    for nume, cat, lon, lat, data in [
        ("București", "oras", 26.1025, 44.4268, "2025-08-01"),
        ("Cluj", "oras", 23.5899, 46.7712, "2026-07-02"),
        ("Luvru", "muzeu", 2.3376, 48.8606, "2026-07-05"),
        ("Fuji", "varf", 138.7274, 35.3606, None),
    ]:
        c.post("/api/locatii", headers=h, json={"nume": nume, "categorie": cat, "lon": lon, "lat": lat,
                                                "sursa": "click", "data_vizita": data,
                                                "calatorie_id": cid if nume != "Fuji" else None})
    s = c.get("/api/statistici", headers=h).json
    su = s["sumar"]
    assert (su["nr_locuri"], su["nr_tari"], su["nr_continente"], su["nr_judete"], su["nr_calatorii"]) == (4, 3, 2, 2, 1)
    assert su["procent_judete"] == round(200 / 42, 1) and 1900 < su["km_total"] < 1960
    assert s["categorii"][0] == {"categorie": "oras", "nr_locuri": 2}
    assert s["ani"] == [{"an": 2025, "nr_locuri": 1}, {"an": 2026, "nr_locuri": 2}]
    assert {x["continent"]: x["nr_tari"] for x in s["continente"]} == {"Europe": 2, "Asia": 1}
    assert s["tari"][0]["cod_iso3"] == "ROU" and s["tari"][0]["nr_locuri"] == 2
    assert s["calatorii"][0]["id"] == cid
    assert sum(r["judete_vizitate"] for r in s["regiuni"]) == 2
