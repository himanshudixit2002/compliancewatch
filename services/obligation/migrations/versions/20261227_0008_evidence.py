"""obligation_evidence table with forced tenant RLS

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from py_common.migrations import drop_tenant_rls, enable_tenant_rls

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "obligation_evidence",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("obligation_id", sa.Uuid(), nullable=False),
        sa.Column("filename", sa.String(length=200), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("uploaded_by", sa.String(length=128), nullable=True),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_obligation_evidence"),
        sa.ForeignKeyConstraint(
            ["obligation_id"],
            ["obligation.id"],
            ondelete="CASCADE",
            name="fk_obligation_evidence_obligation",
        ),
    )
    op.create_index(
        "ix_obligation_evidence_tenant_obligation",
        "obligation_evidence",
        ["tenant_id", "obligation_id", "uploaded_at"],
    )
    enable_tenant_rls(op, "obligation_evidence")


def downgrade() -> None:
    drop_tenant_rls(op, "obligation_evidence")
    op.drop_index("ix_obligation_evidence_tenant_obligation", table_name="obligation_evidence")
    op.drop_table("obligation_evidence")
