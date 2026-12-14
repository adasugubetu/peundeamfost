"""Parole, token-uri JWT și decoratorii de acces (T12, T13).

Token-ul JWT (HS256) conține:
    sub  – id-ul utilizatorului (string, cerut de RFC 7519)
    rol  – 'user' / 'admin' (informativ pentru frontend: afișarea meniului de admin)
    ver  – versiune_token din BD; crește la schimbarea parolei și la „deconectare
           de pe toate dispozitivele”, așa că token-urile vechi devin invalide
    iat, exp

Pe server, la fiecare cerere protejată, rolul și starea contului se citesc din BD,
nu din token: un utilizator retrogradat sau blocat pierde accesul imediat.

Utilizare în blueprint-uri:

    from ..securitate import autentificat, doar_admin, utilizator_curent

    @bp.get("/")
    @autentificat
    def lista():
        uid = utilizator_curent()["id"]
        ...

    @bp.delete("/<int:id>")
    @doar_admin
    def sterge(id): ...
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import wraps
from typing import Any, Callable

import bcrypt
import jwt
from flask import current_app, g, request

from .db import interogare
from .erori import ApiError

ALGORITM = "HS256"
RUNDE_BCRYPT = 12
# bcrypt ia în calcul doar primii 72 de octeți; mai mult refuzăm explicit
PAROLA_MIN, PAROLA_MAX_OCTETI = 8, 72

# hash fictiv: la login cu email inexistent tot rulăm bcrypt, ca timpul de
# răspuns să nu dezvăluie dacă emailul are cont
_HASH_FICTIV = bcrypt.hashpw(b"parola-fictiva-pentru-timp-constant", bcrypt.gensalt(RUNDE_BCRYPT))

COLOANE_UTILIZATOR = "id, email::text as email, nume_afisat, rol, vizibilitate_harta, blocat, versiune_token, creat_la"


# --------------------------------------------------------------------------- parole
def hash_parola(parola: str) -> str:
    return bcrypt.hashpw(parola.encode("utf-8"), bcrypt.gensalt(RUNDE_BCRYPT)).decode("ascii")


def verifica_parola(parola: str, hash_salvat: str | None) -> bool:
    hash_b = hash_salvat.encode("ascii") if hash_salvat else _HASH_FICTIV
    ok = bcrypt.checkpw(parola.encode("utf-8"), hash_b)
    return ok and hash_salvat is not None


def valideaza_parola(parola: Any, camp: str = "parola") -> str:
    if not isinstance(parola, str) or len(parola) < PAROLA_MIN:
        raise ApiError("VALIDARE", "Date invalide", 400, {camp: f"minimum {PAROLA_MIN} caractere"})
    if len(parola.encode("utf-8")) > PAROLA_MAX_OCTETI:
        raise ApiError("VALIDARE", "Date invalide", 400, {camp: "prea lungă (maximum 72 de octeți)"})
    return parola


# --------------------------------------------------------------------------- JWT
def genereaza_token(utilizator: dict) -> str:
    acum = datetime.now(timezone.utc)
    payload = {
        "sub": str(utilizator["id"]),
        "rol": utilizator["rol"],
        "ver": utilizator["versiune_token"],
        "iat": acum,
        "exp": acum + timedelta(hours=current_app.config["JWT_ORE_VALABILITATE"]),
    }
    return jwt.encode(payload, _secret(), algorithm=ALGORITM)


def _secret() -> str:
    secret = current_app.config.get("JWT_SECRET")
    if not secret:
        raise ApiError("CONFIGURARE", "JWT_SECRET nu este setat pe server", 503)
    return secret


def _decodeaza(token: str) -> dict:
    try:
        return jwt.decode(token, _secret(), algorithms=[ALGORITM],
                          options={"require": ["sub", "ver", "exp", "iat"]})
    except jwt.ExpiredSignatureError:
        raise ApiError("TOKEN_EXPIRAT", "Sesiunea a expirat, autentifică-te din nou", 401)
    except jwt.InvalidTokenError:
        raise ApiError("TOKEN_INVALID", "Token invalid", 401)


def _token_din_cerere() -> str | None:
    antet = request.headers.get("Authorization", "")
    tip, _, token = antet.partition(" ")
    if tip.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


def _incarca_utilizator(payload: dict) -> dict:
    try:
        uid = int(payload["sub"])
    except (TypeError, ValueError):
        raise ApiError("TOKEN_INVALID", "Token invalid", 401)
    u = interogare(f"select {COLOANE_UTILIZATOR} from app.utilizatori where id = %s", (uid,), unul=True)
    if u is None or u["versiune_token"] != payload["ver"]:
        raise ApiError("TOKEN_INVALID", "Sesiunea nu mai este validă, autentifică-te din nou", 401)
    if u["blocat"]:
        raise ApiError("CONT_BLOCAT", "Contul este blocat", 403)
    return u


# --------------------------------------------------------------------------- decoratori
def autentificat(f: Callable) -> Callable:
    """Cere un JWT valid. Pune utilizatorul (din BD) în g.utilizator."""

    @wraps(f)
    def _wrap(*args, **kwargs):
        token = _token_din_cerere()
        if token is None:
            raise ApiError("NEAUTENTIFICAT", "Autentificare necesară", 401)
        g.utilizator = _incarca_utilizator(_decodeaza(token))
        return f(*args, **kwargs)

    return _wrap


def doar_admin(f: Callable) -> Callable:
    """Ca @autentificat, plus rol = 'admin' (citit din BD, nu din token)."""

    @wraps(f)
    @autentificat
    def _wrap(*args, **kwargs):
        if g.utilizator["rol"] != "admin":
            raise ApiError("INTERZIS", "Acțiune permisă doar administratorilor", 403)
        return f(*args, **kwargs)

    return _wrap


def autentificat_optional(f: Callable) -> Callable:
    """Pentru rute publice care arată mai mult unui utilizator logat (ex. hărți publice).
    g.utilizator e None fără token; un token prezent dar invalid tot dă 401."""

    @wraps(f)
    def _wrap(*args, **kwargs):
        token = _token_din_cerere()
        g.utilizator = _incarca_utilizator(_decodeaza(token)) if token else None
        return f(*args, **kwargs)

    return _wrap


def utilizator_curent() -> dict | None:
    return g.get("utilizator")


def utilizator_public(u: dict) -> dict:
    """Ce trimitem frontend-ului despre contul propriu (fără hash / versiune_token)."""
    return {
        "id": u["id"],
        "email": u["email"],
        "nume_afisat": u["nume_afisat"],
        "rol": u["rol"],
        "vizibilitate_harta": u["vizibilitate_harta"],
        "creat_la": u["creat_la"].isoformat() if u.get("creat_la") else None,
    }
