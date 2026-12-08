"""Format uniform al erorilor (Documentație §4.3):

    {"eroare": {"cod": "VALIDARE", "mesaj": "...", "campuri": {"rating": "între 1 și 5"}}}
"""
from __future__ import annotations

from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

# cod HTTP -> cod de eroare implicit
CODURI = {
    400: "VALIDARE",
    401: "NEAUTENTIFICAT",
    403: "INTERZIS",
    404: "NEGASIT",
    405: "METODA_NEPERMISA",
    409: "CONFLICT",
    413: "PREA_MARE",
    415: "TIP_NESUPORTAT",
    429: "PREA_MULTE_CERERI",
    500: "EROARE_INTERNA",
    503: "INDISPONIBIL",
}


class ApiError(Exception):
    """Ridic-o din orice rută: raise ApiError("VALIDARE", "Date invalide", 400, {"rating": "între 1 și 5"})"""

    def __init__(self, cod: str, mesaj: str, status: int = 400, campuri: dict[str, str] | None = None):
        super().__init__(mesaj)
        self.cod, self.mesaj, self.status, self.campuri = cod, mesaj, status, campuri


def raspuns_eroare(cod: str, mesaj: str, status: int, campuri: dict | None = None):
    corp: dict = {"cod": cod, "mesaj": mesaj}
    if campuri:
        corp["campuri"] = campuri
    return jsonify(eroare=corp), status


def init_erori(app: Flask) -> None:
    @app.errorhandler(ApiError)
    def _api(e: ApiError):
        return raspuns_eroare(e.cod, e.mesaj, e.status, e.campuri)

    @app.errorhandler(HTTPException)
    def _http(e: HTTPException):
        status = e.code or 500
        return raspuns_eroare(CODURI.get(status, "EROARE"), e.description or e.name, status)

    @app.errorhandler(Exception)
    def _neprevazut(e: Exception):
        app.logger.exception("Eroare neprevăzută")
        return raspuns_eroare("EROARE_INTERNA", "A apărut o eroare internă", 500)
