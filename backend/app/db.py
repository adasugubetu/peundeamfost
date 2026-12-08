"""Acces la PostgreSQL (Supabase) prin psycopg 3 + psycopg_pool.

Pooler-ul Supabase în mod transaction nu suportă prepared statements,
de aceea fiecare conexiune are prepare_threshold=None.
Toate interogările sunt parametrizate și califică tabelele cu schema: app.locatii etc.
"""
from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator

from flask import Flask, current_app
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

_EXT_KEY = "pua_pool"


def init_db(app: Flask) -> None:
    url = app.config.get("DATABASE_URL")
    if not url:
        app.logger.warning("DATABASE_URL nu e setat: rutele care folosesc baza de date vor răspunde 503")
        return
    pool = ConnectionPool(
        conninfo=url,
        min_size=app.config["DB_POOL_MIN"],
        max_size=app.config["DB_POOL_MAX"],
        kwargs={"prepare_threshold": None, "row_factory": dict_row, "autocommit": False},
        open=False,
        name="peundeamfost",
    )
    pool.open(wait=False)
    app.extensions[_EXT_KEY] = pool


def pool() -> ConnectionPool:
    p = current_app.extensions.get(_EXT_KEY)
    if p is None:
        from .erori import ApiError

        raise ApiError("BD_INDISPONIBILA", "Baza de date nu este configurată", 503)
    return p


@contextmanager
def tranzactie() -> Iterator[Connection]:
    """O tranzacție pe scriere: commit la final, rollback la excepție."""
    with pool().connection() as conn:
        with conn.transaction():
            yield conn


def interogare(sql: str, params: Any = None, *, unul: bool = False):
    """Citire simplă: întoarce o listă de dict-uri (sau un singur dict / None cu unul=True)."""
    with pool().connection() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchone() if unul else cur.fetchall()
