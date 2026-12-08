"""Blueprint auth — înregistrare, autentificare, profil, schimbare parolă, deconectare de pe toate dispozitivele (T12, T13).

Gol în M1; rutele se adaugă în etapele următoare.
"""
from flask import Blueprint

bp = Blueprint("auth", __name__)
