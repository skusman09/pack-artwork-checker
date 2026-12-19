from io import BytesIO
from pathlib import Path
import sys
from types import ModuleType

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app.core.config import Settings, normalize_database_url, settings
from app.core.database import engine, get_db
from app.core.storage import S3StorageAdapter, get_storage_adapter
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


def test_root_ping_returns_ok_without_db_dependency(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "valid-secret-value-for-testing")

    def _fail_if_db_used() -> None:
        raise AssertionError("GET / must not invoke the database dependency")

    app.dependency_overrides[get_db] = _fail_if_db_used
    try:
        with TestClient(app) as client:
            resp = client.get("/")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "packguard-api"}


def test_neon_pool_resilience_settings() -> None:
    assert engine.pool._pre_ping is True
    assert engine.pool._recycle == 300


def _install_fake_boto3(monkeypatch: pytest.MonkeyPatch) -> dict[str, object]:
    captured: dict[str, object] = {}

    class FakeConfig:
        def __init__(self, **kwargs: object) -> None:
            self.kwargs = kwargs

    class FakeClient:
        def put_object(self, **kwargs: object) -> None:
            captured["put_object"] = kwargs

        def get_object(self, **kwargs: object) -> dict[str, object]:
            captured["get_object"] = kwargs
            return {"Body": BytesIO(b"png-bytes")}

    def fake_client(service_name: str, **kwargs: object) -> FakeClient:
        captured["service_name"] = service_name
        captured["client_kwargs"] = kwargs
        return FakeClient()

    fake_boto3 = ModuleType("boto3")
    fake_boto3.client = fake_client  # type: ignore[attr-defined]

    fake_botocore = ModuleType("botocore")
    fake_botocore_config = ModuleType("botocore.config")
    fake_botocore_config.Config = FakeConfig  # type: ignore[attr-defined]

    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)
    monkeypatch.setitem(sys.modules, "botocore", fake_botocore)
    monkeypatch.setitem(sys.modules, "botocore.config", fake_botocore_config)
    return captured


def test_r2_storage_adapter_client_config_and_public_url(monkeypatch: pytest.MonkeyPatch) -> None:
    captured = _install_fake_boto3(monkeypatch)
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "r2")
    monkeypatch.setattr(
        settings, "S3_ENDPOINT_URL", " https://acct123.r2.cloudflarestorage.com/// "
    )
    monkeypatch.setattr(settings, "S3_BUCKET", " /packguard-artworks/ ")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY_ID", " test-access-key ")
    monkeypatch.setattr(settings, "S3_SECRET_ACCESS_KEY", " test-secret-key ")
    monkeypatch.setattr(settings, "S3_REGION", "   ")
    monkeypatch.setattr(settings, "S3_PUBLIC_BASE_URL", "https://pub-bucket.r2.dev///")
    monkeypatch.setattr(settings, "R2_PUBLIC_URL", "https://fallback.example.com/")

    adapter = get_storage_adapter()
    assert isinstance(adapter, S3StorageAdapter)

    file_url = adapter.upload_bytes("/artworks/A02/v1_pack.png/", b"data", "image/png")
    assert file_url == "https://pub-bucket.r2.dev/artworks/A02/v1_pack.png"
    assert "://" in file_url and "//" not in file_url.split("://", 1)[1]

    assert captured["service_name"] == "s3"
    client_kwargs = captured["client_kwargs"]
    assert isinstance(client_kwargs, dict)
    assert client_kwargs["endpoint_url"] == "https://acct123.r2.cloudflarestorage.com"
    assert client_kwargs["aws_access_key_id"] == "test-access-key"
    assert client_kwargs["aws_secret_access_key"] == "test-secret-key"
    assert client_kwargs["region_name"] == "auto"
    assert client_kwargs["config"].kwargs == {
        "signature_version": "s3v4",
        "request_checksum_calculation": "when_required",
        "response_checksum_validation": "when_required",
    }
    assert captured["put_object"] == {
        "Bucket": "packguard-artworks",
        "Key": "artworks/A02/v1_pack.png",
        "Body": b"data",
        "ContentType": "image/png",
    }

    assert adapter.read_bytes("/artworks/A02/v1_pack.png") == b"png-bytes"
    assert captured["get_object"] == {
        "Bucket": "packguard-artworks",
        "Key": "artworks/A02/v1_pack.png",
    }


def test_r2_storage_adapter_url_fallbacks_and_custom_region(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured = _install_fake_boto3(monkeypatch)
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "r2")
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "https://acct123.r2.cloudflarestorage.com/")
    monkeypatch.setattr(settings, "S3_BUCKET", "packguard-artworks")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY_ID", "test-key")
    monkeypatch.setattr(settings, "S3_SECRET_ACCESS_KEY", "test-secret")
    monkeypatch.setattr(settings, "S3_REGION", "ap-south-1")
    monkeypatch.setattr(settings, "S3_PUBLIC_BASE_URL", "   ")
    monkeypatch.setattr(settings, "R2_PUBLIC_URL", "https://cdn.example.com/assets/")

    adapter = get_storage_adapter()
    url = adapter.upload_bytes("artworks/A01/v1.png", b"img", "image/png")
    assert url == "https://cdn.example.com/assets/artworks/A01/v1.png"
    assert captured["client_kwargs"]["region_name"] == "ap-south-1"  # type: ignore[index]

    no_public = S3StorageAdapter(
        endpoint_url="https://acct123.r2.cloudflarestorage.com///",
        bucket="/packguard-artworks/",
        access_key_id="k",
        secret_access_key="s",
    )
    assert (
        no_public.upload_bytes("artworks/A01/v1.png", b"img", "image/png")
        == "https://acct123.r2.cloudflarestorage.com/packguard-artworks/artworks/A01/v1.png"
    )

    aws_default = S3StorageAdapter(
        endpoint_url="",
        bucket="packguard-artworks",
        access_key_id="k",
        secret_access_key="s",
    )
    assert (
        aws_default.upload_bytes("artworks/A01/v1.png", b"img", "image/png")
        == "https://packguard-artworks.s3.amazonaws.com/artworks/A01/v1.png"
    )

    with pytest.raises(RuntimeError, match="S3_BUCKET"):
        S3StorageAdapter(
            endpoint_url="https://acct123.r2.cloudflarestorage.com",
            bucket="   ",
            access_key_id="k",
            secret_access_key="s",
        )
