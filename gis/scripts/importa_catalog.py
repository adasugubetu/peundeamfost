"""T15 — catalogul de obiective turistice: export Overpass pentru România + repere internaționale.

1. descarcă din Overpass API obiectivele din România (orașe, muzee, castele și cetăți,
   biserici și mănăstiri cu Wikidata, vârfuri peste 1800 m, cascade, peșteri, plaje,
   parcuri naționale, monumente, atracții) în format CSV; rezultatul se păstrează în
   gis/surse/catalog_osm_ro.tsv, deci o rulare repetată poate folosi --din-cache;
2. încarcă CSV-ul în app.obiective_osm_import și gis/date/repere_internationale.csv
   (~110 repere din afara României) în app.repere_import;
3. rulează db/04_import_catalog.sql: categorie după etichetele OSM, eliminarea dublurilor,
   upsert în app.obiective; țara și județul le pune triggerul din T14.

Utilizare (din rădăcina repo-ului; DATABASE_URL din backend/.env):
    python gis/scripts/importa_catalog.py              # descarcă din Overpass (~1–3 min)
    python gis/scripts/importa_catalog.py --din-cache  # refolosește ultimul export
    python gis/scripts/importa_catalog.py --doar-repere
    python gis/scripts/importa_catalog.py --doar-descarcate  # importă acum doar bucățile deja
                                                             # descărcate; restul la o rulare ulterioară

Date OSM © contribuitorii OpenStreetMap, licența ODbL.
"""
from __future__ import annotations

import argparse
import csv
import io
import os
import sys
import threading
import time
from pathlib import Path

import psycopg
import requests
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "backend" / ".env")

CACHE = ROOT / "gis" / "surse" / "catalog_osm_ro.tsv"
PARTIAL = ROOT / "gis" / "surse" / "catalog_partial"
REPERE = ROOT / "gis" / "date" / "repere_internationale.csv"
SQL_IMPORT = ROOT / "db" / "04_import_catalog.sql"

SERVERE = ["https://overpass-api.de/api/interpreter",
           "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
TERMEN_CERERE = 180              # secunde, în total, pentru o cerere (vezi _post_cu_termen)
INCERCARI_PE_SERVER = 3          # la 429 / 502 / 503 / 504 (server ocupat): reîncercare cu pauză crescătoare
USER_AGENT = "PeUndeAmFost/0.1 (proiect ISI UNSTPB)"

# ordinea coloanelor din CSV = ordinea coloanelor din app.obiective_osm_import
COLOANE_CSV = ["::type", "::id", "::lat", "::lon", "name", "name:ro", "tourism", "historic", "natural",
               "amenity", "place", "boundary", "leisure", "castle_type", "wikidata"]

# Interogarea e împărțită în bucăți mici: un server Overpass aglomerat le acceptă mai repede
# (programează cererile după timeout-ul declarat), iar o bucată căzută se reia singură.
ANTET = '[out:csv({coloane}; true; "\\t")][timeout:120];\narea["ISO3166-1"="RO"][admin_level=2]->.ro;\n'
BUCATI = {
    "orase": ['node["place"~"^(city|town)$"]["name"](area.ro);'],
    "muzee-atractii": ['nwr["tourism"~"^(museum|attraction|viewpoint)$"]["name"](area.ro);'],
    "istorice": ['nwr["historic"~"^(castle|fort|citadel|fortress|monument|ruins|archaeological_site|city_gate|monastery)$"]["name"](area.ro);',
                 'nwr["historic"="memorial"]["name"]["wikidata"](area.ro);'],
    "religioase": ['nwr["amenity"="place_of_worship"]["name"]["wikidata"](area.ro);'],
    "varfuri": ['node["natural"="peak"]["name"]["ele"](if: number(t["ele"]) >= 1800)(area.ro);'],
    "natura": ['nwr["natural"~"^(waterfall|cave_entrance|beach)$"]["name"](area.ro);',
               'nwr["boundary"="national_park"]["name"](area.ro);',
               'nwr["leisure"="nature_reserve"]["name"]["wikidata"](area.ro);'],
}

DDL_IMPORT = """
set search_path = app, extensions, public;
drop table if exists app.obiective_osm_import;
drop table if exists app.repere_import;
create table app.obiective_osm_import (
    tip text, osm_id bigint, lat double precision, lon double precision,
    name text, name_ro text, tourism text, historic text, "natural" text, amenity text,
    place text, boundary text, leisure text, castle_type text, wikidata text
);
create table app.repere_import (nume text, categorie text, lon double precision, lat double precision);
"""


def interogare_overpass(filtre: list[str]) -> str:
    coloane = ",".join(c if c.startswith("::") else f'"{c}"' for c in COLOANE_CSV)
    return ANTET.format(coloane=coloane) + "(\n" + "\n".join("  " + f for f in filtre) + "\n);\nout center;\n"


def _mesaj_eroare(text: str) -> str:
    """Overpass întoarce erorile (sintaxă, timeout, memorie) ca pagină HTML; scoatem doar mesajul."""
    import html
    import re
    mesaje = re.findall(r"<strong[^>]*>\s*Error\s*</strong>:?(.*?)</p>", text, flags=re.S | re.I)
    if not mesaje:
        mesaje = re.findall(r"<p>(.*?)</p>", text, flags=re.S)
    curat = " | ".join(" ".join(html.unescape(re.sub(r"<[^>]+>", "", m)).split()) for m in mesaje)
    return (curat or " ".join(text.split()))[:400]


def _post_cu_termen(url: str, q: str) -> requests.Response:
    """POST cu limită de timp TOTAL. Timeout-ul din requests se aplică doar între două pachete,
    iar unele servere Overpass trimit din când în când câțiva octeți ca să țină conexiunea
    deschisă, deci fără asta o cerere putea aștepta o oră. Cererea rulează într-un fir separat
    (daemon), pe care îl abandonăm dacă depășește TERMEN_CERERE."""
    rezultat: dict = {}

    def _lucru():
        try:
            rezultat["r"] = requests.post(url, data={"data": q}, timeout=(10, 60),
                                          headers={"User-Agent": USER_AGENT})
        except Exception as e:  # noqa: BLE001 — o retrimitem în firul principal
            rezultat["e"] = e

    fir = threading.Thread(target=_lucru, daemon=True)
    fir.start()
    fir.join(TERMEN_CERERE)
    if fir.is_alive():
        raise TimeoutError(f"peste {TERMEN_CERERE} s")
    if "e" in rezultat:
        raise rezultat["e"]
    return rezultat["r"]


def _descarca_bucata(nume: str, filtre: list[str]) -> str | None:
    q = interogare_overpass(filtre)
    for url in SERVERE:
        gazda = url.split("/")[2]
        for incercare in range(1, INCERCARI_PE_SERVER + 1):
            print(f"   {nume}: {gazda}, încercarea {incercare} …", end=" ", flush=True)
            t0 = time.time()
            try:
                r = _post_cu_termen(url, q)
            except (requests.RequestException, TimeoutError) as e:
                print(f"fără răspuns după {time.time() - t0:.0f} s ({e.__class__.__name__})")
                break
            if r.status_code == 200 and r.text.startswith("@type"):
                print(f"{max(r.text.count(chr(10)) - 1, 0)} elemente în {time.time() - t0:.0f} s")
                return r.text
            print(f"HTTP {r.status_code}: {_mesaj_eroare(r.text)}")
            if r.status_code in (429, 502, 503, 504) and incercare < INCERCARI_PE_SERVER:
                pauza = 20 * incercare
                print(f"   server ocupat, reîncerc peste {pauza} s")
                time.sleep(pauza)
                continue
            break  # eroare de altă natură: trecem la următorul server
    return None


def descarca(doar_descarcate: bool = False) -> str:
    """Descarcă bucățile pe rând; fiecare se păstrează în gis/surse/catalog_partial/, așa că
    o rulare întreruptă continuă de unde a rămas. Cu doar_descarcate=True nu se face nicio
    cerere: se importă ce există deja, iar bucățile lipsă se adaugă la o rulare ulterioară."""
    print("Bucăți din Overpass:" if doar_descarcate else "Descarc din Overpass, pe bucăți:")
    PARTIAL.mkdir(parents=True, exist_ok=True)
    texte, lipsa = [], []
    for nume, filtre in BUCATI.items():
        f = PARTIAL / f"{nume}.tsv"
        if f.exists():
            print(f"   {nume}: deja descărcată")
        elif doar_descarcate:
            print(f"   {nume}: lipsește, o sar")
            lipsa.append(nume)
            continue
        else:
            text = _descarca_bucata(nume, filtre)
            if text is None:
                lipsa.append(nume)
                continue  # încercăm și bucățile următoare
            f.write_text(text, encoding="utf-8")
        texte.append(f.read_text(encoding="utf-8"))

    if lipsa and not doar_descarcate:
        sys.exit(f"Overpass n-a răspuns pentru: {', '.join(lipsa)}. Bucățile descărcate sunt păstrate.\n"
                 "Rulează din nou mai târziu, sau importă acum ce ai cu --doar-descarcate "
                 "(bucățile lipsă se adaugă la o rulare ulterioară).")
    if not texte:
        sys.exit("Nicio bucată descărcată încă: rulează fără --doar-descarcate.")

    antet = texte[0].split("\n", 1)[0]
    corp = "".join(t.split("\n", 1)[1] if "\n" in t else "" for t in texte)
    rezultat = antet + "\n" + corp
    if not lipsa:
        CACHE.write_text(rezultat, encoding="utf-8")
        print(f"   gata, salvat în {CACHE.relative_to(ROOT)} (pentru o descărcare nouă șterge {PARTIAL.relative_to(ROOT)}/)")
    else:
        print(f"   import parțial, lipsesc: {', '.join(lipsa)}")
    return rezultat


def citeste_osm(text: str) -> list[tuple]:
    """CSV-ul Overpass: tab ca separator, prima linie antet, fără ghilimele."""
    randuri = []
    linii = text.splitlines()
    for linie in linii[1:]:
        campuri = linie.split("\t")
        if len(campuri) < len(COLOANE_CSV):
            campuri += [""] * (len(COLOANE_CSV) - len(campuri))
        tip, osm_id, lat, lon, *etichete = campuri[: len(COLOANE_CSV)]
        if not osm_id.isdigit() or not lat or not lon:
            continue
        randuri.append((tip, int(osm_id), float(lat), float(lon), *[e or None for e in etichete]))
    return randuri


def citeste_repere() -> list[tuple]:
    with REPERE.open(encoding="utf-8", newline="") as f:
        return [(r["nume"], r["categorie"], float(r["lon"]), float(r["lat"])) for r in csv.DictReader(f)]


def incarca(conn: psycopg.Connection, osm: list[tuple], repere: list[tuple]) -> None:
    with conn.cursor() as cur:
        cur.execute(DDL_IMPORT)
        with cur.copy("copy app.obiective_osm_import from stdin") as cp:
            for r in osm:
                cp.write_row(r)
        with cur.copy("copy app.repere_import from stdin") as cp:
            for r in repere:
                cp.write_row(r)
        cur.execute(SQL_IMPORT.read_text(encoding="utf-8"))
        # ultimul select din 04: numărul de obiective pe categorii
        while cur.nextset():
            pass


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--din-cache", action="store_true", help=f"folosește {CACHE.relative_to(ROOT)}")
    p.add_argument("--doar-repere", action="store_true", help="importă doar reperele internaționale")
    p.add_argument("--doar-descarcate", action="store_true",
                   help="fără cereri Overpass: importă doar bucățile deja descărcate")
    a = p.parse_args()

    url = os.getenv("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL lipsește: copiază backend/.env.example în backend/.env și completează-l")

    t0 = time.time()
    if a.doar_repere:
        osm = []
    elif a.din_cache:
        if not CACHE.exists():
            sys.exit(f"{CACHE.relative_to(ROOT)} nu există: rulează întâi fără --din-cache")
        osm = citeste_osm(CACHE.read_text(encoding="utf-8"))
    else:
        osm = citeste_osm(descarca(doar_descarcate=a.doar_descarcate))
    repere = citeste_repere()
    print(f"OSM: {len(osm)} elemente · repere internaționale: {len(repere)}")

    with psycopg.connect(url, prepare_threshold=None) as conn:
        conn.add_notice_handler(lambda d: print("  ", d.message_primary))
        incarca(conn, osm, repere)
        conn.commit()
        for categorie, n in conn.execute(
                "select categorie::text, count(*) from app.obiective where activ group by 1 order by 2 desc"):
            print(f"   {categorie:<10} {n}")
    print(f"Gata în {time.time() - t0:.0f} s.")


if __name__ == "__main__":
    main()
