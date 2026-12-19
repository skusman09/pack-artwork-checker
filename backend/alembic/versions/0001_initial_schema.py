"""Initial 8-table schema with enums, constraints, partial unique index, and immutability triggers.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-20

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

user_role_enum = postgresql.ENUM(
    "DESIGN_LEAD",
    "BRAND_MANAGER",
    "REGULATORY",
    "QUALITY",
    "PRINT_VENDOR",
    name="user_role",
    create_type=False,
)
workflow_status_enum = postgresql.ENUM(
    "IN_REVIEW",
    "CHANGES_REQUESTED",
    "READY_TO_PRINT",
    "SUPERSEDED",
    name="workflow_status",
    create_type=False,
)
check_status_enum = postgresql.ENUM(
    "PENDING",
    "PASS",
    "ISSUES_FOUND",
    "FAILED",
    name="check_status",
    create_type=False,
)
check_run_status_enum = postgresql.ENUM(
    "RUNNING",
    "COMPLETED",
    "FAILED",
    name="check_run_status",
    create_type=False,
)
finding_severity_enum = postgresql.ENUM(
    "ERROR",
    "WARNING",
    name="finding_severity",
    create_type=False,
)
panel_location_enum = postgresql.ENUM(
    "FRONT",
    "BACK",
    "BOTH",
    "UNKNOWN",
    name="panel_location",
    create_type=False,
)
approval_decision_type_enum = postgresql.ENUM(
    "APPROVED",
    "REJECTED",
    name="approval_decision_type",
    create_type=False,
)

ALL_ENUMS = [
    user_role_enum,
    workflow_status_enum,
    check_status_enum,
    check_run_status_enum,
    finding_severity_enum,
    panel_location_enum,
    approval_decision_type_enum,
]


def upgrade() -> None:
    bind = op.get_bind()
    for enum_type in ALL_ENUMS:
        enum_type.create(bind, checkfirst=True)

    # 1. users
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column("role", user_role_enum, nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    # 2. products
    op.create_table(
        "products",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("product_code", sa.String(length=32), nullable=False),
        sa.Column("product_name", sa.String(length=255), nullable=False),
        sa.Column("variant", sa.String(length=255), nullable=False),
        sa.Column("net_quantity", sa.String(length=64), nullable=False),
        sa.Column("mrp_inr", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("ingredients_in_order", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("approved_claims", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_products_product_code", "products", ["product_code"], unique=True)

    # 3. artworks
    op.create_table(
        "artworks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("artwork_code", sa.String(length=64), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"]),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
    )
    op.create_index("ix_artworks_artwork_code", "artworks", ["artwork_code"], unique=True)

    # 4. artwork_versions
    op.create_table(
        "artwork_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("artwork_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("file_url", sa.Text(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("file_sha256", sa.String(length=64), nullable=False),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "workflow_status",
            workflow_status_enum,
            nullable=False,
            server_default=sa.text("'IN_REVIEW'"),
        ),
        sa.Column("current_step_index", sa.SmallInteger(), nullable=True),
        sa.Column("current_step_started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "check_status",
            check_status_enum,
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["artwork_id"], ["artworks.id"]),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"]),
        sa.UniqueConstraint("artwork_id", "version_number", name="uq_artwork_version_number"),
        sa.CheckConstraint("version_number >= 1", name="ck_version_number_positive"),
        sa.CheckConstraint(
            "current_step_index IS NULL OR (current_step_index >= 1 AND current_step_index <= 5)",
            name="ck_version_step_range",
        ),
    )
    op.create_index("ix_artwork_versions_artwork_id", "artwork_versions", ["artwork_id"])
    op.create_index(
        "uq_one_ready_to_print_per_artwork",
        "artwork_versions",
        ["artwork_id"],
        unique=True,
        postgresql_where=sa.text("workflow_status = 'READY_TO_PRINT'"),
    )

    # 5. check_runs
    op.create_table(
        "check_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", check_run_status_enum, nullable=False),
        sa.Column("provider_used", sa.String(length=64), nullable=True),
        sa.Column("raw_extraction_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("ocr_metrics_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("cost_usd_estimate", sa.Numeric(precision=10, scale=6), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["version_id"], ["artwork_versions.id"]),
    )
    op.create_index("ix_check_runs_version_id", "check_runs", ["version_id"])

    # 6. check_findings
    op.create_table(
        "check_findings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("check_run_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("rule_id", sa.String(length=16), nullable=False),
        sa.Column("error_type", sa.String(length=64), nullable=False),
        sa.Column("severity", finding_severity_enum, nullable=False),
        sa.Column(
            "panel",
            panel_location_enum,
            nullable=False,
            server_default=sa.text("'UNKNOWN'"),
        ),
        sa.Column(
            "location_hint",
            sa.String(length=255),
            nullable=False,
            server_default=sa.text("''"),
        ),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["check_run_id"], ["check_runs.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_check_findings_check_run_id", "check_findings", ["check_run_id"])

    # 7. approval_decisions (append-only, immutable via trigger)
    op.create_table(
        "approval_decisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("step_order", sa.SmallInteger(), nullable=False),
        sa.Column("role", user_role_enum, nullable=False),
        sa.Column("reviewer_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("decision", approval_decision_type_enum, nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("step_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "decided_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("duration_seconds", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["version_id"], ["artwork_versions.id"]),
        sa.ForeignKeyConstraint(["reviewer_id"], ["users.id"]),
        sa.CheckConstraint(
            "step_order >= 1 AND step_order <= 5",
            name="ck_approval_step_range",
        ),
        sa.CheckConstraint(
            "duration_seconds >= 0",
            name="ck_approval_duration_non_negative",
        ),
        sa.CheckConstraint(
            "decision != 'REJECTED' OR length(trim(coalesce(comment, ''))) > 0",
            name="ck_rejection_requires_comment",
        ),
    )
    op.create_index(
        "ix_approval_decisions_version_id", "approval_decisions", ["version_id"]
    )

    # 8. audit_logs (append-only, immutable via trigger)
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, primary_key=True, nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_role", sa.String(length=32), nullable=True),
        sa.Column("payload_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("prev_hash", sa.String(length=64), nullable=False),
        sa.Column("entry_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"]),
        sa.UniqueConstraint("entry_hash", name="uq_audit_logs_entry_hash"),
    )
    op.create_index("ix_audit_logs_event_type", "audit_logs", ["event_type"])
    op.create_index("ix_audit_logs_entity_id", "audit_logs", ["entity_id"])

    # Immutability triggers for append-only tables
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_immutable_table_mutation()
        RETURNS TRIGGER AS $$
        BEGIN
            RAISE EXCEPTION 'Table % is append-only; % operations are forbidden',
                TG_TABLE_NAME, TG_OP;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_audit_logs_immutable
        BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION prevent_immutable_table_mutation();
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_approval_decisions_immutable
        BEFORE UPDATE OR DELETE ON approval_decisions
        FOR EACH ROW EXECUTE FUNCTION prevent_immutable_table_mutation();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_approval_decisions_immutable ON approval_decisions;")
    op.execute("DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;")
    op.execute("DROP FUNCTION IF EXISTS prevent_immutable_table_mutation();")

    op.drop_index("ix_audit_logs_entity_id", table_name="audit_logs")
    op.drop_index("ix_audit_logs_event_type", table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("ix_approval_decisions_version_id", table_name="approval_decisions")
    op.drop_table("approval_decisions")

    op.drop_index("ix_check_findings_check_run_id", table_name="check_findings")
    op.drop_table("check_findings")

    op.drop_index("ix_check_runs_version_id", table_name="check_runs")
    op.drop_table("check_runs")

    op.drop_index("uq_one_ready_to_print_per_artwork", table_name="artwork_versions")
    op.drop_index("ix_artwork_versions_artwork_id", table_name="artwork_versions")
    op.drop_table("artwork_versions")

    op.drop_index("ix_artworks_artwork_code", table_name="artworks")
    op.drop_table("artworks")

    op.drop_index("ix_products_product_code", table_name="products")
    op.drop_table("products")

    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")

    bind = op.get_bind()
    for enum_type in reversed(ALL_ENUMS):
        enum_type.drop(bind, checkfirst=True)
