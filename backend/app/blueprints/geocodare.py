"""Blueprint geocodare — proxy Nominatim: căutare și geocodare inversă, cu cache (T32).

Gol în M1; rutele se adaugă în etapele următoare.
"""
from flask import Blueprint

bp = Blueprint("geocodare", __name__)
