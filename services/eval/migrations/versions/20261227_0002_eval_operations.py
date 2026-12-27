"""eval operations tables: triage, delivery snapshots, budget alarms, costs, comparisons, approvals

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "eval_triage_item",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("question_masked", sa.Text(), nullable=False),
        sa.Column("answer_excerpt_masked", sa.Text(), nullable=False),
        sa.Column("feedback", sa.String(length=40), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("decision", sa.String(length=20), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("decided_by", sa.String(length=128), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_triage_item"),
        comment="Masked Q&A feedback triage queue; platform data, no tenant.",
    )
    op.create_index(
        "ix_eval_triage_item_status_created", "eval_triage_item", ["status", "created_at"]
    )
    op.create_table(
        "eval_delivery_snapshot",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("period_label", sa.String(length=40), nullable=False),
        sa.Column("channel", sa.String(length=32), nullable=False),
        sa.Column("sent", sa.Integer(), nullable=False),
        sa.Column("delivered", sa.Integer(), nullable=False),
        sa.Column("failed", sa.Integer(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_delivery_snapshot"),
        comment="Notification delivery quality snapshots; platform data, no tenant.",
    )
    op.create_index("ix_eval_delivery_snapshot_recorded", "eval_delivery_snapshot", ["recorded_at"])
    op.create_table(
        "eval_budget_alarm",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("scope", sa.String(length=32), nullable=False),
        sa.Column("scope_key", sa.String(length=128), nullable=False),
        sa.Column("month", sa.String(length=7), nullable=False),
        sa.Column("spent_usd", sa.Float(), nullable=False),
        sa.Column("budget_usd", sa.Float(), nullable=False),
        sa.Column("raised_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_budget_alarm"),
        comment="Recorded LLM budget alarms; platform data, no tenant.",
    )
    op.create_index(
        "ix_eval_budget_alarm_month_raised", "eval_budget_alarm", ["month", "raised_at"]
    )
    op.create_table(
        "eval_cost_record",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("month", sa.String(length=7), nullable=False),
        sa.Column("feature", sa.String(length=64), nullable=False),
        sa.Column("model", sa.String(length=128), nullable=False),
        sa.Column("calls", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.Column("total_usd", sa.Float(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_cost_record"),
        comment="Aggregated LLM cost records; platform data, no tenant.",
    )
    op.create_index("ix_eval_cost_record_month_feature", "eval_cost_record", ["month", "feature"])
    op.create_table(
        "eval_comparison",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("baseline_run_id", sa.Uuid(), nullable=False),
        sa.Column("candidate_run_id", sa.Uuid(), nullable=False),
        sa.Column("suite", sa.String(length=20), nullable=False),
        sa.Column("gates", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_comparison"),
        comment="Stored comparisons between two eval runs; platform data, no tenant.",
    )
    op.create_table(
        "eval_golden_set_approval",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("set_id", sa.String(length=128), nullable=False),
        sa.Column("version", sa.String(length=64), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("approved_by", sa.String(length=128), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_eval_golden_set_approval"),
        comment="Recorded approvals of golden evaluation sets; platform data, no tenant.",
    )
    op.create_index(
        "ix_eval_golden_set_approval_set", "eval_golden_set_approval", ["set_id", "approved_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_eval_golden_set_approval_set", table_name="eval_golden_set_approval")
    op.drop_table("eval_golden_set_approval")
    op.drop_table("eval_comparison")
    op.drop_index("ix_eval_cost_record_month_feature", table_name="eval_cost_record")
    op.drop_table("eval_cost_record")
    op.drop_index("ix_eval_budget_alarm_month_raised", table_name="eval_budget_alarm")
    op.drop_table("eval_budget_alarm")
    op.drop_index("ix_eval_delivery_snapshot_recorded", table_name="eval_delivery_snapshot")
    op.drop_table("eval_delivery_snapshot")
    op.drop_index("ix_eval_triage_item_status_created", table_name="eval_triage_item")
    op.drop_table("eval_triage_item")
