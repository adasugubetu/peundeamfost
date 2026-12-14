"""Blueprint admin — administrarea catalogului (T19). Toate rutele cer rolul 'admin'.
Moderarea (raportări, blocare utilizatori, heatmap global) vine în T37.

    GET    /api/admin/obiective   ?activ=true|false&sursa=osm|manual&q=&categorie=&limit=&offset=
                                                     -> {obiective: [...], total}
    POST   /api/admin/obiective   {nume, categorie, lon, lat, descriere?}  -> 201 {obiectiv} (sursa 'manual')
    PATCH  /api/admin/obiective/<id>  {nume?, categorie?, lon+lat?, descriere?, activ?}  -> {obiectiv}
    DELETE /api/admin/obiective/<id>                 -> 204: dezactivare (dispare din catalog; locațiile
                                                        „Am fost” ale utilizatorilor rămân neatinse)

Obiectivele OSM se pot edita și dezactiva; un reimport (T15) le actualizează numele,
categoria și poziția, dar nu le reactivează.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..db import interogare, tranzactie
from ..erori import ApiError
from ..securitate import doar_admin, utilizator_curent
from .locatii import CATEGORII, _valideaza as _valideaza_loc
from .obiective import FARA_DIACRITICE

bp = Blueprint("admin", __name__)

SELECT_ADMIN = """
    select o.id, o.nume, o.categorie::text as categorie, o.descriere, o.sursa, o.osm_tip, o.osm_id,
           o.activ, st_x(o.geom::geometry) as lon, st_y(o.geom::geometry) as lat,
           t.cod_iso3 as tara_cod, j.cod_iso as judet_cod, o.creat_de, o.actualizat_la,
           (select count(*) from app.locatii l where l.obiectiv_id = o.id)::int as nr_vizite,
           count(*) over () as total
      from app.obiective o
      left join app.tari   t on t.id = o.tara_id
      left join app.judete j on j.id = o.judet_id
"""


def _corp() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ApiError("VALIDARE", "Corpul cererii trebuie să fie un obiect JSON", 400)
    return d


def _valideaza(d: dict, partial: bool) -> dict:
    # nume / categorie / lon+lat: aceleași reguli ca la locații
    v = _valideaza_loc({k: d[k] for k in ("nume", "categorie", "lon", "lat") if k in d}, partial)
    e = {}
    if "descriere" in d:
        x = d["descriere"]
        if x is None or (isinstance(x, str) and len(x) <= 5000):
            v["descriere"] = (x.strip() or None) if x else None
        else:
            e["descriere"] = "text de maximum 5000 de caractere"
    if "activ" in d:
        if isinstance(d["activ"], bool):
            v["activ"] = d["activ"]
        else:
            e["activ"] = "true sau false"
    if e:
        raise ApiError("VALIDARE", "Date invalide", 400, e)
    return v


def _obiectiv(oid: int) -> dict:
    o = interogare(SELECT_ADMIN + " where o.id = %s", (oid,), unul=True)
    if o is None:
        raise ApiError("NEGASIT", "Obiectivul nu există", 404)
    return _ser(o)


def _ser(r: dict) -> dict:
    r = dict(r)
    r.pop("total", None)
    if r.get("actualizat_la"):
        r["actualizat_la"] = r["actualizat_la"].isoformat()
    return r


@bp.get("/obiective")
@doar_admin
def lista():
    a = request.args
    cond, p = [], {}
    if a.get("activ") in ("true", "false"):
        cond.append("o.activ = %(activ)s")
        p["activ"] = a["activ"] == "true"
    if a.get("sursa") in ("osm", "manual"):
        cond.append("o.sursa = %(sursa)s")
        p["sursa"] = a["sursa"]
    if a.get("categorie"):
        if a["categorie"] not in CATEGORII:
            raise ApiError("VALIDARE", "Date invalide", 400, {"categorie": "categorie necunoscută"})
        cond.append("o.categorie::text = %(categorie)s")
        p["categorie"] = a["categorie"]
    if a.get("q"):
        cond.append(FARA_DIACRITICE.format("o.nume") + " like '%%' || " + FARA_DIACRITICE.format("%(q)s") + " || '%%'")
        p["q"] = a["q"].strip().replace("%", "").replace("_", "")
    try:
        p["limit"] = min(max(int(a.get("limit", 50)), 1), 500)
        p["offset"] = max(int(a.get("offset", 0)), 0)
    except ValueError:
        raise ApiError("VALIDARE", "Date invalide", 400, {"limit": "număr întreg"})

    where = (" where " + " and ".join(cond)) if cond else ""
    rows = interogare(SELECT_ADMIN + where + " order by o.actualizat_la desc, o.id limit %(limit)s offset %(offset)s", p)
    total = rows[0]["total"] if rows else 0
    return jsonify(obiective=[_ser(r) for r in rows], total=total)


@bp.post("/obiective")
@doar_admin
def adauga():
    v = _valideaza(_corp(), partial=False)
    with tranzactie() as conn:
        oid = conn.execute(
            """insert into app.obiective (sursa, nume, categorie, descriere, creat_de, activ, geom)
               values ('manual', %s, %s::app.categorie_loc, %s, %s, %s,
                       st_setsrid(st_makepoint(%s, %s), 4326)::geography)
               returning id""",
            (v["nume"], v["categorie"], v.get("descriere"), utilizator_curent()["id"], v.get("activ", True),
             v["lon"], v["lat"]),
        ).fetchone()["id"]
    return jsonify(obiectiv=_obiectiv(oid)), 201


@bp.patch("/obiective/<int:oid>")
@doar_admin
def actualizeaza(oid: int):
    v = _valideaza(_corp(), partial=True)
    if not v:
        raise ApiError("VALIDARE", "Nimic de actualizat", 400)
    seturi, params = [], []
    for camp in ("nume", "descriere", "activ"):
        if camp in v:
            seturi.append(f"{camp} = %s")
            params.append(v[camp])
    if "categorie" in v:
        seturi.append("categorie = %s::app.categorie_loc")
        params.append(v["categorie"])
    if "lon" in v:
        seturi.append("geom = st_setsrid(st_makepoint(%s, %s), 4326)::geography")
        params += [v["lon"], v["lat"]]
    with tranzactie() as conn:
        rand = conn.execute(f"update app.obiective set {', '.join(seturi)} where id = %s returning id",
                            (*params, oid)).fetchone()
    if rand is None:
        raise ApiError("NEGASIT", "Obiectivul nu există", 404)
    return jsonify(obiectiv=_obiectiv(oid))


@bp.delete("/obiective/<int:oid>")
@doar_admin
def dezactiveaza(oid: int):
    with tranzactie() as conn:
        rand = conn.execute("update app.obiective set activ = false where id = %s returning id", (oid,)).fetchone()
    if rand is None:
        raise ApiError("NEGASIT", "Obiectivul nu există", 404)
    return "", 204
