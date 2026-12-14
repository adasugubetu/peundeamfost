"""Blueprint obiective — catalogul de obiective turistice și lista „Vreau să merg” (T17).

Catalogul e public (merge și fără token); cu token, fiecare obiectiv are și `stare`:
'vizitat' (există o locație „Am fost” legată de el), 'dorit' (e în „Vreau să merg”) sau null.

    GET    /api/obiective              filtre (mai jos)                   -> {obiective: [...], total, trunchiat}
    GET    /api/obiective/geojson      aceleași filtre                    -> FeatureCollection (pentru clustering)
    GET    /api/obiective/categorii    ?bbox=&tara=&judet=                -> {categorii: [{categorie, obiective}]}
    GET    /api/obiective/<id>                                            -> {obiectiv}
    GET    /api/obiective/dorinte      (token)                            -> {obiective: [...]}
    PUT    /api/obiective/<id>/dorinta (token)                            -> 201 adăugat / 200 era deja
    DELETE /api/obiective/<id>/dorinta (token)                            -> 204

Filtre: bbox=minLon,minLat,maxLon,maxLat · categorie=castel,muzeu · q=text (fără diacritice merge)
        tara=ROU · judet=RO-CJ · stare=vizitat|dorit|nevizitat (token) · limit (implicit 2000, max 5000)

„Am fost” pentru un obiectiv se face prin POST /api/locatii cu {sursa: "catalog", obiectiv_id}.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..db import interogare, tranzactie
from ..erori import ApiError
from ..securitate import autentificat, autentificat_optional, utilizator_curent
from .locatii import CATEGORII

bp = Blueprint("obiective", __name__)

LIMITA_IMPLICITA, LIMITA_MAXIMA = 2000, 5000
# fără extensia unaccent: căutarea „peles” găsește „Peleș”
FARA_DIACRITICE = "translate(lower({}), 'ăâîșşțţáàäéèëíóöőúüű', 'aaissttaaaeeeiooouuu')"

SELECT_OBIECTIV = f"""
    select o.id, o.nume, o.categorie::text as categorie, o.descriere, o.sursa,
           st_x(o.geom::geometry) as lon, st_y(o.geom::geometry) as lat,
           t.cod_iso3 as tara_cod, t.nume_ro as tara,
           j.cod_iso  as judet_cod, j.nume   as judet,
           case when %(uid)s::bigint is null then null
                when exists (select 1 from app.locatii l
                              where l.utilizator_id = %(uid)s and l.obiectiv_id = o.id) then 'vizitat'
                when exists (select 1 from app.dorinte d
                              where d.utilizator_id = %(uid)s and d.obiectiv_id = o.id) then 'dorit'
           end as stare
      from app.obiective o
      left join app.tari   t on t.id = o.tara_id
      left join app.judete j on j.id = o.judet_id
"""


def _uid() -> int | None:
    u = utilizator_curent()
    return u["id"] if u else None


def _bbox(valoare: str) -> tuple[float, float, float, float]:
    try:
        x1, y1, x2, y2 = (float(p) for p in valoare.split(","))
    except ValueError:
        raise ApiError("VALIDARE", "Date invalide", 400, {"bbox": "minLon,minLat,maxLon,maxLat"})
    if not (-180 <= x1 <= 180 and -180 <= x2 <= 180 and -90 <= y1 < y2 <= 90):
        raise ApiError("VALIDARE", "Date invalide", 400, {"bbox": "coordonate WGS84 în afara limitelor"})
    return x1, y1, x2, y2


def _filtre(cu_categorie: bool = True) -> tuple[str, dict]:
    a = request.args
    cond, p = ["o.activ"], {"uid": _uid()}

    if a.get("bbox"):
        x1, y1, x2, y2 = _bbox(a["bbox"])
        if x1 <= x2:
            cond.append("o.geom::geometry && st_makeenvelope(%(x1)s, %(y1)s, %(x2)s, %(y2)s, 4326)")
        else:  # bbox care traversează antimeridianul (ex. vedere peste Pacific)
            cond.append("(o.geom::geometry && st_makeenvelope(%(x1)s, %(y1)s, 180, %(y2)s, 4326)"
                        " or o.geom::geometry && st_makeenvelope(-180, %(y1)s, %(x2)s, %(y2)s, 4326))")
        p.update(x1=x1, y1=y1, x2=x2, y2=y2)

    if cu_categorie and a.get("categorie"):
        categorii = [c for c in a["categorie"].split(",") if c]
        if not categorii or any(c not in CATEGORII for c in categorii):
            raise ApiError("VALIDARE", "Date invalide", 400, {"categorie": "una sau mai multe dintre: " + ", ".join(CATEGORII)})
        cond.append("o.categorie::text = any(%(categorii)s)")
        p["categorii"] = categorii

    if a.get("q"):
        q = a["q"].strip()
        if len(q) < 2:
            raise ApiError("VALIDARE", "Date invalide", 400, {"q": "minimum 2 caractere"})
        cond.append(FARA_DIACRITICE.format("o.nume") + " like '%%' || " + FARA_DIACRITICE.format("%(q)s") + " || '%%'")
        p["q"] = q.replace("%", "").replace("_", "")

    if a.get("tara"):
        cond.append("t.cod_iso3 = %(tara)s")
        p["tara"] = a["tara"].upper()
    if a.get("judet"):
        cond.append("j.cod_iso = %(judet)s")
        p["judet"] = a["judet"].upper()

    if a.get("stare"):
        if a["stare"] not in ("vizitat", "dorit", "nevizitat"):
            raise ApiError("VALIDARE", "Date invalide", 400, {"stare": "vizitat, dorit sau nevizitat"})
        if p["uid"] is None:
            raise ApiError("NEAUTENTIFICAT", "Filtrul după stare cere autentificare", 401)
        p["stare"] = a["stare"]

    return " where " + " and ".join(cond), p


def _limita() -> int:
    v = request.args.get("limit", str(LIMITA_IMPLICITA))
    if not v.isdigit() or not 1 <= int(v) <= LIMITA_MAXIMA:
        raise ApiError("VALIDARE", "Date invalide", 400, {"limit": f"între 1 și {LIMITA_MAXIMA}"})
    return int(v)


def _cauta() -> tuple[list[dict], bool]:
    where, p = _filtre()
    limita = _limita()
    sql = f"select * from ({SELECT_OBIECTIV}{where}) x"
    if "stare" in p:
        sql += " where coalesce(x.stare, 'nevizitat') = %(stare)s"
    # ordinea e stabilă (id) ca să nu „sară” punctele între cereri
    sql += " order by x.id limit %(limita)s"
    p["limita"] = limita + 1
    rows = interogare(sql, p)
    return rows[:limita], len(rows) > limita


# ------------------------------------------------------------------ catalog
@bp.get("", strict_slashes=False)
@autentificat_optional
def lista():
    rows, trunchiat = _cauta()
    return jsonify(obiective=rows, total=len(rows), trunchiat=trunchiat)


@bp.get("/geojson")
@autentificat_optional
def geojson():
    rows, trunchiat = _cauta()
    features = [{"type": "Feature", "id": r["id"],
                 "geometry": {"type": "Point", "coordinates": [r.pop("lon"), r.pop("lat")]},
                 "properties": r} for r in rows]
    resp = jsonify(type="FeatureCollection", features=features, trunchiat=trunchiat)
    resp.mimetype = "application/geo+json"
    return resp


@bp.get("/categorii")
def categorii():
    where, p = _filtre(cu_categorie=False)
    rows = interogare(
        f"""select o.categorie::text as categorie, count(*) as obiective
              from app.obiective o
              left join app.tari   t on t.id = o.tara_id
              left join app.judete j on j.id = o.judet_id
            {where}
             group by 1 order by 2 desc""", p)
    return jsonify(categorii=rows)


@bp.get("/<int:oid>")
@autentificat_optional
def detalii(oid: int):
    o = interogare(
        f"""select x.*, (select count(distinct l.utilizator_id) from app.locatii l where l.obiectiv_id = x.id) as nr_vizitatori
              from ({SELECT_OBIECTIV} where o.id = %(oid)s and o.activ) x""",
        {"uid": _uid(), "oid": oid}, unul=True)
    if o is None:
        raise ApiError("NEGASIT", "Obiectivul nu există", 404)
    return jsonify(obiectiv=o)


# ------------------------------------------------------------------ „Vreau să merg”
@bp.get("/dorinte")
@autentificat
def dorinte():
    rows = interogare(
        f"""select x.*, d.adaugat_la
              from app.dorinte d
              join ({SELECT_OBIECTIV} where o.activ) x on x.id = d.obiectiv_id
             where d.utilizator_id = %(uid)s
             order by d.adaugat_la desc""",
        {"uid": _uid()})
    for r in rows:
        r["adaugat_la"] = r["adaugat_la"].isoformat()
    return jsonify(obiective=rows)


@bp.put("/<int:oid>/dorinta")
@autentificat
def adauga_dorinta(oid: int):
    uid = _uid()
    with tranzactie() as conn:
        ob = conn.execute(
            """select exists (select 1 from app.locatii where utilizator_id = %s and obiectiv_id = o.id) as vizitat
                 from app.obiective o where o.id = %s and o.activ""", (uid, oid)).fetchone()
        if ob is None:
            raise ApiError("NEGASIT", "Obiectivul nu există", 404)
        if ob["vizitat"]:
            raise ApiError("DEJA_VIZITAT", "Ai marcat deja acest obiectiv ca vizitat", 409)
        nou = conn.execute(
            "insert into app.dorinte (utilizator_id, obiectiv_id) values (%s, %s) on conflict do nothing returning 1",
            (uid, oid)).fetchone()
    return jsonify(obiectiv_id=oid, stare="dorit"), (201 if nou else 200)


@bp.delete("/<int:oid>/dorinta")
@autentificat
def sterge_dorinta(oid: int):
    with tranzactie() as conn:
        conn.execute("delete from app.dorinte where utilizator_id = %s and obiectiv_id = %s", (_uid(), oid))
    return "", 204
