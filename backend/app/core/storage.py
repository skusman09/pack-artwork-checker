from abc import ABC, abstractmethod
from pathlib import Path, PurePosixPath
from typing import Any

import httpx

from app.core.config import settings

_REPO_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_S3_REGION = "auto"


def get_local_uploads_dir() -> Path:
    """Return the local uploads directory path under the repo root (gitignored)."""
    return _REPO_ROOT / "uploads"


def _normalize_storage_key(storage_key: str) -> str:
    cleaned = storage_key.replace("\\", "/").strip("/")
    pure = PurePosixPath(cleaned)
    if not cleaned or pure.is_absolute() or ".." in pure.parts:
        raise ValueError(f"Invalid storage key: {storage_key!r}")
    return pure.as_posix()


class StorageAdapter(ABC):
    """Pluggable object storage interface for artwork binaries."""

    @abstractmethod
    def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> str:
        """Persist raw bytes at storage_key and return an accessible file_url."""

    @abstractmethod
    def read_bytes(self, storage_key: str) -> bytes:
        """Retrieve raw bytes previously persisted at storage_key."""


class LocalStorageAdapter(StorageAdapter):
    """Stores artwork uploads under <repo_root>/uploads/ and serves via /uploads mount."""

    def __init__(self, base_dir: Path | None = None) -> None:
        self.base_dir = (base_dir or get_local_uploads_dir()).resolve()

    def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> str:
        normalized_key = _normalize_storage_key(storage_key)
        target_path = (self.base_dir / Path(*PurePosixPath(normalized_key).parts)).resolve()
        if not target_path.is_relative_to(self.base_dir):
            raise ValueError(f"Storage key escapes base directory: {storage_key!r}")
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(data)
        return f"/uploads/{normalized_key}"

    def read_bytes(self, storage_key: str) -> bytes:
        normalized_key = _normalize_storage_key(storage_key)
        target_path = (self.base_dir / Path(*PurePosixPath(normalized_key).parts)).resolve()
        if not target_path.is_relative_to(self.base_dir):
            raise ValueError(f"Storage key escapes base directory: {storage_key!r}")
        return target_path.read_bytes()


class SupabaseStorageAdapter(StorageAdapter):
    """Uploads artwork objects via Supabase Storage REST API using service role key."""

    def __init__(
        self,
        *,
        supabase_url: str,
        service_role_key: str,
        bucket: str,
        timeout_seconds: float = 30.0,
    ) -> None:
        if not supabase_url or not service_role_key or not bucket:
            raise RuntimeError(
                "Supabase storage requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_BUCKET."
            )
        self.base_url = supabase_url.rstrip("/")
        self.service_role_key = service_role_key
        self.bucket = bucket.strip("/")
        self.timeout_seconds = timeout_seconds

    def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> str:
        normalized_key = _normalize_storage_key(storage_key)
        upload_url = f"{self.base_url}/storage/v1/object/{self.bucket}/{normalized_key}"
        headers = {
            "Authorization": f"Bearer {self.service_role_key}",
            "apikey": self.service_role_key,
            "Content-Type": content_type,
            "x-upsert": "true",
        }
        with httpx.Client(timeout=self.timeout_seconds) as client:
            response = client.post(upload_url, content=data, headers=headers)
            response.raise_for_status()
        return f"{self.base_url}/storage/v1/object/public/{self.bucket}/{normalized_key}"

    def read_bytes(self, storage_key: str) -> bytes:
        normalized_key = _normalize_storage_key(storage_key)
        download_url = f"{self.base_url}/storage/v1/object/{self.bucket}/{normalized_key}"
        headers = {
            "Authorization": f"Bearer {self.service_role_key}",
            "apikey": self.service_role_key,
        }
        with httpx.Client(timeout=self.timeout_seconds) as client:
            response = client.get(download_url, headers=headers)
            response.raise_for_status()
            return response.content


class S3StorageAdapter(StorageAdapter):
    """Production-ready S3 / Cloudflare R2 adapter (uses boto3 with S3v4 signing)."""

    def __init__(
        self,
        *,
        endpoint_url: str,
        bucket: str,
        access_key_id: str,
        secret_access_key: str,
        region_name: str = _DEFAULT_S3_REGION,
        public_base_url: str = "",
    ) -> None:
        cleaned_bucket = bucket.strip().strip("/")
        cleaned_access_key = access_key_id.strip()
        cleaned_secret_key = secret_access_key.strip()
        if not cleaned_bucket or not cleaned_access_key or not cleaned_secret_key:
            raise RuntimeError(
                "S3/R2 storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY."
            )
        self.endpoint_url = endpoint_url.strip().rstrip("/") or None
        self.bucket = cleaned_bucket
        self.access_key_id = cleaned_access_key
        self.secret_access_key = cleaned_secret_key
        self.region_name = (region_name or "").strip() or _DEFAULT_S3_REGION
        self.public_base_url = public_base_url.strip().rstrip("/") or None

    def _build_client(self) -> Any:
        try:
            import boto3  # type: ignore[import-not-found]
            from botocore.config import Config  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "STORAGE_BACKEND=s3/r2 requires boto3 to be installed, or switch to 'supabase'/'local'."
            ) from exc

        return boto3.client(
            "s3",
            endpoint_url=self.endpoint_url,
            aws_access_key_id=self.access_key_id,
            aws_secret_access_key=self.secret_access_key,
            region_name=self.region_name,
            config=Config(
                signature_version="s3v4",
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def _build_public_url(self, normalized_key: str) -> str:
        if self.public_base_url:
            return f"{self.public_base_url}/{normalized_key}"
        if self.endpoint_url:
            return f"{self.endpoint_url}/{self.bucket}/{normalized_key}"
        return f"https://{self.bucket}.s3.amazonaws.com/{normalized_key}"

    def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> str:
        normalized_key = _normalize_storage_key(storage_key)
        client = self._build_client()
        client.put_object(
            Bucket=self.bucket,
            Key=normalized_key,
            Body=data,
            ContentType=content_type,
        )
        return self._build_public_url(normalized_key)

    def read_bytes(self, storage_key: str) -> bytes:
        normalized_key = _normalize_storage_key(storage_key)
        client = self._build_client()
        obj = client.get_object(Bucket=self.bucket, Key=normalized_key)
        return obj["Body"].read()


def get_storage_adapter() -> StorageAdapter:
    """Instantiate the configured storage adapter based on STORAGE_BACKEND."""
    backend = settings.STORAGE_BACKEND.strip().lower()
    if backend == "local":
        return LocalStorageAdapter()
    if backend == "supabase":
        return SupabaseStorageAdapter(
            supabase_url=settings.SUPABASE_URL,
            service_role_key=settings.SUPABASE_SERVICE_ROLE_KEY,
            bucket=settings.SUPABASE_BUCKET,
        )
    if backend in {"s3", "r2"}:
        return S3StorageAdapter(
            endpoint_url=settings.S3_ENDPOINT_URL,
            bucket=settings.S3_BUCKET,
            access_key_id=settings.S3_ACCESS_KEY_ID,
            secret_access_key=settings.S3_SECRET_ACCESS_KEY,
            region_name=settings.S3_REGION,
            public_base_url=settings.S3_PUBLIC_BASE_URL.strip() or settings.R2_PUBLIC_URL.strip(),
        )
    raise ValueError(
        f"Unsupported STORAGE_BACKEND '{settings.STORAGE_BACKEND}'. "
        "Expected one of: local, supabase, s3, r2."
    )
