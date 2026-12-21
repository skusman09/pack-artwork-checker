import csv
import hashlib
import io
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

import app.core.storage as storage_mod
import app.core.seed as seed_mod
from app.artworks.models import ArtworkVersion, CheckStatus, WorkflowStatus
from app.audit.models import AuditLog
from app.audit.service import verify_audit_entries
from app.auth.models import User
from app.checker.models import CheckFinding, CheckRun, CheckRunStatus, FindingSeverity, PanelLocation
from app.core.config import settings
from app.core.database import get_db
from app.core.seed import get_seed_users, seed_all
from app.main import app
from app.workflow.models import ApprovalDecision, ApprovalDecisionType

_REPO_ROOT = Path(__file__).resolve().parents[3]
_A02_V1_PATH = _REPO_ROOT / "data" / "artworks" / "A02_Rosemary_Hair_Growth_Oil.png"
_A02_V2_PATH = _REPO_ROOT / "data" / "artworks" / "A02_v2_Rosemary_Hair_Growth_Oil.png"
_TEST_PASSWORD = "TestOnlyPassword!123"


@pytest.mark.parametrize("missing_setting", ["SEED_DEFAULT_PASSWORD", "SEED_DESIGN_LEAD_1_EMAIL"])
def test_startup_preserves_existing_reviewers_when_seed_config_is_incomplete(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys, missing_setting: str,
) -> None:
    seed_all(db_session, default_password=_TEST_PASSWORD)
    before = set(db_session.execute(select(User.id, User.email, User.password_hash, User.role)).all())
    monkeypatch.setattr(settings, "SEED_DEFAULT_PASSWORD", _TEST_PASSWORD)
    monkeypatch.setattr(settings, missing_setting, "")
    monkeypatch.setattr(seed_mod, "SessionLocal", lambda: db_session)
    seed_mod.main()
    after = set(db_session.execute(select(User.id, User.email, User.password_hash, User.role)).all())
    assert before == after
    assert "existing accounts are unchanged" in capsys.readouterr().out


def test_seed_rejects_duplicate_reviewer_addresses(seed_reviewers, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "SEED_DESIGN_LEAD_2_EMAIL", settings.SEED_DESIGN_LEAD_1_EMAIL)
    with pytest.raises(ValueError, match="distinct"):
        get_seed_users()


@pytest.fixture()
def api_client(
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    seed_all(db_session, default_password=_TEST_PASSWORD)
    monkeypatch.setattr(storage_mod, "get_local_uploads_dir", lambda: tmp_path / "uploads")
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    if not settings.JWT_SECRET_KEY:
        monkeypatch.setattr(settings, "JWT_SECRET_KEY", "test-only-jwt-secret-key-for-pytest-32b")

    def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _login_headers(client: TestClient, email: str, password: str = _TEST_PASSWORD) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _upload_sample(
    client: TestClient,
    headers: dict[str, str],
    image_path: Path,
    *,
    product_code: str = "P2",
    artwork_code: str = "A02",
    title: str | None = "Rosemary Hair Growth Oil",
):
    data: dict[str, str] = {
        "product_code": product_code,
        "artwork_code": artwork_code,
        "run_check": "false",
    }
    if title is not None:
        data["title"] = title
    with image_path.open("rb") as fh:
        return client.post(
            "/api/artworks/upload",
            headers=headers,
            data=data,
            files={"file": (image_path.name, fh, "image/png")},
        )


def test_login_and_auth_guards(api_client: TestClient) -> None:
    # Missing bearer token must return 401.
    assert api_client.get("/api/auth/me").status_code == 401
    assert api_client.get("/api/products").status_code == 401
    assert api_client.get("/api/artworks").status_code == 401
    assert api_client.get("/api/audit").status_code == 401
    assert api_client.get("/api/audit/verify").status_code == 401

    # Wrong password must return 401.
    bad_login = api_client.post(
        "/api/auth/login",
        json={"email": "design1@example.invalid", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # All 6 seeded users can authenticate and fetch /me.
    last_headers: dict[str, str] = {}
    for email, full_name, role in get_seed_users():
        login_resp = api_client.post(
            "/api/auth/login",
            json={"email": email.upper(), "password": _TEST_PASSWORD},
        )
        assert login_resp.status_code == 200, login_resp.text
        body = login_resp.json()
        assert body["token_type"] == "bearer"
        assert body["user"]["email"] == email
        assert body["user"]["full_name"] == full_name
        assert body["user"]["role"] == role.value

        headers = {"Authorization": f"Bearer {body['access_token']}"}
        me_resp = api_client.get("/api/auth/me", headers=headers)
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == email
        last_headers = headers

    # Products catalog returns all 8 master SKUs ordered P1..P8.
    products_resp = api_client.get("/api/products", headers=last_headers)
    assert products_resp.status_code == 200
    products = products_resp.json()
    assert len(products) == 8
    assert [p["product_code"] for p in products] == [f"P{i}" for i in range(1, 9)]

    p2_resp = api_client.get("/api/products/p2", headers=last_headers)
    assert p2_resp.status_code == 200
    assert p2_resp.json()["product_code"] == "P2"
    assert api_client.get("/api/products/P99", headers=last_headers).status_code == 404


def test_upload_v1_blocks_self_approval_and_wrong_role(api_client: TestClient) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")
    design2 = _login_headers(api_client, "design2@example.invalid")
    brand = _login_headers(api_client, "brand@example.invalid")

    upload_resp = _upload_sample(api_client, design1, _A02_V1_PATH)
    assert upload_resp.status_code == 201, upload_resp.text
    uploaded = upload_resp.json()
    version_id = uploaded["version_id"]

    expected_sha = hashlib.sha256(_A02_V1_PATH.read_bytes()).hexdigest()
    assert uploaded["artwork_code"] == "A02"
    assert uploaded["version_number"] == 1
    assert uploaded["file_sha256"] == expected_sha
    assert uploaded["workflow_status"] == WorkflowStatus.IN_REVIEW.value
    assert uploaded["current_step_index"] == 1
    assert uploaded["waiting_on_role"] == "DESIGN_LEAD"
    assert uploaded["check_status"] == CheckStatus.PENDING.value
    assert uploaded["file_url"].startswith("/uploads/artworks/A02/v1_")

    # Uploader (design1) cannot approve their own version -> 403.
    self_approve = api_client.post(
        f"/api/versions/{version_id}/approve",
        headers=design1,
        json={"comment": "Approving my own work"},
    )
    assert self_approve.status_code == 403
    assert self_approve.json()["detail"] == "You cannot approve a version you uploaded."

    # Brand manager cannot approve Step 1 out of order -> 403.
    out_of_order = api_client.post(
        f"/api/versions/{version_id}/approve",
        headers=brand,
        json={"comment": "Jumping queue"},
    )
    assert out_of_order.status_code == 403
    assert out_of_order.json()["detail"] == "Waiting on Design Lead (Step 1)."

    # my_turn queue excludes uploader design1 and includes peer design2.
    d1_turn = api_client.get("/api/artworks?my_turn=true", headers=design1).json()
    d2_turn = api_client.get("/api/artworks?my_turn=true", headers=design2).json()
    brand_turn = api_client.get("/api/artworks?my_turn=true", headers=brand).json()
    filtered = api_client.get(
        "/api/artworks?status=IN_REVIEW&waiting_on_role=DESIGN_LEAD", headers=design2
    ).json()
    assert d1_turn == []
    assert [item["artwork_code"] for item in d2_turn] == ["A02"]
    assert d2_turn[0]["can_current_user_act"] is True
    assert brand_turn == []
    assert [item["artwork_code"] for item in filtered] == ["A02"]

    # Detail view reports clear self-approval block_reason for design1.
    detail_d1 = api_client.get("/api/artworks/A02", headers=design1).json()
    v1_detail = detail_d1["versions"][0]
    assert v1_detail["can_current_user_approve"] is False
    assert "uploaded this version" in v1_detail["block_reason"].lower()


def test_reject_requires_comment_and_v2_resets_to_step_1(
    api_client: TestClient,
    db_session: Session,
) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")
    design2 = _login_headers(api_client, "design2@example.invalid")
    brand = _login_headers(api_client, "brand@example.invalid")

    v1_id = _upload_sample(api_client, design1, _A02_V1_PATH).json()["version_id"]

    # Design lead 2 approves Step 1 -> advances to Step 2 (BRAND_MANAGER).
    step1 = api_client.post(f"/api/versions/{v1_id}/approve", headers=design2, json={})
    assert step1.status_code == 200, step1.text
    assert step1.json()["current_step_index"] == 2
    assert step1.json()["waiting_on_role"] == "BRAND_MANAGER"

    # Rejecting with whitespace-only comment fails with 422.
    blank_reject = api_client.post(
        f"/api/versions/{v1_id}/reject",
        headers=brand,
        json={"comment": "   "},
    )
    assert blank_reject.status_code == 422

    # Valid rejection transitions to CHANGES_REQUESTED and records duration_seconds.
    reject_comment = "MRP Rs 499 does not match master Rs 449"
    rej = api_client.post(
        f"/api/versions/{v1_id}/reject",
        headers=brand,
        json={"comment": reject_comment},
    )
    assert rej.status_code == 200, rej.text
    rej_body = rej.json()
    assert rej_body["workflow_status"] == WorkflowStatus.CHANGES_REQUESTED.value
    assert rej_body["current_step_index"] is None
    assert rej_body["waiting_on_role"] is None
    assert rej_body["decision"]["decision"] == ApprovalDecisionType.REJECTED.value
    assert rej_body["decision"]["comment"] == reject_comment
    assert rej_body["decision"]["duration_seconds"] >= 0

    # Further approve/reject actions on CHANGES_REQUESTED return 409.
    assert (
        api_client.post(f"/api/versions/{v1_id}/approve", headers=brand, json={}).status_code == 409
    )
    assert (
        api_client.post(
            f"/api/versions/{v1_id}/reject", headers=brand, json={"comment": "Second reject"}
        ).status_code
        == 409
    )

    # Persisted rejection decision exists with non-negative duration.
    decisions = db_session.execute(
        select(ApprovalDecision)
        .where(ApprovalDecision.version_id == UUID(v1_id))
        .order_by(ApprovalDecision.step_order.asc())
    ).scalars().all()
    assert len(decisions) == 2
    assert decisions[1].comment == reject_comment
    assert decisions[1].duration_seconds >= 0

    # Uploading v2 resets cleanly to Step 1 (DESIGN_LEAD, IN_REVIEW).
    v2_resp = _upload_sample(api_client, design1, _A02_V2_PATH)
    assert v2_resp.status_code == 201, v2_resp.text
    v2 = v2_resp.json()
    assert v2["version_number"] == 2
    assert v2["workflow_status"] == WorkflowStatus.IN_REVIEW.value
    assert v2["current_step_index"] == 1
    assert v2["waiting_on_role"] == "DESIGN_LEAD"
    assert v2["check_status"] == CheckStatus.PENDING.value


def test_full_5_step_approval_and_single_ready_to_print_superseding(
    api_client: TestClient,
    db_session: Session,
) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")
    approvers = [
        _login_headers(api_client, "design2@example.invalid"),
        _login_headers(api_client, "brand@example.invalid"),
        _login_headers(api_client, "regulatory@example.invalid"),
        _login_headers(api_client, "quality@example.invalid"),
        _login_headers(api_client, "vendor@example.invalid"),
    ]

    v1_id = _upload_sample(api_client, design1, _A02_V1_PATH).json()["version_id"]
    # Reject v1 to mirror realistic revision cycle before v2/v3.
    assert api_client.post(f"/api/versions/{v1_id}/approve", headers=approvers[0]).status_code == 200
    assert (
        api_client.post(
            f"/api/versions/{v1_id}/reject",
            headers=approvers[1],
            json={"comment": "Needs corrected MRP"},
        ).status_code
        == 200
    )

    # Approve v2 through all 5 roles sequentially.
    v2_id = _upload_sample(api_client, design1, _A02_V2_PATH).json()["version_id"]
    for idx, headers in enumerate(approvers, start=1):
        resp = api_client.post(
            f"/api/versions/{v2_id}/approve",
            headers=headers,
            json={"comment": f"Step {idx} approved"},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        if idx < 5:
            assert body["workflow_status"] == WorkflowStatus.IN_REVIEW.value
            assert body["current_step_index"] == idx + 1
        else:
            assert body["workflow_status"] == WorkflowStatus.READY_TO_PRINT.value
            assert body["current_step_index"] is None
            assert body["superseded_version_ids"] == []

    v2_decisions = db_session.execute(
        select(ApprovalDecision)
        .where(ApprovalDecision.version_id == UUID(v2_id))
        .order_by(ApprovalDecision.step_order.asc())
    ).scalars().all()
    assert [d.step_order for d in v2_decisions] == [1, 2, 3, 4, 5]
    assert all(d.duration_seconds >= 0 for d in v2_decisions)

    # Upload v3 and approve through all 5 steps -> v2 must atomically become SUPERSEDED.
    v3_id = _upload_sample(api_client, design1, _A02_V2_PATH).json()["version_id"]
    for idx, headers in enumerate(approvers, start=1):
        resp = api_client.post(f"/api/versions/{v3_id}/approve", headers=headers, json={})
        assert resp.status_code == 200, resp.text
        if idx == 5:
            assert resp.json()["workflow_status"] == WorkflowStatus.READY_TO_PRINT.value
            assert resp.json()["superseded_version_ids"] == [v2_id]

    ready_count = db_session.execute(
        select(func.count(ArtworkVersion.id)).where(
            ArtworkVersion.workflow_status == WorkflowStatus.READY_TO_PRINT
        )
    ).scalar_one()
    assert ready_count == 1

    v2_row = db_session.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == UUID(v2_id))
    ).scalar_one()
    v3_row = db_session.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == UUID(v3_id))
    ).scalar_one()
    assert v2_row.workflow_status == WorkflowStatus.SUPERSEDED
    assert v3_row.workflow_status == WorkflowStatus.READY_TO_PRINT

    detail = api_client.get("/api/artworks/A02", headers=design1).json()
    assert detail["ready_to_print_version_number"] == 3
    assert [v["version_number"] for v in detail["versions"]] == [3, 2, 1]


def test_audit_chain_verification_and_csv_export(
    api_client: TestClient,
    db_session: Session,
) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")
    design2 = _login_headers(api_client, "design2@example.invalid")
    regulatory = _login_headers(api_client, "regulatory@example.invalid")
    quality = _login_headers(api_client, "quality@example.invalid")

    upload_body = _upload_sample(api_client, design1, _A02_V2_PATH).json()
    v1_id = upload_body["version_id"]
    assert api_client.post(f"/api/versions/{v1_id}/approve", headers=design2).status_code == 200

    # Verify live SHA-256 hash chain over real PostgreSQL entries (Regulatory & Quality allowed).
    verify_resp = api_client.get("/api/audit/verify", headers=regulatory)
    assert verify_resp.status_code == 200, verify_resp.text
    verify_body = verify_resp.json()
    assert verify_body["valid"] is True
    assert verify_body["checked_count"] > 0
    assert len(verify_body["head_hash"]) == 64
    assert verify_body["broken_at_id"] is None
    assert verify_body["reason"] is None
    assert api_client.get("/api/audit/verify", headers=quality).status_code == 200

    # Non-audit roles cannot read or verify the system audit ledger.
    assert api_client.get("/api/audit/verify", headers=design1).status_code == 403
    assert api_client.get("/api/audit", headers=design1).status_code == 403

    # No mutating routes are exposed on /api/audit.
    assert api_client.put("/api/audit", headers=regulatory, json={}).status_code == 405
    assert api_client.patch("/api/audit", headers=regulatory, json={}).status_code == 405
    assert api_client.delete("/api/audit", headers=regulatory).status_code == 405

    # Filtering and chronological ordering work on GET /api/audit.
    audit_asc = api_client.get(
        f"/api/audit?entity_type=artwork_version&entity_id={v1_id}&order=asc",
        headers=regulatory,
    )
    assert audit_asc.status_code == 200
    events = [row["event_type"] for row in audit_asc.json()]
    assert events == ["VERSION_UPLOADED", "STEP_APPROVED"]

    # Pending version (run_check=false) must FAIL CLOSED as CHECK_PENDING, never NONE.
    pending_csv = api_client.get(f"/api/versions/{v1_id}/report.csv", headers=design1)
    assert pending_csv.status_code == 200
    assert "text/csv" in pending_csv.headers["content-type"]
    pending_rows = list(csv.reader(io.StringIO(pending_csv.text)))
    assert pending_rows == [
        ["artwork", "error_type", "detail"],
        ["A02", "CHECK_PENDING", "Automated compliance check has not completed yet."],
    ]

    version_row = db_session.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == UUID(v1_id))
    ).scalar_one()

    # Failed check run must FAIL CLOSED as CHECK_FAILED with error message.
    failed_run = CheckRun(
        version_id=UUID(v1_id),
        status=CheckRunStatus.FAILED,
        provider_used="none",
        error_message="Gemini timeout",
    )
    db_session.add(failed_run)
    version_row.check_status = CheckStatus.FAILED
    db_session.commit()

    failed_csv = api_client.get(f"/api/versions/{v1_id}/report.csv", headers=design1)
    assert failed_csv.status_code == 200
    assert list(csv.reader(io.StringIO(failed_csv.text))) == [
        ["artwork", "error_type", "detail"],
        ["A02", "CHECK_FAILED", "Automated check failed: Gemini timeout"],
    ]

    # Completed check run with 0 findings + PASS emits NONE.
    pass_run = CheckRun(
        version_id=UUID(v1_id),
        status=CheckRunStatus.COMPLETED,
        provider_used="none",
    )
    db_session.add(pass_run)
    version_row.check_status = CheckStatus.PASS
    db_session.commit()

    csv_resp = api_client.get(f"/api/versions/{v1_id}/report.csv", headers=design1)
    assert csv_resp.status_code == 200
    rows = list(csv.reader(io.StringIO(csv_resp.text)))
    assert rows == [
        ["artwork", "error_type", "detail"],
        ["A02", "NONE", "No compliance issues found."],
    ]

    # Version with a completed check run + finding emits finding rows in both CSV endpoints.
    run = CheckRun(
        version_id=UUID(v1_id),
        status=CheckRunStatus.COMPLETED,
        provider_used="none",
    )
    db_session.add(run)
    db_session.flush()
    db_session.add(
        CheckFinding(
            check_run_id=run.id,
            rule_id="1.3",
            error_type="MRP_MISMATCH",
            severity=FindingSeverity.ERROR,
            panel=PanelLocation.BACK,
            location_hint="Bottom back panel",
            detail="Expected MRP Rs 449, found Rs 499.",
        )
    )
    version_row.check_status = CheckStatus.ISSUES_FOUND
    db_session.commit()

    all_csv_resp = api_client.get("/api/artworks/export-csv", headers=design1)
    assert all_csv_resp.status_code == 200
    all_rows = list(csv.reader(io.StringIO(all_csv_resp.text)))
    assert all_rows == [
        ["artwork", "error_type", "detail"],
        ["A02", "MRP_MISMATCH", "Expected MRP Rs 449, found Rs 499."],
    ]

    # Unit tamper detection without violating DB immutability triggers.
    db_rows = db_session.execute(select(AuditLog).order_by(AuditLog.id.asc())).scalars().all()
    assert len(db_rows) >= 3

    def _clone(row: AuditLog) -> SimpleNamespace:
        return SimpleNamespace(
            id=row.id,
            event_type=row.event_type,
            entity_type=row.entity_type,
            entity_id=row.entity_id,
            actor_id=row.actor_id,
            actor_role=row.actor_role,
            payload_json=dict(row.payload_json),
            prev_hash=row.prev_hash,
            entry_hash=row.entry_hash,
            created_at=row.created_at,
        )

    clean_clones = [_clone(r) for r in db_rows]
    assert verify_audit_entries(clean_clones).valid is True

    # Mutate payload_json of entry index 1 -> entry_hash mismatch detected.
    tampered_payload = [_clone(r) for r in db_rows]
    tampered_payload[1].payload_json = {"tampered": True}
    result_payload = verify_audit_entries(tampered_payload)
    assert result_payload.valid is False
    assert result_payload.broken_at_id == tampered_payload[1].id

    # Mutate prev_hash of entry index 2 -> linkage break detected.
    tampered_link = [_clone(r) for r in db_rows]
    tampered_link[2].prev_hash = "f" * 64
    result_link = verify_audit_entries(tampered_link)
    assert result_link.valid is False
    assert result_link.broken_at_id == tampered_link[2].id


def test_upload_validation_and_product_mismatch(api_client: TestClient) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")

    # Unsupported MIME type -> 422.
    bad_mime = api_client.post(
        "/api/artworks/upload",
        headers=design1,
        data={"product_code": "P2", "artwork_code": "BAD1"},
        files={"file": ("doc.pdf", b"%PDF-1.4 fake", "application/pdf")},
    )
    assert bad_mime.status_code == 422

    # Empty file -> 422.
    empty_file = api_client.post(
        "/api/artworks/upload",
        headers=design1,
        data={"product_code": "P2", "artwork_code": "BAD2"},
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert empty_file.status_code == 422

    # Spoofed MIME type (non-image bytes) -> 422.
    spoofed = api_client.post(
        "/api/artworks/upload",
        headers=design1,
        data={"product_code": "P2", "artwork_code": "BAD3"},
        files={"file": ("fake.png", b"not actually a png", "image/png")},
    )
    assert spoofed.status_code == 422

    # Unknown product_code -> 404.
    unknown_product = _upload_sample(
        api_client, design1, _A02_V1_PATH, product_code="P99", artwork_code="BAD4"
    )
    assert unknown_product.status_code == 404

    # Product mismatch on existing artwork_code -> 400.
    assert _upload_sample(api_client, design1, _A02_V1_PATH, product_code="P2", artwork_code="A02").status_code == 201
    mismatch = _upload_sample(api_client, design1, _A02_V2_PATH, product_code="P1", artwork_code="A02")
    assert mismatch.status_code == 400


def test_export_all_artworks_csv_uses_constant_queries(
    api_client: TestClient,
    db_session: Session,
) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")

    # Upload 4 distinct artworks with completed check runs (2 with findings, 2 clean).
    for idx in range(1, 5):
        resp = _upload_sample(
            api_client,
            design1,
            _A02_V1_PATH,
            product_code="P2",
            artwork_code=f"BULK{idx}",
        )
        assert resp.status_code == 201
        version_id = UUID(resp.json()["version_id"])
        run = CheckRun(
            version_id=version_id,
            status=CheckRunStatus.COMPLETED,
            provider_used="none",
        )
        db_session.add(run)
        db_session.flush()
        version_row = db_session.execute(
            select(ArtworkVersion).where(ArtworkVersion.id == version_id)
        ).scalar_one()
        if idx <= 2:
            version_row.check_status = CheckStatus.ISSUES_FOUND
            db_session.add(
                CheckFinding(
                    check_run_id=run.id,
                    rule_id="1.3",
                    error_type="MRP_MISMATCH",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BACK,
                    location_hint="Back panel",
                    detail=f"Sample finding {idx}",
                )
            )
        else:
            version_row.check_status = CheckStatus.PASS
    db_session.commit()

    sql_statements: list[str] = []

    def _count_sql(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            sql_statements.append(statement)

    engine = db_session.get_bind()
    event.listen(engine, "before_cursor_execute", _count_sql)
    try:
        csv_resp = api_client.get("/api/artworks/export-csv", headers=design1)
    finally:
        event.remove(engine, "before_cursor_execute", _count_sql)

    assert csv_resp.status_code == 200
    rows = list(csv.reader(io.StringIO(csv_resp.text)))
    assert rows == [
        ["artwork", "error_type", "detail"],
        ["BULK1", "MRP_MISMATCH", "Sample finding 1"],
        ["BULK2", "MRP_MISMATCH", "Sample finding 2"],
        ["BULK3", "NONE", "No compliance issues found."],
        ["BULK4", "NONE", "No compliance issues found."],
    ]
    # 1 auth user SELECT + 4 constant batch SELECTs (artworks, versions, latest runs, findings).
    assert len(sql_statements) <= 5, f"Unexpected N+1 queries ({len(sql_statements)}): {sql_statements}"


def test_export_all_artworks_csv_fail_closed_statuses(
    api_client: TestClient,
    db_session: Session,
) -> None:
    design1 = _login_headers(api_client, "design1@example.invalid")

    uploaded_ids: dict[str, UUID] = {}
    for code in ("MIX1_PASS", "MIX2_ISSUE", "MIX3_PENDING", "MIX4_FAILED"):
        resp = _upload_sample(
            api_client,
            design1,
            _A02_V1_PATH,
            product_code="P2",
            artwork_code=code,
        )
        assert resp.status_code == 201
        uploaded_ids[code] = UUID(resp.json()["version_id"])

    # MIX1_PASS -> COMPLETED + 0 findings + PASS
    v_pass = db_session.get(ArtworkVersion, uploaded_ids["MIX1_PASS"])
    v_pass.check_status = CheckStatus.PASS
    db_session.add(CheckRun(version_id=v_pass.id, status=CheckRunStatus.COMPLETED, provider_used="none"))

    # MIX2_ISSUE -> COMPLETED + 1 finding + ISSUES_FOUND
    v_issue = db_session.get(ArtworkVersion, uploaded_ids["MIX2_ISSUE"])
    v_issue.check_status = CheckStatus.ISSUES_FOUND
    issue_run = CheckRun(version_id=v_issue.id, status=CheckRunStatus.COMPLETED, provider_used="none")
    db_session.add(issue_run)
    db_session.flush()
    db_session.add(
        CheckFinding(
            check_run_id=issue_run.id,
            rule_id="1.3",
            error_type="MRP_MISMATCH",
            severity=FindingSeverity.ERROR,
            panel=PanelLocation.BACK,
            location_hint="Back panel",
            detail="MRP mismatch",
        )
    )

    # MIX3_PENDING stays PENDING with no CheckRun.

    # MIX4_FAILED -> FAILED + error_message
    v_failed = db_session.get(ArtworkVersion, uploaded_ids["MIX4_FAILED"])
    v_failed.check_status = CheckStatus.FAILED
    db_session.add(
        CheckRun(
            version_id=v_failed.id,
            status=CheckRunStatus.FAILED,
            provider_used="none",
            error_message="Provider 503",
        )
    )
    db_session.commit()

    sql_statements: list[str] = []

    def _count_sql(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            sql_statements.append(statement)

    engine = db_session.get_bind()
    event.listen(engine, "before_cursor_execute", _count_sql)
    try:
        csv_resp = api_client.get("/api/artworks/export-csv", headers=design1)
    finally:
        event.remove(engine, "before_cursor_execute", _count_sql)

    assert csv_resp.status_code == 200
    rows = list(csv.reader(io.StringIO(csv_resp.text)))
    assert rows == [
        ["artwork", "error_type", "detail"],
        ["MIX1_PASS", "NONE", "No compliance issues found."],
        ["MIX2_ISSUE", "MRP_MISMATCH", "MRP mismatch"],
        ["MIX3_PENDING", "CHECK_PENDING", "Automated compliance check has not completed yet."],
        ["MIX4_FAILED", "CHECK_FAILED", "Automated check failed: Provider 503"],
    ]
    # 1 auth user SELECT + max 5 constant batch SELECTs (artworks, versions, completed runs, failed runs, findings).
    assert len(sql_statements) <= 6, f"Unexpected N+1 queries ({len(sql_statements)}): {sql_statements}"


def test_rbac_endpoint_permission_matrix(api_client: TestClient) -> None:
    """Enforce exact Role x Endpoint parity across all 5 seeded reviewer roles."""
    headers_by_role = {
        "DESIGN_LEAD": _login_headers(api_client, "design1@example.invalid"),
        "BRAND_MANAGER": _login_headers(api_client, "brand@example.invalid"),
        "REGULATORY": _login_headers(api_client, "regulatory@example.invalid"),
        "QUALITY": _login_headers(api_client, "quality@example.invalid"),
        "PRINT_VENDOR": _login_headers(api_client, "vendor@example.invalid"),
    }

    # Upload: DESIGN_LEAD only (all other roles must receive 403).
    for role_name, headers in headers_by_role.items():
        resp = _upload_sample(
            api_client,
            headers,
            _A02_V1_PATH,
            product_code="P2",
            artwork_code=f"RBAC_{role_name}",
        )
        if role_name == "DESIGN_LEAD":
            assert resp.status_code == 201, resp.text
            version_id = resp.json()["version_id"]
        else:
            assert resp.status_code == 403, f"Expected 403 for {role_name} upload, got {resp.status_code}"
            assert resp.json()["detail"] == "Access denied. Allowed roles: Design Lead."

    # Read queue, artwork detail, products, and single-version CSV: all 5 roles allowed.
    for role_name, headers in headers_by_role.items():
        assert api_client.get("/api/products", headers=headers).status_code == 200
        assert api_client.get("/api/artworks", headers=headers).status_code == 200
        assert api_client.get("/api/artworks/RBAC_DESIGN_LEAD", headers=headers).status_code == 200
        assert (
            api_client.get(f"/api/versions/{version_id}/report.csv", headers=headers).status_code
            == 200
        ), f"Expected 200 for {role_name} version report CSV"

    # Consolidated CSV export: internal roles only (PRINT_VENDOR forbidden).
    for role_name, headers in headers_by_role.items():
        resp = api_client.get("/api/artworks/export-csv", headers=headers)
        expected = 403 if role_name == "PRINT_VENDOR" else 200
        assert resp.status_code == expected, f"{role_name} export-csv returned {resp.status_code}"
        if expected == 403:
            assert (
                resp.json()["detail"]
                == "Access denied. Allowed roles: Design Lead, Brand Manager, Regulatory, Quality."
            )

    # Recheck trigger: PRINT_VENDOR forbidden; internal roles pass RBAC (404 on unknown version UUID).
    missing_uuid = "00000000-0000-0000-0000-000000000000"
    for role_name, headers in headers_by_role.items():
        resp = api_client.post(f"/api/versions/{missing_uuid}/recheck", headers=headers)
        expected = 403 if role_name == "PRINT_VENDOR" else 404
        assert resp.status_code == expected, f"{role_name} recheck returned {resp.status_code}"

    # Audit trail & hash-chain verification: REGULATORY and QUALITY only.
    audit_allowed = {"REGULATORY", "QUALITY"}
    for role_name, headers in headers_by_role.items():
        expected = 200 if role_name in audit_allowed else 403
        assert (
            api_client.get("/api/audit", headers=headers).status_code == expected
        ), f"{role_name} /api/audit mismatch"
        assert (
            api_client.get("/api/audit/verify", headers=headers).status_code == expected
        ), f"{role_name} /api/audit/verify mismatch"
