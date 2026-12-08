"""Blueprint locatii — CRUD locuri ca GeoJSON, filtrare bbox / categorie, import lot din poze (T16, T33).

Gol în M1; rutele se adaugă în etapele următoare.
"""
from flask import Blueprint

bp = Blueprint("locatii", __name__)
