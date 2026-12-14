"""Blueprint locatii — pin-urile utilizatorului (T16). Toate rutele cer autentificare
și lucrează doar pe locațiile utilizatorului curent.

    GET    /api/locatii                  ?calatorie_id=&categorie=&tara=ROU     -> {locatii: [...]}
    GET    /api/locatii/geojson          aceleași filtre                        -> FeatureCollection (pentru GeoJSONLayer)
    GET    /api/locatii/vizitate                                                -> {tari: [...], judete: [...]}
    GET    /api/locatii/<id>                                                    -> {locatie}
    POST   /api/locatii                  {nume, categorie, lon, lat, sursa, ...} -> 201 {locatie}
    POST   /api/locatii                  {obiectiv_id, sursa: "catalog", ...}   -> 201 („Am fost” dintr-un obiectiv)
    PATCH  /api/locatii/<id>             orice câmp editabil                    -> {locatie}
    DELETE /api/locatii/<id>                                                    -> 204

Câmpuri editabile: nume, categorie, lon+lat, nota, rating (1–5), data_vizita (YYYY-MM-DD),
calatorie_id, ordine. tara / judet se calculează în BD (triggerul din T14).
"""
from __future__ import annotations

from datetime import date

from flask import Blueprint, jsonify, request
from psycopg import errors as pg_errors

from ..db import interogare, tranzactie
from ..erori import ApiError
from ..securitate import autentificat, utilizator_curent

bp = Blueprint("locatii", __name__)

CATEGORII = ("oras", "natura", "varf", "castel", "monument", "muzeu",
             "religios", "plaja", "restaurant", "cazare", "altele")
SURSE = ("click", "cautare", "foto", "catalog")

SELECT_LOCATIE = """
    select l.id, l.nume, l.categorie::text as categorie, l.nota, l.rating,
           l.data_vizita, l.ordine, l.sursa, l.calatorie_id, l.obiectiv_id,
           st_x(l.geom::geometry) as lon, st_y(l.geom::geometry) as lat,
           t.cod_iso3 as tara_cod, t.nume_ro as tara,
           j.cod_iso  as judet_cod, j.nume   as judet,
           l.creat_la, l.actualizat_la
      from app.locatii l
      left join app.tari   t on t.id = l.tara_id
      left join app.judete j on j.id = l.judet_id
"""


# ------------------------------------------------------------------ validare
def _corp() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ApiError("VALIDARE", "Corpul cererii trebuie să fie un obiect JSON", 400)
    return d


def _valideaza(d: dict, partial: bool) -> dict:
    """Întoarce doar câmpurile prezente și valide; adună toate erorile într-un singur 400."""
    v, e = {}, {}

    if "nume" in d or not partial:
        nume = " ".join(d.get("nume").split()) if isinstance(d.get("nume"), str) else ""
        if 1 <= len(nume) <= 150:
            v["nume"] = nume
        else:
            e["nume"] = "obligatoriu, maximum 150 de caractere"

    if "categorie" in d or not partial:
        if d.get("categorie") in CATEGORII:
            v["categorie"] = d["categorie"]
        else:
            e["categorie"] = "una dintre: " + ", ".join(CATEGORII)

    if "lon" in d or "lat" in d or not partial:
        lon, lat = d.get("lon"), d.get("lat")
        ok = all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (lon, lat))
        if ok and -180 <= lon <= 180 and -90 <= lat <= 90:
            v["lon"], v["lat"] = float(lon), float(lat)
        else:
            e["lon"] = e["lat"] = "coordonate WGS84 obligatorii: lon între -180 și 180, lat între -90 și 90"

    if "nota" in d:
        if d["nota"] is None or (isinstance(d["nota"], str) and len(d["nota"]) <= 2000):
            v["nota"] = (d["nota"].strip() or None) if d["nota"] else None
        else:
            e["nota"] = "text de maximum 2000 de caractere"

    if "rating" in d:
        r = d["rating"]
        if r is None or (isinstance(r, int) and not isinstance(r, bool) and 1 <= r <= 5):
            v["rating"] = r
        else:
            e["rating"] = "între 1 și 5"

    if "data_vizita" in d:
        dv = d["data_vizita"]
        if dv is None:
            v["data_vizita"] = None
        else:
            try:
                zi = date.fromisoformat(dv)
                if zi > date.today():
                    e["data_vizita"] = "nu poate fi în viitor"
                else:
                    v["data_vizita"] = zi
            except (TypeError, ValueError):
                e["data_vizita"] = "format YYYY-MM-DD"

    for camp in ("calatorie_id", "ordine"):
        if camp in d:
            x = d[camp]
            if x is None or (isinstance(x, int) and not isinstance(x, bool) and x >= 0):
                v[camp] = x
            else:
                e[camp] = "număr întreg pozitiv sau null"

    if e:
        raise ApiError("VALIDARE", "Date invalide", 400, e)
    return v


def _locatie(uid: int, lid: int) -> dict:
    loc = interogare(SELECT_LOCATIE + " where l.id = %s and l.utilizator_id = %s", (lid, uid), unul=True)
    if loc is None:
        raise ApiError("NEGASIT", "Locația nu există", 404)
    return _serializeaza(loc)


def _serializeaza(r: dict) -> dict:
    r = dict(r)
    for k in ("data_vizita", "creat_la", "actualizat_la"):
        if r.get(k) is not None:
            r[k] = r[k].isoformat()
    return r


def _filtre(uid: int) -> tuple[str, list]:
    cond, params = ["l.utilizator_id = %s"], [uid]
    a = request.args
    if a.get("calatorie_id"):
        if not a["calatorie_id"].isdigit():
            raise ApiError("VALIDARE", "Date invalide", 400, {"calatorie_id": "număr întreg"})
        cond.append("l.calatorie_id = %s")
        params.append(int(a["calatorie_id"]))
    if a.get("categorie"):
        if a["categorie"] not in CATEGORII:
            raise ApiError("VALIDARE", "Date invalide", 400, {"categorie": "categorie necunoscută"})
        cond.append("l.categorie = %s::app.categorie_loc")
        params.append(a["categorie"])
    if a.get("tara"):
        cond.append("t.cod_iso3 = %s")
        params.append(a["tara"].upper())
    return " where " + " and ".join(cond), params


def _erori_fk(e: Exception):
    """Traduce încălcările de constrângeri în erori de validare clare."""
    if isinstance(e, pg_errors.UniqueViolation):
        raise ApiError("CONFLICT", "Ai marcat deja acest obiectiv ca vizitat", 409, {"obiectiv_id": "deja vizitat"})
    if isinstance(e, pg_errors.ForeignKeyViolation):
        raise ApiError("VALIDARE", "Date invalide", 400, {"calatorie_id": "călătoria nu există sau nu e a ta"})
    raise e


# ------------------------------------------------------------------ rute
@bp.get("", strict_slashes=False)
@autentificat
def lista():
    where, params = _filtre(utilizator_curent()["id"])
    rows = interogare(SELECT_LOCATIE + where + " order by l.data_vizita desc nulls last, l.creat_la desc", params)
    return jsonify(locatii=[_serializeaza(r) for r in rows])


@bp.get("/geojson")
@autentificat
def geojson():
    where, params = _filtre(utilizator_curent()["id"])
    rows = interogare(SELECT_LOCATIE + where + " order by l.id", params)
    features = []
    for r in rows:
        r = _serializeaza(r)
        lon, lat = r.pop("lon"), r.pop("lat")
        features.append({"type": "Feature", "id": r["id"],
                         "geometry": {"type": "Point", "coordinates": [lon, lat]},
                         "properties": r})
    resp = jsonify(type="FeatureCollection", features=features)
    resp.mimetype = "application/geo+json"
    return resp


@bp.get("/vizitate")
@autentificat
def vizitate():
    """Țările și județele cu cel puțin un loc — pentru colorarea straturilor (T23)."""
    uid = utilizator_curent()["id"]
    tari = interogare(
        """select t.id, t.cod_iso3, t.nume_ro, count(*) as nr_locuri
             from app.locatii l join app.tari t on t.id = l.tara_id
            where l.utilizator_id = %s
            group by t.id order by t.nume_ro""", (uid,))
    judete = interogare(
        """select j.id, j.cod_iso, j.nume, j.regiune, count(*) as nr_locuri
             from app.locatii l join app.judete j on j.id = l.judet_id
            where l.utilizator_id = %s
            group by j.id order by j.nume""", (uid,))
    return jsonify(tari=tari, judete=judete)


@bp.get("/<int:lid>")
@autentificat
def detalii(lid: int):
    return jsonify(locatie=_locatie(utilizator_curent()["id"], lid))


@bp.post("", strict_slashes=False)
@autentificat
def adauga():
    uid = utilizator_curent()["id"]
    d = _corp()
    sursa = d.get("sursa")
    if sursa not in SURSE:
        raise ApiError("VALIDARE", "Date invalide", 400, {"sursa": "una dintre: " + ", ".join(SURSE)})

    obiectiv_id = d.get("obiectiv_id")
    if sursa == "catalog":
        # „Am fost” dintr-un obiectiv: nume, categorie și poziție vin din catalog dacă lipsesc
        if not isinstance(obiectiv_id, int) or isinstance(obiectiv_id, bool):
            raise ApiError("VALIDARE", "Date invalide", 400, {"obiectiv_id": "obligatoriu pentru sursa catalog"})
        ob = interogare(
            """select nume, categorie::text as categorie,
                      st_x(geom::geometry) as lon, st_y(geom::geometry) as lat
                 from app.obiective where id = %s and activ""", (obiectiv_id,), unul=True)
        if ob is None:
            raise ApiError("NEGASIT", "Obiectivul nu există", 404)
        d = {**ob, **{k: x for k, x in d.items() if x is not None}}
    elif obiectiv_id is not None:
        raise ApiError("VALIDARE", "Date invalide", 400, {"obiectiv_id": "doar pentru sursa catalog"})

    v = _valideaza(d, partial=False)
    try:
        with tranzactie() as conn:
            lid = conn.execute(
                """insert into app.locatii (utilizator_id, nume, categorie, nota, rating, data_vizita,
                                            calatorie_id, ordine, obiectiv_id, sursa, geom)
                   values (%s, %s, %s::app.categorie_loc, %s, %s, %s, %s, %s, %s, %s,
                           st_setsrid(st_makepoint(%s, %s), 4326)::geography)
                   returning id""",
                (uid, v["nume"], v["categorie"], v.get("nota"), v.get("rating"), v.get("data_vizita"),
                 v.get("calatorie_id"), v.get("ordine"), obiectiv_id if sursa == "catalog" else None,
                 sursa, v["lon"], v["lat"]),
            ).fetchone()["id"]
            if sursa == "catalog":
                # odată vizitat, obiectivul iese din „Vreau să merg”
                conn.execute("delete from app.dorinte where utilizator_id = %s and obiectiv_id = %s",
                             (uid, obiectiv_id))
    except (pg_errors.UniqueViolation, pg_errors.ForeignKeyViolation) as e:
        _erori_fk(e)
    return jsonify(locatie=_locatie(uid, lid)), 201


@bp.patch("/<int:lid>")
@autentificat
def actualizeaza(lid: int):
    uid = utilizator_curent()["id"]
    v = _valideaza(_corp(), partial=True)
    if not v:
        raise ApiError("VALIDARE", "Nimic de actualizat", 400)

    seturi, params = [], []
    for camp in ("nume", "nota", "rating", "data_vizita", "calatorie_id", "ordine"):
        if camp in v:
            seturi.append(f"{camp} = %s")
            params.append(v[camp])
    if "categorie" in v:
        seturi.append("categorie = %s::app.categorie_loc")
        params.append(v["categorie"])
    if "lon" in v:
        seturi.append("geom = st_setsrid(st_makepoint(%s, %s), 4326)::geography")
        params += [v["lon"], v["lat"]]

    try:
        with tranzactie() as conn:
            rand = conn.execute(
                f"update app.locatii set {', '.join(seturi)} where id = %s and utilizator_id = %s returning id",
                (*params, lid, uid),
            ).fetchone()
    except (pg_errors.UniqueViolation, pg_errors.ForeignKeyViolation) as e:
        _erori_fk(e)
    if rand is None:
        raise ApiError("NEGASIT", "Locația nu există", 404)
    return jsonify(locatie=_locatie(uid, lid))


@bp.delete("/<int:lid>")
@autentificat
def sterge(lid: int):
    with tranzactie() as conn:
        rand = conn.execute("delete from app.locatii where id = %s and utilizator_id = %s returning id",
                            (lid, utilizator_curent()["id"])).fetchone()
    if rand is None:
        raise ApiError("NEGASIT", "Locația nu există", 404)
    return "", 204
