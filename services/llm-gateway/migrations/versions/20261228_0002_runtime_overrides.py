"""runtime overrides: persisted model route and prompt overrides for llm-gateway.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MODEL_COMMENT = (
    "Global operator model-route overrides. Row-level security is deliberately not applied: "
    "routing configuration is shared across the platform and carries no tenant data."
)
PROMPT_COMMENT = (
    "Global operator prompt-registry overrides. Row-level security is deliberately not applied: "
    "prompt metadata is shared across the platform and carries no tenant data."
)


def upgrade() -> None:
    op.create_table(
        "model_route_override",
        sa.Column("feature", sa.String(32), primary_key=True),
        sa.Column("primary_model", sa.String(120), nullable=False),
        sa.Column("fallback_model", sa.String(120), nullable=True),
        sa.Column("updated_by", sa.String(120), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        comment=MODEL_COMMENT,
    )
    op.create_table(
        "prompt_override",
        sa.Column("name", sa.String(120), primary_key=True),
        sa.Column("version", sa.String(40), primary_key=True),
        sa.Column("owner", sa.String(120), nullable=False),
        sa.Column("eval_cases", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("updated_by", sa.String(120), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        comment=PROMPT_COMMENT,
    )


def downgrade() -> None:
    op.drop_table("prompt_override")
    op.drop_table("model_route_override")
