"""Teste T14 — app.determina_tara_judet și triggerele de pe locatii / obiective.

Necesită o bază de test cu 01_schema.sql, teritoriile importate și 03_tara_judet.sql:
    TEST_DATABASE_URL=postgresql://... pytest tests/test_tara_judet.py
"""
import os

import psycopg
import pytest

DB_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL nesetat")

PUNCT = "st_setsrid(st_makepoint(%s, %s), 4326)::geography"


@pytest.fixture()
def conn():
    with psycopg.connect(DB_URL, prepare_threshold=None) as c:
        yield c
        c.rollback()  # nimic din teste nu rămâne în BD


def _tara_judet(conn, lon, lat):
    return conn.execute(
        f"""select t.cod_iso3, j.cod_iso
              from app.determina_tara_judet({PUNCT}) r
              left join app.tari t on t.id = r.tara_id
              left join app.judete j on j.id = r.judet_id""",
        (lon, lat),
    ).fetchone()


@pytest.mark.parametrize("lon,lat,tara,judet", [
    (23.5899, 46.7712, "ROU", "RO-CJ"),   # Cluj-Napoca
    (26.1025, 44.4268, "ROU", "RO-B"),    # București (municipiu, nu Ilfov)
    (25.4500, 45.5900, "ROU", "RO-BV"),   # Brașov
    (28.6600, 44.2500, "ROU", "RO-CT"),   # pe mare lângă Mamaia → fallback
    (2.3522, 48.8566, "FRA", None),       # Paris: fără județ în afara RO
    (12.4534, 41.9029, "VAT", None),      # Vatican, nu Italia (cel mai mic poligon)
    (-40.0, 30.0, None, None),            # mijlocul Atlanticului
])
def test_determina_tara_judet(conn, lon, lat, tara, judet):
    assert _tara_judet(conn, lon, lat) == (tara, judet)


def _utilizator(conn):
    return conn.execute(
        "insert into app.utilizatori (email, nume_afisat, parola_hash) values (%s, 'T14', %s) returning id",
        ("test-t14@exemplu.ro", "x" * 60),
    ).fetchone()[0]


def test_trigger_locatii_insert_si_update(conn):
    uid = _utilizator(conn)
    lid, tara, judet = conn.execute(
        f"""insert into app.locatii (utilizator_id, nume, categorie, sursa, geom)
            values (%s, 'Cetatea Râșnov', 'castel', 'click', {PUNCT})
            returning id, tara_id, judet_id""",
        (uid, 25.4600, 45.5880),
    ).fetchone()
    assert tara is not None and judet is not None

    # clientul nu poate impune altă țară: triggerul recalculează la mutarea pin-ului
    rand = conn.execute(
        f"""update app.locatii set geom = {PUNCT}, tara_id = null
             where id = %s
         returning (select cod_iso3 from app.tari where id = tara_id),
                   (select cod_iso from app.judete where id = judet_id)""",
        (2.2945, 48.8584, lid),   # Turnul Eiffel
    ).fetchone()
    assert rand == ("FRA", None)


def test_trigger_obiective(conn):
    rand = conn.execute(
        f"""insert into app.obiective (sursa, nume, categorie, geom)
            values ('manual', 'Castelul Peleș', 'castel', {PUNCT})
            returning (select cod_iso from app.judete where id = judet_id)""",
        (25.5426, 45.3600),
    ).fetchone()
    assert rand == ("RO-PH",)
