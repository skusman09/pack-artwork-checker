from collections.abc import Generator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# Ensure every model is imported before metadata/FK operations.
import app.audit.models  # noqa: F401
import app.auth.models  # noqa: F401
import app.artworks.models  # noqa: F401
import app.checker.models  # noqa: F401
import app.products.models  # noqa: F401
import app.workflow.models  # noqa: F401

_BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture()
def seed_reviewers(monkeypatch: pytest.MonkeyPatch) -> None:
    emails = {
        "SEED_DESIGN_LEAD_1_EMAIL": "design1@example.invalid",
        "SEED_DESIGN_LEAD_2_EMAIL": "design2@example.invalid",
        "SEED_BRAND_MANAGER_EMAIL": "brand@example.invalid",
        "SEED_REGULATORY_EMAIL": "regulatory@example.invalid",
        "SEED_QUALITY_EMAIL": "quality@example.invalid",
        "SEED_PRINT_VENDOR_EMAIL": "vendor@example.invalid",
    }
    for name, email in emails.items():
        monkeypatch.setattr(settings, name, email)


def _get_test_database_url() -> str:
    dev_url = make_url(settings.DATABASE_URL)
    return dev_url.set(database="packguard_test").render_as_string(hide_password=False)


def _ensure_test_database_exists(test_db_url: str) -> None:
    parsed = make_url(test_db_url)
    admin_url = parsed.set(database="postgres").render_as_string(hide_password=False)
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT", pool_pre_ping=True)
    try:
        with admin_engine.connect() as conn:
            exists = conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :name"),
                {"name": parsed.database},
            ).scalar()
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{parsed.database}"'))
    finally:
        admin_engine.dispose()


@pytest.fixture(scope="session")
def test_db_url() -> str:
    url = _get_test_database_url()
    _ensure_test_database_exists(url)

    alembic_cfg = Config(str(_BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(_BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(alembic_cfg, "head")
    return url


@pytest.fixture(scope="session")
def test_engine(test_db_url: str):
    engine = create_engine(test_db_url, pool_pre_ping=True)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture(scope="function")
def db_session(test_engine, seed_reviewers) -> Generator[Session, None, None]:
    # TRUNCATE does not fire row-level BEFORE DELETE triggers, keeping immutable tables clean per test.
    with test_engine.begin() as conn:
        conn.execute(
            text(
                """
                TRUNCATE TABLE
                    audit_logs,
                    approval_decisions,
                    check_findings,
                    check_runs,
                    artwork_versions,
                    artworks,
                    products,
                    users
                RESTART IDENTITY CASCADE
                """
            )
        )

    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()
