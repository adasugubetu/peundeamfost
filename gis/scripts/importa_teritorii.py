"""T7 — importă țările și județele în PostGIS.

1. încarcă gis/date/tari.geojson și gis/date/judete_ro.geojson în tabelele de import
   app.tari_import / app.judete_import (echivalentul ogr2ogr, fără dependența GDAL);
2. rulează db/02_import_teritorii.sql: INSERT … SELECT cu ST_MakeValid + ST_Multi,
   upsert după cod, verificarea celor 42 de județe, apoi șterge tabelele de import.

Utilizare (din rădăcina repo-ului; DATABASE_URL din backend/.env):
    python gis/scripts/importa_teritorii.py
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "backend" / ".env")

DDL_IMPORT = """
set search_path = app, extensions, public;
drop table if exists app.tari_import;
drop table if exists app.judete_import;
create table app.tari_import (
    cod_iso3 text, cod_iso2 text, nume_en text, nume_ro text, continent text, adm0_a3 text,
    geom geometry(Geometry, 4326)
);
create table app.judete_import (
    cod_iso text, nume text, regiune text, geom geometry(Geometry, 4326)
);
"""


def incarca(cur, path: Path, tabel: str, campuri: list[str]) -> int:
    fc = json.loads(path.read_text(encoding="utf-8"))
    cols = ", ".join(campuri)
    ph = ", ".join(["%s"] * len(campuri))
    sql = (f"insert into app.{tabel} ({cols}, geom) "
           f"values ({ph}, st_setsrid(st_geomfromgeojson(%s), 4326))")
    for f in fc["features"]:
        p = f["properties"]
        cur.execute(sql, (*[p.get(c) for c in campuri], json.dumps(f["geometry"])))
    return len(fc["features"])


def main() -> None:
    url = os.getenv("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL lipsește: copiază backend/.env.example în backend/.env și completează-l")
    for f in ("tari.geojson", "judete_ro.geojson"):
        if not (ROOT / "gis" / "date" / f).exists():
            sys.exit(f"gis/date/{f} lipsește: rulează întâi gis/scripts/pregateste_fisiere.py")

    t0 = time.time()
    with psycopg.connect(url, prepare_threshold=None) as conn:
        conn.add_notice_handler(lambda d: print("  ", d.message_primary))
        with conn.cursor() as cur:
            cur.execute(DDL_IMPORT)
            n = incarca(cur, ROOT / "gis/date/tari.geojson", "tari_import",
                        ["cod_iso3", "cod_iso2", "nume_en", "nume_ro", "continent", "adm0_a3"])
            print(f"tari_import: {n} entități")
            n = incarca(cur, ROOT / "gis/date/judete_ro.geojson", "judete_import",
                        ["cod_iso", "nume", "regiune"])
            print(f"judete_import: {n} entități")
            cur.execute((ROOT / "db" / "02_import_teritorii.sql").read_text(encoding="utf-8"))
        conn.commit()
    print(f"Gata în {time.time() - t0:.0f} s.")


if __name__ == "__main__":
    main()
