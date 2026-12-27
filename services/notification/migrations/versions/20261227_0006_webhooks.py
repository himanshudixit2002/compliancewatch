"""webhook and webhook_delivery tables with forced tenant RLS

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from py_common.migrations import drop_tenant_rls, enable_tenant_rls

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "webhook",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("events", sa.JSON(), nullable=False),
        sa.Column("secret_prefix", sa.String(length=16), nullable=False),
        sa.Column("secret_hash", sa.String(length=64), nullable=False),
        sa.Column("secret_ciphertext", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_webhook"),
    )
    op.create_index("ix_webhook_tenant_created", "webhook", ["tenant_id", "created_at"])
    enable_tenant_rls(op, "webhook")

    op.create_table(
        "webhook_delivery",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("webhook_id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=True),
        sa.Column("succeeded", sa.Boolean(), nullable=False),
        sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_webhook_delivery"),
        sa.ForeignKeyConstraint(["webhook_id"], ["webhook.id"], ondelete="CASCADE"),
    )
    op.create_index(
        "ix_webhook_delivery_hook_time", "webhook_delivery", ["webhook_id", "attempted_at"]
    )
    enable_tenant_rls(op, "webhook_delivery")


def downgrade() -> None:
    drop_tenant_rls(op, "webhook_delivery")
    op.drop_index("ix_webhook_delivery_hook_time", table_name="webhook_delivery")
    op.drop_table("webhook_delivery")
    drop_tenant_rls(op, "webhook")
    op.drop_index("ix_webhook_tenant_created", table_name="webhook")
    op.drop_table("webhook")
