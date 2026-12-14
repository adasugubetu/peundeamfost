"""Configurare din variabile de mediu (backend/.env în dezvoltare)."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


class Config:
    DATABASE_URL: str | None = os.getenv("DATABASE_URL")
    JWT_SECRET: str = os.getenv("JWT_SECRET", "")
    JWT_ORE_VALABILITATE: int = int(os.getenv("JWT_ORE_VALABILITATE", "8"))
    CORS_ORIGINS: list[str] = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:4200").split(",")]
    DB_POOL_MIN: int = int(os.getenv("DB_POOL_MIN", "1"))
    DB_POOL_MAX: int = int(os.getenv("DB_POOL_MAX", "5"))
    NOMINATIM_USER_AGENT: str = os.getenv("NOMINATIM_USER_AGENT", "PeUndeAmFost/0.1 (proiect ISI UNSTPB)")
    JSON_AS_ASCII = False


class ConfigTest(Config):
    TESTING = True
    JWT_SECRET = "test-" + "x" * 40
    RATELIMIT_ENABLED = False
