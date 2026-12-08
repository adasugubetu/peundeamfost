"""GET /api/sanatate — verifică API-ul și conexiunea la baza de date (folosit la setup și la deploy)."""
from flask import Blueprint, jsonify

from ..db import interogare

bp = Blueprint("sanatate", __name__)


@bp.get("/sanatate")
def sanatate():
    rand = interogare(
        """
        select current_setting('server_version') as postgres,
               extensions.postgis_lib_version()   as postgis,
               (select count(*) from app.tari)    as tari,
               (select count(*) from app.judete)  as judete
        """,
        unul=True,
    )
    return jsonify(stare="ok", bd=rand)
