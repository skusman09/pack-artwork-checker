from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[3]
_ENV_FILE = _REPO_ROOT / ".env"


def normalize_database_url(raw_url: str) -> str:
    """Normalize legacy/bare Postgres URLs to SQLAlchemy's psycopg v3 driver scheme."""
    cleaned = raw_url.strip()
    lower = cleaned.lower()
    if lower.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if lower.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


class Settings(BaseSettings):
    """Application configuration loaded exclusively from environment variables / .env."""

    # Database
    DATABASE_URL: str = "postgresql+psycopg://localhost:5432/packguard"

    # JWT Authentication
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 480

    # Idempotent demo seeding (never hardcoded)
    SEED_DEFAULT_PASSWORD: str = ""
    SEED_DESIGN_LEAD_1_EMAIL: str = ""
    SEED_DESIGN_LEAD_2_EMAIL: str = ""
    SEED_BRAND_MANAGER_EMAIL: str = ""
    SEED_REGULATORY_EMAIL: str = ""
    SEED_QUALITY_EMAIL: str = ""
    SEED_PRINT_VENDOR_EMAIL: str = ""

    # Vision LLM providers (primary + fallback)
    VISION_PRIMARY_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"

    # Object storage adapter
    STORAGE_BACKEND: str = "local"
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_BUCKET: str = "packguard-artworks"
    S3_ENDPOINT_URL: str = ""
    S3_BUCKET: str = "packguard-artworks"
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_REGION: str = "auto"
    S3_PUBLIC_BASE_URL: str = ""
    R2_PUBLIC_URL: str = ""

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _normalize_database_url(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_database_url(value)
        return value

    def validate_jwt_secret(self) -> None:
        """Fail fast at API startup if JWT_SECRET_KEY is missing or a template placeholder."""
        cleaned = (self.JWT_SECRET_KEY or "").strip()
        if not cleaned or cleaned.lower().startswith("replace_with_"):
            raise ValueError(
                "JWT_SECRET_KEY must be set to a non-empty, non-placeholder secret "
                "before starting PackGuard API."
            )

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            normalized
            for origin in self.CORS_ORIGINS.split(",")
            if (normalized := origin.strip().rstrip("/"))
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
