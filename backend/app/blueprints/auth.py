"""Blueprint auth — înregistrare, autentificare, profil, schimbare parolă,
deconectare de pe toate dispozitivele (T12, T13).

    POST  /api/auth/inregistrare         {email, nume_afisat, parola}          -> 201 {token, utilizator}
    POST  /api/auth/autentificare        {email, parola}                       -> 200 {token, utilizator}
    GET   /api/auth/profil                                                     -> 200 {utilizator}
    PATCH /api/auth/profil               {nume_afisat?, vizibilitate_harta?}    -> 200 {utilizator}
    POST  /api/auth/schimba-parola       {parola_curenta, parola_noua}         -> 200 {token}
    POST  /api/auth/deconectare-toate                                          -> 204

Token-ul se trimite în antetul  Authorization: Bearer <token>.
Conturile noi au mereu rolul 'user'; un admin se face din BD:
    update app.utilizatori set rol = 'admin' where email = '...';
"""
from __future__ import annotations

import re

from flask import Blueprint, g, jsonify, request
from psycopg import errors as pg_errors

from ..db import interogare, tranzactie
from ..erori import ApiError
from ..extensii import limiter
from ..securitate import (
    COLOANE_UTILIZATOR,
    autentificat,
    genereaza_token,
    hash_parola,
    utilizator_public,
    valideaza_parola,
    verifica_parola,
)

bp = Blueprint("auth", __name__)

RE_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VIZIBILITATI = ("privat", "prieteni", "public")
LIMITA_AUTH = "10 per minute"


def _corp() -> dict:
    date = request.get_json(silent=True)
    if not isinstance(date, dict):
        raise ApiError("VALIDARE", "Corpul cererii trebuie să fie un obiect JSON", 400)
    return date


def _email(valoare) -> str:
    email = valoare.strip().lower() if isinstance(valoare, str) else ""
    if not RE_EMAIL.match(email) or len(email) > 254:
        raise ApiError("VALIDARE", "Date invalide", 400, {"email": "adresă de email invalidă"})
    return email


def _nume_afisat(valoare) -> str:
    nume = " ".join(valoare.split()) if isinstance(valoare, str) else ""
    if not 2 <= len(nume) <= 50:
        raise ApiError("VALIDARE", "Date invalide", 400, {"nume_afisat": "între 2 și 50 de caractere"})
    return nume


@bp.post("/inregistrare")
@limiter.limit(LIMITA_AUTH)
def inregistrare():
    d = _corp()
    erori: dict[str, str] = {}
    valori = {}
    for camp, fn in (("email", _email), ("nume_afisat", _nume_afisat), ("parola", valideaza_parola)):
        try:
            valori[camp] = fn(d.get(camp))
        except ApiError as e:
            erori.update(e.campuri or {})
    if erori:
        raise ApiError("VALIDARE", "Date invalide", 400, erori)

    try:
        with tranzactie() as conn:
            u = conn.execute(
                f"""insert into app.utilizatori (email, nume_afisat, parola_hash)
                    values (%s, %s, %s)
                    returning {COLOANE_UTILIZATOR}""",
                (valori["email"], valori["nume_afisat"], hash_parola(valori["parola"])),
            ).fetchone()
    except pg_errors.UniqueViolation:
        raise ApiError("EMAIL_EXISTENT", "Există deja un cont cu acest email", 409, {"email": "deja folosit"})

    return jsonify(token=genereaza_token(u), utilizator=utilizator_public(u)), 201


@bp.post("/autentificare")
@limiter.limit(LIMITA_AUTH)
def autentificare():
    d = _corp()
    email = d.get("email").strip().lower() if isinstance(d.get("email"), str) else ""
    parola = d.get("parola") if isinstance(d.get("parola"), str) else ""
    if not email or not parola:
        raise ApiError("VALIDARE", "Date invalide", 400,
                       {k: "obligatoriu" for k, v in (("email", email), ("parola", parola)) if not v})

    u = interogare(
        f"select {COLOANE_UTILIZATOR}, parola_hash from app.utilizatori where email = %s",
        (email,), unul=True,
    )
    # verifica_parola rulează bcrypt și când u e None (timp de răspuns constant)
    if not verifica_parola(parola, u["parola_hash"] if u else None):
        raise ApiError("CREDENTIALE_INVALIDE", "Email sau parolă greșite", 401)
    if u["blocat"]:
        raise ApiError("CONT_BLOCAT", "Contul este blocat", 403)

    return jsonify(token=genereaza_token(u), utilizator=utilizator_public(u))


@bp.get("/profil")
@autentificat
def profil():
    return jsonify(utilizator=utilizator_public(g.utilizator))


@bp.patch("/profil")
@autentificat
def actualizeaza_profil():
    d = _corp()
    seturi, params, erori = [], [], {}
    if "nume_afisat" in d:
        try:
            params.append(_nume_afisat(d["nume_afisat"]))
            seturi.append("nume_afisat = %s")
        except ApiError as e:
            erori.update(e.campuri or {})
    if "vizibilitate_harta" in d:
        if d["vizibilitate_harta"] in VIZIBILITATI:
            params.append(d["vizibilitate_harta"])
            seturi.append("vizibilitate_harta = %s")
        else:
            erori["vizibilitate_harta"] = "una dintre: " + ", ".join(VIZIBILITATI)
    if erori:
        raise ApiError("VALIDARE", "Date invalide", 400, erori)
    if not seturi:
        raise ApiError("VALIDARE", "Nimic de actualizat", 400)

    with tranzactie() as conn:
        u = conn.execute(
            f"update app.utilizatori set {', '.join(seturi)} where id = %s returning {COLOANE_UTILIZATOR}",
            (*params, g.utilizator["id"]),
        ).fetchone()
    return jsonify(utilizator=utilizator_public(u))


@bp.post("/schimba-parola")
@limiter.limit(LIMITA_AUTH)
@autentificat
def schimba_parola():
    d = _corp()
    parola_noua = valideaza_parola(d.get("parola_noua"), "parola_noua")
    curenta = d.get("parola_curenta") if isinstance(d.get("parola_curenta"), str) else ""

    rand = interogare("select parola_hash from app.utilizatori where id = %s", (g.utilizator["id"],), unul=True)
    if not verifica_parola(curenta, rand["parola_hash"]):
        raise ApiError("CREDENTIALE_INVALIDE", "Parola curentă este greșită", 401,
                       {"parola_curenta": "greșită"})

    # versiune_token + 1: celelalte sesiuni se închid, aceasta primește token nou
    with tranzactie() as conn:
        u = conn.execute(
            f"""update app.utilizatori
                   set parola_hash = %s, versiune_token = versiune_token + 1
                 where id = %s
             returning {COLOANE_UTILIZATOR}""",
            (hash_parola(parola_noua), g.utilizator["id"]),
        ).fetchone()
    return jsonify(token=genereaza_token(u))


@bp.post("/deconectare-toate")
@autentificat
def deconectare_toate():
    with tranzactie() as conn:
        conn.execute("update app.utilizatori set versiune_token = versiune_token + 1 where id = %s",
                     (g.utilizator["id"],))
    return "", 204
