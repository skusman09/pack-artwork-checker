from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app.core.config import Settings, normalize_database_url, settings
from app.main import app

_BACKEND_DIR = Path(__file__).resolve().parents[2]


def test_database_url_normalization_variants() -> None:
    assert (
        normalize_database_url("postgres://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )
    assert (
        normalize_database_url("postgresql://user:pass@host:5432/db?sslmode=require")
        == "postgresql+psycopg://user:pass@host:5432/db?sslmode=require"
    )
    assert (
        normalize_database_url("  POSTGRES://user:Pass@host:5432/db  ")
        == "postgresql+psycopg://user:Pass@host:5432/db"
    )
    already_psycopg = "postgresql+psycopg://user:pass@host:5432/db"
    assert normalize_database_url(already_psycopg) == already_psycopg

    cfg = Settings(
        DATABASE_URL="postgres://u:p@db.example.com:5432/packguard",
        JWT_SECRET_KEY="a" * 32,
        _env_file=None,
    )
    assert cfg.DATABASE_URL == "postgresql+psycopg://u:p@db.example.com:5432/packguard"


def test_cors_origins_list_strips_trailing_slashes() -> None:
    cfg = Settings(
        CORS_ORIGINS=" https://packguard.pages.dev/ , http://localhost:5173/// , , ",
        JWT_SECRET_KEY="a" * 32,
        _env_file=None,
    )
    assert cfg.cors_origins_list == [
        "https://packguard.pages.dev",
        "http://localhost:5173",
    ]


def test_jwt_secret_validation_fails_fast_on_startup(monkeypatch: pytest.MonkeyPatch) -> None:
    for bad_secret in ("", "   ", "replace_with_64_char_random_hex_secret"):
        cfg = Settings(JWT_SECRET_KEY=bad_secret, _env_file=None)
        with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
            cfg.validate_jwt_secret()

    valid_cfg = Settings(JWT_SECRET_KEY="valid-secret-value-for-testing", _env_file=None)
    valid_cfg.validate_jwt_secret()

    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "")
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        with TestClient(app):
            pass


def test_cors_exposes_content_disposition_header(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "valid-secret-value-for-testing")
    origin = settings.cors_origins_list[0]
    with TestClient(app) as client:
        resp = client.options(
            "/api/artworks/export-csv",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin

    with TestClient(app) as client:
        get_resp = client.get("/health", headers={"Origin": origin})
    expose = get_resp.headers.get("access-control-expose-headers", "")
    assert "content-disposition" in expose.lower()


def test_alembic_handles_percent_encoded_password_without_interpolation_error(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    encoded_url = "postgresql+psycopg://postgres:p%40ss%23word%2F1@db.example.com:5432/postgres"
    monkeypatch.setattr(settings, "DATABASE_URL", encoded_url)

    alembic_cfg = Config(str(_BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(_BACKEND_DIR / "alembic"))

    command.upgrade(alembic_cfg, "head", sql=True)
    sql_output = capsys.readouterr().out
    assert "CREATE TABLE artwork_versions" in sql_output
    assert "trg_audit_logs_immutable" in sql_output
