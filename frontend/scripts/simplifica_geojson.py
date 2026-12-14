"""Copii simplificate ale GeoJSON-urilor din gis/date, pentru desenarea fundalului in browser.

Rulare (din frontend/): python3 scripts/simplifica_geojson.py
Punctele comune mai multor poligoane (unde se schimba vecinii) raman fixe, iar Douglas-Peucker
se aplica doar intre ele, ca granitele comune sa se simplifice la fel de ambele parti.
"""

import json
import sys
from pathlib import Path

RADACINA = Path(__file__).resolve().parents[2]
SURSA = RADACINA / 'gis' / 'date'
DEST = Path(__file__).resolve().parents[1] / 'public' / 'date'

# zona din jurul Romaniei se vede de aproape, restul lumii doar de departe
ZONA_APROPIATA = (10.0, 35.0, 42.0, 56.0)

FISIERE = [
    # (sursa, destinatie, toleranta in grade (departe, aproape), zecimale, campuri, filtru)
    ('judete_ro.geojson', 'judete.geojson', (0.004, 0.004), 4, ['cod_iso', 'nume'], None),
    ('tari.geojson', 'tari.geojson', (0.1, 0.02), 3, ['cod_iso2', 'cod_iso3', 'nume_ro'], None),
    ('tari.geojson', 'romania.geojson', (0.004, 0.004), 4, ['cod_iso2'], 'RO'),
]


def douglas_peucker(puncte, eps):
    if len(puncte) < 3:
        return puncte
    (ax, ay), (bx, by) = puncte[0], puncte[-1]
    dx, dy = bx - ax, by - ay
    lungime = (dx * dx + dy * dy) ** 0.5
    indice, maxim = 0, -1.0
    for i in range(1, len(puncte) - 1):
        px, py = puncte[i]
        if lungime == 0:
            d = ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
        else:
            d = abs(dy * (px - ax) - dx * (py - ay)) / lungime
        if d > maxim:
            indice, maxim = i, d
    if maxim <= eps:
        return [puncte[0], puncte[-1]]
    return douglas_peucker(puncte[: indice + 1], eps)[:-1] + douglas_peucker(puncte[indice:], eps)


def inele(geom):
    if geom['type'] == 'Polygon':
        return [geom['coordinates']]
    if geom['type'] == 'MultiPolygon':
        return geom['coordinates']
    return []


def aproape(puncte):
    x0, y0, x1, y1 = ZONA_APROPIATA
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x, y in puncte[:: max(1, len(puncte) // 50)])


def diagonala(inel):
    xs = [p[0] for p in inel]
    ys = [p[1] for p in inel]
    return ((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2) ** 0.5


def cheie(p):
    return (round(p[0], 7), round(p[1], 7))


def simplifica(sursa, toleranta, zecimale, campuri, filtru):
    date = json.loads(sursa.read_text())
    if filtru:
        date['features'] = [f for f in date['features'] if f['properties'].get('cod_iso2') == filtru]
    detinatori = {}
    for i, f in enumerate(date['features']):
        for poligon in inele(f['geometry']):
            for inel in poligon:
                for p in inel:
                    detinatori.setdefault(cheie(p), set()).add(i)

    def simplifica_inel(inel):
        pct = [tuple(p[:2]) for p in inel[:-1]]
        eps = toleranta[1] if aproape(pct) else toleranta[0]
        n = len(pct)
        if n < 4:
            return None
        seturi = [frozenset(detinatori[cheie(p)]) for p in pct]
        fixe = [i for i in range(n) if seturi[i] != seturi[i - 1] or seturi[i] != seturi[(i + 1) % n]]
        if not fixe:
            fixe = [0, n // 3, 2 * n // 3]
        rezultat = []
        for k, start in enumerate(fixe):
            stop = fixe[(k + 1) % len(fixe)]
            bucata = pct[start : stop + 1] if stop > start else pct[start:] + pct[: stop + 1]
            rezultat.extend(douglas_peucker(bucata, eps)[:-1])
        if len(rezultat) < 3:
            return None
        rezultat = [[round(x, zecimale), round(y, zecimale)] for x, y in rezultat]
        return rezultat + [rezultat[0]]

    iesire = []
    for f in date['features']:
        poligoane = []
        for poligon in inele(f['geometry']):
            exterior = simplifica_inel(poligon[0])
            if exterior is None:
                continue
            interioare = [r for r in (simplifica_inel(i) for i in poligon[1:]) if r]
            poligoane.append([exterior, *interioare])
        # insulele foarte mici nu se vad la scara hartii; tara pastreaza macar poligonul cel mai mare
        mari = [p for p in poligoane if diagonala(p[0]) >= 4 * toleranta[0]]
        poligoane = mari or sorted(poligoane, key=lambda p: -diagonala(p[0]))[:1]
        if not poligoane:
            continue
        geometrie = (
            {'type': 'Polygon', 'coordinates': poligoane[0]}
            if len(poligoane) == 1
            else {'type': 'MultiPolygon', 'coordinates': poligoane}
        )
        proprietati = {c: f['properties'].get(c) for c in campuri}
        iesire.append({'type': 'Feature', 'properties': proprietati, 'geometry': geometrie})
    return {'type': 'FeatureCollection', 'features': iesire}


def main():
    sys.setrecursionlimit(100000)
    DEST.mkdir(parents=True, exist_ok=True)
    for nume_sursa, nume_dest, toleranta, zecimale, campuri, filtru in FISIERE:
        rezultat = simplifica(SURSA / nume_sursa, toleranta, zecimale, campuri, filtru)
        tinta = DEST / nume_dest
        tinta.write_text(json.dumps(rezultat, ensure_ascii=False, separators=(',', ':')))
        print(f'{nume_dest}: {len(rezultat["features"])} poligoane, {tinta.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
