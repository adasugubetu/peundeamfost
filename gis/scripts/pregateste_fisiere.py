"""T6 — pregătește fișierele GIS ale aplicației.

Descarcă sursele (în gis/surse/, ignorat de git) și scrie în gis/date/:
  tari.geojson       Natural Earth Admin 0 – Countries 1:10m (domeniu public)
                     proprietăți: cod_iso3, cod_iso2, nume_en, nume_ro, continent
  judete_ro.geojson  geoBoundaries ROU ADM1 (CC BY 4.0, sursă World Bank / ANCPI)
                     proprietăți: cod_iso, nume, regiune

Geometria rămâne la precizia completă (coordonate rotunjite la 6 zecimale ≈ 0,1 m).
Variantele simplificate pentru client se fac separat, cu mapshaper (frontend).

Utilizare (din rădăcina repo-ului):
    pip install -r gis/requirements.txt
    python gis/scripts/pregateste_fisiere.py
"""
from __future__ import annotations

import gettext
import json
from pathlib import Path

import pycountry
import requests

ROOT = Path(__file__).resolve().parents[2]
SURSE = ROOT / "gis" / "surse"
DATE = ROOT / "gis" / "date"

URL_TARI = ("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/"
            "geojson/ne_10m_admin_0_countries.geojson")
URL_JUDETE = ("https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/"
              "releaseData/gbOpen/ROU/ADM1/geoBoundaries-ROU-ADM1.geojson")

# Nume cu diacritice și cele 8 regiuni de dezvoltare (pentru insigna „regiune completă”)
JUDETE = {
    "RO-AB": ("Alba", "Centru"), "RO-BV": ("Brașov", "Centru"), "RO-CV": ("Covasna", "Centru"),
    "RO-HR": ("Harghita", "Centru"), "RO-MS": ("Mureș", "Centru"), "RO-SB": ("Sibiu", "Centru"),
    "RO-BC": ("Bacău", "Nord-Est"), "RO-BT": ("Botoșani", "Nord-Est"), "RO-IS": ("Iași", "Nord-Est"),
    "RO-NT": ("Neamț", "Nord-Est"), "RO-SV": ("Suceava", "Nord-Est"), "RO-VS": ("Vaslui", "Nord-Est"),
    "RO-BH": ("Bihor", "Nord-Vest"), "RO-BN": ("Bistrița-Năsăud", "Nord-Vest"), "RO-CJ": ("Cluj", "Nord-Vest"),
    "RO-MM": ("Maramureș", "Nord-Vest"), "RO-SJ": ("Sălaj", "Nord-Vest"), "RO-SM": ("Satu Mare", "Nord-Vest"),
    "RO-BR": ("Brăila", "Sud-Est"), "RO-BZ": ("Buzău", "Sud-Est"), "RO-CT": ("Constanța", "Sud-Est"),
    "RO-GL": ("Galați", "Sud-Est"), "RO-TL": ("Tulcea", "Sud-Est"), "RO-VN": ("Vrancea", "Sud-Est"),
    "RO-AG": ("Argeș", "Sud-Muntenia"), "RO-CL": ("Călărași", "Sud-Muntenia"),
    "RO-DB": ("Dâmbovița", "Sud-Muntenia"), "RO-GR": ("Giurgiu", "Sud-Muntenia"),
    "RO-IL": ("Ialomița", "Sud-Muntenia"), "RO-PH": ("Prahova", "Sud-Muntenia"),
    "RO-TR": ("Teleorman", "Sud-Muntenia"),
    "RO-DJ": ("Dolj", "Sud-Vest Oltenia"), "RO-GJ": ("Gorj", "Sud-Vest Oltenia"),
    "RO-MH": ("Mehedinți", "Sud-Vest Oltenia"), "RO-OT": ("Olt", "Sud-Vest Oltenia"),
    "RO-VL": ("Vâlcea", "Sud-Vest Oltenia"),
    "RO-AR": ("Arad", "Vest"), "RO-CS": ("Caraș-Severin", "Vest"), "RO-HD": ("Hunedoara", "Vest"),
    "RO-TM": ("Timiș", "Vest"),
    "RO-B": ("București", "București-Ilfov"), "RO-IF": ("Ilfov", "București-Ilfov"),
}

# Nume uzuale acolo unde forma ISO e incomodă sau lipsește
NUME_RO = {
    "MDA": "Republica Moldova", "KOR": "Coreea de Sud", "PRK": "Coreea de Nord", "IRN": "Iran",
    "RUS": "Rusia", "SYR": "Siria", "VEN": "Venezuela", "BOL": "Bolivia", "TZA": "Tanzania",
    "LAO": "Laos", "VNM": "Vietnam", "TWN": "Taiwan", "PSE": "Palestina", "COD": "Republica Democrată Congo",
    "FSM": "Micronezia", "USA": "Statele Unite ale Americii", "GBR": "Regatul Unit", "VAT": "Vatican",
    "MKD": "Macedonia de Nord", "CZE": "Cehia", "NLD": "Țările de Jos", "KAZ": "Kazahstan",
    "AZE": "Azerbaidjan", "TJK": "Tadjikistan", "COM": "Comore",
    # teritorii fără cod ISO în Natural Earth (cod = ADM0_A3)
    "KOS": "Kosovo", "SOL": "Somaliland", "CYN": "Ciprul de Nord", "CNM": "Zona tampon ONU din Cipru",
    "ESB": "Dhekelia", "WSB": "Akrotiri", "USG": "Guantanamo (SUA)", "KAS": "Ghețarul Siachen",
    "SPI": "Câmpul de gheață Patagonia de Sud", "BRT": "Bir Tawil", "PGA": "Insulele Spratly",
    "BJN": "Bajo Nuevo", "SER": "Serranilla", "SCR": "Recif Scarborough",
}


def descarca(url: str, dest: Path) -> Path:
    if dest.exists() and dest.stat().st_size > 1000:
        print(f"  {dest.name} există deja")
        return dest
    print(f"  descarc {url}")
    with requests.get(url, stream=True, timeout=300) as r:
        r.raise_for_status()
        with dest.open("wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk)
    return dest


def rotunjeste(coords):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 6), round(coords[1], 6)]
    return [rotunjeste(c) for c in coords]


def geom(g: dict) -> dict:
    return {"type": g["type"], "coordinates": rotunjeste(g["coordinates"])}


def scrie(fc: dict, path: Path) -> None:
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  → {path.relative_to(ROOT)} ({len(fc['features'])} entități, {path.stat().st_size / 1e6:.1f} MB)")


def tari() -> None:
    src = json.loads(descarca(URL_TARI, SURSE / "ne_10m_admin_0_countries.geojson").read_text(encoding="utf-8"))
    ro = gettext.translation("iso3166-1", pycountry.LOCALES_DIR, languages=["ro"], fallback=True)
    feats = []
    for f in src["features"]:
        p = f["properties"]
        # câmpurile _EH, pentru că ISO_A3 / ISO_A2 au -99 la unele țări (ex. Franța, Norvegia)
        iso3 = p["ISO_A3_EH"] if p["ISO_A3_EH"] != "-99" else p["ADM0_A3"]
        iso2 = p["ISO_A2_EH"] if p["ISO_A2_EH"] != "-99" else None
        c = pycountry.countries.get(alpha_3=iso3)
        nume_ro = NUME_RO.get(iso3) or (ro.gettext(c.name) if c else p["NAME_EN"])
        feats.append({
            "type": "Feature",
            "properties": {"cod_iso3": iso3, "cod_iso2": iso2, "nume_en": p["NAME_EN"],
                           "nume_ro": nume_ro, "continent": p["CONTINENT"], "adm0_a3": p["ADM0_A3"]},
            "geometry": geom(f["geometry"]),
        })
    scrie({"type": "FeatureCollection", "features": feats}, DATE / "tari.geojson")


def judete() -> None:
    src = json.loads(descarca(URL_JUDETE, SURSE / "geoBoundaries-ROU-ADM1.geojson").read_text(encoding="utf-8"))
    feats = []
    for f in src["features"]:
        cod = f["properties"]["shapeISO"]
        nume, regiune = JUDETE[cod]
        feats.append({"type": "Feature",
                      "properties": {"cod_iso": cod, "nume": nume, "regiune": regiune},
                      "geometry": geom(f["geometry"])})
    gasite = {f["properties"]["cod_iso"] for f in feats}
    lipsa = set(JUDETE) - gasite
    assert len(feats) == 42 and not lipsa, f"aștept 42 de județe, lipsesc: {lipsa}"
    scrie({"type": "FeatureCollection", "features": sorted(feats, key=lambda f: f["properties"]["cod_iso"])},
          DATE / "judete_ro.geojson")


if __name__ == "__main__":
    SURSE.mkdir(parents=True, exist_ok=True)
    DATE.mkdir(parents=True, exist_ok=True)
    print("Țări (Natural Earth):")
    tari()
    print("Județe (geoBoundaries):")
    judete()
