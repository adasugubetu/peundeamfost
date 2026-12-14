"""Blueprint calatorii — călătoriile utilizatorului, traseul și kilometrii (T18).

    GET    /api/calatorii                                   -> {calatorii: [{..., nr_locuri, km}]}
    POST   /api/calatorii       {titlu, descriere?, data_inceput?, data_sfarsit?}  -> 201 {calatorie}
    GET    /api/calatorii/<id>                              -> {calatorie, locatii: [...] în ordinea traseului}
    PATCH  /api/calatorii/<id>  aceleași câmpuri            -> {calatorie}
    DELETE /api/calatorii/<id>                              -> 204 (locațiile rămân, fără călătorie)
    GET    /api/calatorii/<id>/traseu                       -> Feature LineString (geo+json), properties: km, segmente_km
    PUT    /api/calatorii/<id>/ordine  {locatii: [id, ...]} -> {locatii} (reordonare manuală)

O locație intră într-o călătorie prin POST/PATCH /api/locatii cu calatorie_id.
Ordinea traseului: data_vizita, apoi ordine, apoi momentul adăugării (ca în db/05).
"""
from __future__ import annotations

import json
from datetime import date

from flask import Blueprint, jsonify, request

from ..db import interogare, tranzactie
from ..erori import ApiError
from ..securitate import autentificat, utilizator_curent
from .locatii import SELECT_LOCATIE, _serializeaza

bp = Blueprint("calatorii", __name__)

ORDINE_TRASEU = "l.data_vizita nulls last, l.ordine nulls last, l.creat_la, l.id"
# segmentele lungi se desenează ca arce de cerc mare (zboruri), nu ca linii drepte în Mercator
SEGMENTARE_M = 50_000

SELECT_CALATORIE = """
    select c.id, c.titlu, c.descriere, c.data_inceput, c.data_sfarsit, c.creat_la,
           k.nr_locuri, k.km::float as km
      from app.calatorii c
      join app.v_calatorii_km k on k.calatorie_id = c.id
"""


def _uid() -> int:
    return utilizator_curent()["id"]


def _ser(r: dict) -> dict:
    r = dict(r)
    for k in ("data_inceput", "data_sfarsit", "creat_la"):
        if r.get(k) is not None:
            r[k] = r[k].isoformat()
    return r


def _corp() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ApiError("VALIDARE", "Corpul cererii trebuie să fie un obiect JSON", 400)
    return d


def _valideaza(d: dict, partial: bool) -> dict:
    v, e = {}, {}
    if "titlu" in d or not partial:
        t = " ".join(d.get("titlu").split()) if isinstance(d.get("titlu"), str) else ""
        if 1 <= len(t) <= 100:
            v["titlu"] = t
        else:
            e["titlu"] = "obligatoriu, maximum 100 de caractere"
    if "descriere" in d:
        x = d["descriere"]
        if x is None or (isinstance(x, str) and len(x) <= 5000):
            v["descriere"] = (x.strip() or None) if x else None
        else:
            e["descriere"] = "text de maximum 5000 de caractere"
    for camp in ("data_inceput", "data_sfarsit"):
        if camp in d:
            if d[camp] is None:
                v[camp] = None
                continue
            try:
                v[camp] = date.fromisoformat(d[camp])
            except (TypeError, ValueError):
                e[camp] = "format YYYY-MM-DD"
    if e:
        raise ApiError("VALIDARE", "Date invalide", 400, e)
    return v


def _verifica_interval(inceput, sfarsit) -> None:
    if inceput and sfarsit and sfarsit < inceput:
        raise ApiError("VALIDARE", "Date invalide", 400, {"data_sfarsit": "nu poate fi înainte de data_inceput"})


def _calatorie(cid: int) -> dict:
    c = interogare(SELECT_CALATORIE + " where c.id = %s and c.utilizator_id = %s", (cid, _uid()), unul=True)
    if c is None:
        raise ApiError("NEGASIT", "Călătoria nu există", 404)
    return _ser(c)


def _locatii(cid: int) -> list[dict]:
    rows = interogare(SELECT_LOCATIE + f" where l.calatorie_id = %s and l.utilizator_id = %s order by {ORDINE_TRASEU}",
                      (cid, _uid()))
    return [_serializeaza(r) for r in rows]


# ------------------------------------------------------------------ rute
@bp.get("", strict_slashes=False)
@autentificat
def lista():
    rows = interogare(SELECT_CALATORIE + " where c.utilizator_id = %s"
                      " order by c.data_inceput desc nulls last, c.creat_la desc", (_uid(),))
    return jsonify(calatorii=[_ser(r) for r in rows])


@bp.post("", strict_slashes=False)
@autentificat
def adauga():
    v = _valideaza(_corp(), partial=False)
    _verifica_interval(v.get("data_inceput"), v.get("data_sfarsit"))
    with tranzactie() as conn:
        cid = conn.execute(
            """insert into app.calatorii (utilizator_id, titlu, descriere, data_inceput, data_sfarsit)
               values (%s, %s, %s, %s, %s) returning id""",
            (_uid(), v["titlu"], v.get("descriere"), v.get("data_inceput"), v.get("data_sfarsit")),
        ).fetchone()["id"]
    return jsonify(calatorie=_calatorie(cid)), 201


@bp.get("/<int:cid>")
@autentificat
def detalii(cid: int):
    return jsonify(calatorie=_calatorie(cid), locatii=_locatii(cid))


@bp.patch("/<int:cid>")
@autentificat
def actualizeaza(cid: int):
    v = _valideaza(_corp(), partial=True)
    if not v:
        raise ApiError("VALIDARE", "Nimic de actualizat", 400)
    actual = _calatorie(cid)  # 404 dacă nu e a utilizatorului
    _verifica_interval(v.get("data_inceput", actual["data_inceput"] and date.fromisoformat(actual["data_inceput"])),
                       v.get("data_sfarsit", actual["data_sfarsit"] and date.fromisoformat(actual["data_sfarsit"])))
    seturi = ", ".join(f"{k} = %s" for k in v)
    with tranzactie() as conn:
        conn.execute(f"update app.calatorii set {seturi} where id = %s and utilizator_id = %s",
                     (*v.values(), cid, _uid()))
    return jsonify(calatorie=_calatorie(cid))


@bp.delete("/<int:cid>")
@autentificat
def sterge(cid: int):
    with tranzactie() as conn:
        rand = conn.execute("delete from app.calatorii where id = %s and utilizator_id = %s returning id",
                            (cid, _uid())).fetchone()
    if rand is None:
        raise ApiError("NEGASIT", "Călătoria nu există", 404)
    return "", 204


@bp.get("/<int:cid>/traseu")
@autentificat
def traseu(cid: int):
    c = _calatorie(cid)
    r = interogare(
        f"""with puncte as (
                select l.geom, row_number() over (order by {ORDINE_TRASEU}) as rn
                  from app.locatii l where l.calatorie_id = %(cid)s
            )
            select st_asgeojson(st_segmentize(app.traseu_calatorie(%(cid)s)::geography, %(seg)s), 6) as geojson,
                   coalesce((select array_agg(round((st_distance(a.geom, b.geom) / 1000)::numeric, 1)::float order by a.rn)
                               from puncte a join puncte b on b.rn = a.rn + 1), '{{}}') as segmente_km""",
        {"cid": cid, "seg": SEGMENTARE_M}, unul=True)
    feature = {
        "type": "Feature",
        "id": cid,
        "geometry": json.loads(r["geojson"]) if r["geojson"] else None,
        "properties": {"calatorie_id": cid, "titlu": c["titlu"], "km": c["km"],
                       "nr_locuri": c["nr_locuri"], "segmente_km": r["segmente_km"]},
    }
    resp = jsonify(feature)
    resp.mimetype = "application/geo+json"
    return resp


@bp.put("/<int:cid>/ordine")
@autentificat
def reordoneaza(cid: int):
    _calatorie(cid)
    ids = _corp().get("locatii")
    if not isinstance(ids, list) or not all(isinstance(i, int) and not isinstance(i, bool) for i in ids) \
            or len(set(ids)) != len(ids):
        raise ApiError("VALIDARE", "Date invalide", 400, {"locatii": "listă de id-uri distincte"})
    with tranzactie() as conn:
        existente = {r["id"] for r in conn.execute(
            "select id from app.locatii where calatorie_id = %s and utilizator_id = %s", (cid, _uid()))}
        if set(ids) != existente:
            raise ApiError("VALIDARE", "Date invalide", 400,
                           {"locatii": "trebuie să conțină exact locațiile călătoriei"})
        conn.execute(
            """update app.locatii l set ordine = n.ordine
                 from unnest(%s::bigint[]) with ordinality as n(id, ordine)
                where l.id = n.id""", (ids,))
    return jsonify(locatii=_locatii(cid))
