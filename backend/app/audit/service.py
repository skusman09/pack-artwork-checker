import hashlib
import json
from collections.abc import Iterable
from datetime import datetime, timezone
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.audit.models import AuditLog
from app.audit.schemas import AuditVerifyResponse

GENESIS_HASH = "0" * 64
AUDIT_ADVISORY_LOCK_ID = 9001


def format_audit_timestamp(dt: datetime) -> str:
    """Format a timestamp in UTC with fixed microsecond precision for deterministic hashing."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def canonicalize_payload(payload: dict[str, Any] | None) -> str:
    """Serialize payload canonically with sorted keys and compact separators."""
    return json.dumps(payload or {}, sort_keys=True, separators=(",", ":"), default=str)


def compute_entry_hash(
    *,
    prev_hash: str,
    event_type: str,
    entity_type: str,
    entity_id: str,
    actor_id: UUID | str | None,
    actor_role: str | None,
    payload: dict[str, Any] | None,
    created_at: datetime,
) -> tuple[str, str, str]:
    """Return (entry_hash, canonical_payload_json, created_at_iso)."""
    canonical_payload = canonicalize_payload(payload)
    created_at_iso = format_audit_timestamp(created_at)
    preimage = (
        f"{prev_hash}|{event_type}|{entity_type}|{entity_id}|"
        f"{actor_id or ''}|{actor_role or ''}|{canonical_payload}|{created_at_iso}"
    )
    entry_hash = hashlib.sha256(preimage.encode("utf-8")).hexdigest()
    return entry_hash, canonical_payload, created_at_iso


def append_audit_event(
    db: Session,
    *,
    event_type: str,
    entity_type: str,
    entity_id: str | UUID,
    actor_id: UUID | None = None,
    actor_role: str | Enum | None = None,
    payload: dict[str, Any] | None = None,
) -> AuditLog:
    """Append a SHA-256 hash-chained audit entry inside the caller's transaction.

    Acquires a transaction-scoped PostgreSQL advisory lock so concurrent requests
    never fork prev_hash. Uses flush() rather than commit() so the audit row commits
    or rolls back atomically with the mutating domain operation.
    """
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": AUDIT_ADVISORY_LOCK_ID})

    prev_hash = (
        db.execute(select(AuditLog.entry_hash).order_by(AuditLog.id.desc()).limit(1)).scalar_one_or_none()
        or GENESIS_HASH
    )

    entity_id_str = str(entity_id)
    actor_role_str = actor_role.value if isinstance(actor_role, Enum) else actor_role
    now = datetime.now(timezone.utc)

    entry_hash, canonical_payload, _ = compute_entry_hash(
        prev_hash=prev_hash,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id_str,
        actor_id=actor_id,
        actor_role=actor_role_str,
        payload=payload,
        created_at=now,
    )

    # Round-trip through json.loads so non-JSON-native types (UUID, Decimal, datetime)
    # are stored in JSONB identically to how canonicalize_payload hashed them.
    normalized_payload: dict[str, Any] = json.loads(canonical_payload)

    entry = AuditLog(
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id_str,
        actor_id=actor_id,
        actor_role=actor_role_str,
        payload_json=normalized_payload,
        prev_hash=prev_hash,
        entry_hash=entry_hash,
        created_at=now,
    )
    db.add(entry)
    db.flush()
    return entry


def verify_audit_entries(entries: Iterable[AuditLog]) -> AuditVerifyResponse:
    """Verify hash-chain linkage and SHA-256 digests across an ordered sequence of audit rows."""
    expected_prev_hash = GENESIS_HASH
    checked_count = 0
    head_hash: str | None = None

    for row in entries:
        if row.prev_hash != expected_prev_hash:
            return AuditVerifyResponse(
                valid=False,
                checked_count=checked_count,
                head_hash=head_hash,
                broken_at_id=row.id,
                reason=(
                    f"Chain linkage broken at id={row.id}: "
                    f"expected prev_hash={expected_prev_hash}, found={row.prev_hash}"
                ),
            )

        recomputed_hash, _, _ = compute_entry_hash(
            prev_hash=row.prev_hash,
            event_type=row.event_type,
            entity_type=row.entity_type,
            entity_id=row.entity_id,
            actor_id=row.actor_id,
            actor_role=row.actor_role,
            payload=row.payload_json,
            created_at=row.created_at,
        )
        if row.entry_hash != recomputed_hash:
            return AuditVerifyResponse(
                valid=False,
                checked_count=checked_count,
                head_hash=head_hash,
                broken_at_id=row.id,
                reason=(
                    f"Hash mismatch at id={row.id}: "
                    f"expected entry_hash={recomputed_hash}, found={row.entry_hash}"
                ),
            )

        expected_prev_hash = row.entry_hash
        head_hash = row.entry_hash
        checked_count += 1

    return AuditVerifyResponse(
        valid=True,
        checked_count=checked_count,
        head_hash=head_hash,
        broken_at_id=None,
        reason=None,
    )


def verify_audit_chain(db: Session) -> AuditVerifyResponse:
    """Stream all audit_logs ordered by id ASC and verify hash-chain integrity."""
    stmt = select(AuditLog).order_by(AuditLog.id.asc())
    rows = db.execute(stmt).scalars()
    return verify_audit_entries(rows)
