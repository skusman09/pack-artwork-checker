from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import DatabaseError, IntegrityError
from sqlalchemy.orm import Session

from app.artworks.models import Artwork, ArtworkVersion, CheckStatus, WorkflowStatus
from app.audit.models import AuditLog
from app.auth.models import User, UserRole
from app.core.database import get_db
from app.core.seed import seed_all
from app.main import app
from app.products.models import Product
from app.workflow.models import ApprovalDecision, ApprovalDecisionType


def _create_artwork_and_user(db: Session) -> tuple[User, Product, Artwork]:
    seed_all(db, default_password="TestOnlyPassword!123")
    user = db.execute(select(User).where(User.role == UserRole.DESIGN_LEAD)).scalars().first()
    product = db.execute(select(Product).where(Product.product_code == "P1")).scalar_one()
    artwork = Artwork(
        artwork_code="TEST_ART_01",
        product_id=product.id,
        title="Test Serum Artwork",
        created_by=user.id,
    )
    db.add(artwork)
    db.commit()
    db.refresh(artwork)
    return user, product, artwork


def test_seed_is_idempotent(db_session: Session) -> None:
    p1, u1 = seed_all(db_session, default_password="TestOnlyPassword!123")
    p2, u2 = seed_all(db_session, default_password="TestOnlyPassword!123")

    assert (p1, u1) == (8, 6)
    assert (p2, u2) == (8, 6)

    product_count = db_session.execute(select(func.count(Product.id))).scalar_one()
    user_count = db_session.execute(select(func.count(User.id))).scalar_one()
    assert product_count == 8
    assert user_count == 6

    products = db_session.execute(select(Product).order_by(Product.product_code)).scalars().all()
    assert [p.product_code for p in products] == [f"P{i}" for i in range(1, 9)]
    for product in products:
        assert isinstance(product.ingredients_in_order, list) and len(product.ingredients_in_order) > 0
        assert isinstance(product.approved_claims, list) and len(product.approved_claims) > 0

    roles = set(db_session.execute(select(User.role)).scalars().all())
    assert roles == {
        UserRole.DESIGN_LEAD,
        UserRole.BRAND_MANAGER,
        UserRole.REGULATORY,
        UserRole.QUALITY,
        UserRole.PRINT_VENDOR,
    }


def test_audit_logs_blocks_update_and_delete(db_session: Session) -> None:
    entry = AuditLog(
        event_type="TEST_EVENT",
        entity_type="artwork",
        entity_id="test-1",
        actor_id=None,
        actor_role=None,
        payload_json={"ok": True},
        prev_hash="0" * 64,
        entry_hash="a" * 64,
    )
    db_session.add(entry)
    db_session.commit()

    with pytest.raises(DatabaseError, match="append-only"):
        db_session.execute(
            text("UPDATE audit_logs SET event_type = 'TAMPERED' WHERE id = :id"),
            {"id": entry.id},
        )
        db_session.commit()
    db_session.rollback()

    with pytest.raises(DatabaseError, match="append-only"):
        db_session.execute(
            text("DELETE FROM audit_logs WHERE id = :id"),
            {"id": entry.id},
        )
        db_session.commit()
    db_session.rollback()


def test_approval_decisions_blocks_update_and_delete(db_session: Session) -> None:
    user, _, artwork = _create_artwork_and_user(db_session)
    version = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=1,
        file_url="local://test/v1.png",
        storage_key="test/v1.png",
        file_sha256="b" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.IN_REVIEW,
        current_step_index=1,
        current_step_started_at=datetime.now(timezone.utc),
        check_status=CheckStatus.PENDING,
    )
    db_session.add(version)
    db_session.commit()

    now = datetime.now(timezone.utc)
    decision = ApprovalDecision(
        version_id=version.id,
        step_order=1,
        role=UserRole.DESIGN_LEAD,
        reviewer_id=user.id,
        decision=ApprovalDecisionType.APPROVED,
        comment="Looks good",
        step_started_at=now,
        decided_at=now,
        duration_seconds=5,
    )
    db_session.add(decision)
    db_session.commit()

    with pytest.raises(DatabaseError, match="append-only"):
        db_session.execute(
            text("UPDATE approval_decisions SET comment = 'TAMPERED' WHERE id = :id"),
            {"id": decision.id},
        )
        db_session.commit()
    db_session.rollback()

    with pytest.raises(DatabaseError, match="append-only"):
        db_session.execute(
            text("DELETE FROM approval_decisions WHERE id = :id"),
            {"id": decision.id},
        )
        db_session.commit()
    db_session.rollback()


def test_single_ready_to_print_partial_unique_index(db_session: Session) -> None:
    user, _, artwork = _create_artwork_and_user(db_session)

    v1 = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=1,
        file_url="local://test/v1.png",
        storage_key="test/v1.png",
        file_sha256="c" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.READY_TO_PRINT,
        current_step_index=None,
        check_status=CheckStatus.PASS,
    )
    db_session.add(v1)
    db_session.commit()

    # Second READY_TO_PRINT version for the same artwork must fail.
    v2_dup = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=2,
        file_url="local://test/v2.png",
        storage_key="test/v2.png",
        file_sha256="d" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.READY_TO_PRINT,
        current_step_index=None,
        check_status=CheckStatus.PASS,
    )
    db_session.add(v2_dup)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # One READY_TO_PRINT + one SUPERSEDED (and one IN_REVIEW) must succeed.
    v2_sup = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=2,
        file_url="local://test/v2.png",
        storage_key="test/v2.png",
        file_sha256="d" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.SUPERSEDED,
        current_step_index=None,
        check_status=CheckStatus.PASS,
    )
    v3_rev = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=3,
        file_url="local://test/v3.png",
        storage_key="test/v3.png",
        file_sha256="e" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.IN_REVIEW,
        current_step_index=1,
        current_step_started_at=datetime.now(timezone.utc),
        check_status=CheckStatus.PENDING,
    )
    db_session.add_all([v2_sup, v3_rev])
    db_session.commit()


def test_rejection_requires_non_empty_comment(db_session: Session) -> None:
    user, _, artwork = _create_artwork_and_user(db_session)
    version = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=1,
        file_url="local://test/v1.png",
        storage_key="test/v1.png",
        file_sha256="f" * 64,
        uploaded_by=user.id,
        workflow_status=WorkflowStatus.IN_REVIEW,
        current_step_index=1,
        current_step_started_at=datetime.now(timezone.utc),
        check_status=CheckStatus.PENDING,
    )
    db_session.add(version)
    db_session.commit()

    now = datetime.now(timezone.utc)
    for bad_comment in (None, "", "   "):
        bad_decision = ApprovalDecision(
            version_id=version.id,
            step_order=1,
            role=UserRole.DESIGN_LEAD,
            reviewer_id=user.id,
            decision=ApprovalDecisionType.REJECTED,
            comment=bad_comment,
            step_started_at=now,
            decided_at=now,
            duration_seconds=3,
        )
        db_session.add(bad_decision)
        with pytest.raises(IntegrityError):
            db_session.commit()
        db_session.rollback()


def test_health_endpoint_db_connected(db_session: Session) -> None:
    def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        client = TestClient(app)
        response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "db": "connected"}
