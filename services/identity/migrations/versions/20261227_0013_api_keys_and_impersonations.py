"""api_key and admin_impersonation tables with forced tenant RLS

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from py_common.migrations import drop_tenant_rls, enable_tenant_rls

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "api_key",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("prefix", sa.String(length=16), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("scopes", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_api_key"),
        sa.UniqueConstraint("key_hash", name="uq_api_key_key_hash"),
    )
    op.create_index("ix_api_key_tenant_created", "api_key", ["tenant_id", "created_at"])
    enable_tenant_rls(op, "api_key")

    op.create_table(
        "admin_impersonation",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.String(length=128), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_admin_impersonation"),
    )
    op.create_index(
        "ix_admin_impersonation_tenant_created", "admin_impersonation", ["tenant_id", "created_at"]
    )
    enable_tenant_rls(op, "admin_impersonation")


def downgrade() -> None:
    drop_tenant_rls(op, "admin_impersonation")
    op.drop_index("ix_admin_impersonation_tenant_created", table_name="admin_impersonation")
    op.drop_table("admin_impersonation")
    drop_tenant_rls(op, "api_key")
    op.drop_index("ix_api_key_tenant_created", table_name="api_key")
    op.drop_table("api_key")
