"""SQLAlchemy rows of the eval service; mirrored by the migrations.

Eval runs are platform data shared by every tenant (the ``eval`` schema is in the global group of
infra/scripts/migration_lint.toml), so the tables carry no tenant_id and no row-level security.
"""

import uuid
from datetime import datetime
from typing import Final

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKeyConstraint,
    Index,
    Integer,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from eval_service.domain.model import Profile, Suite

SUITES: Final[tuple[str, ...]] = tuple(suite.value for suite in Suite)
PROFILES: Final[tuple[str, ...]] = tuple(profile.value for profile in Profile)


def sql_in_list(column: str, values: tuple[str, ...]) -> str:
    quoted = ", ".join(f"'{value}'" for value in values)
    return f"{column} IN ({quoted})"


class Base(DeclarativeBase):
    pass


class EvalRunRow(Base):
    __tablename__ = "eval_run"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_run"),
        ForeignKeyConstraint(
            ["previous_run_id"], ["eval_run.id"], name="fk_eval_run_previous_run_id_eval_run"
        ),
        CheckConstraint(sql_in_list("suite", SUITES), name="ck_eval_run_suite"),
        CheckConstraint(sql_in_list("profile", PROFILES), name="ck_eval_run_profile"),
        CheckConstraint("completed_at >= started_at", name="ck_eval_run_completed"),
        Index("ix_eval_run_suite_profile_started", "suite", "profile", "started_at"),
        Index("ix_eval_run_started", "started_at"),
        {"comment": "One run of an eval harness suite under a profile; platform data, no tenant."},
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid)
    suite: Mapped[str] = mapped_column(String(20))
    profile: Mapped[str] = mapped_column(String(20))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    previous_run_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    gates: Mapped[list["EvalGateRow"]] = relationship(
        order_by="EvalGateRow.position", lazy="selectin"
    )


class EvalGateRow(Base):
    __tablename__ = "eval_gate_result"
    __table_args__ = (
        PrimaryKeyConstraint("run_id", "position", name="pk_eval_gate_result"),
        ForeignKeyConstraint(
            ["run_id"], ["eval_run.id"], name="fk_eval_gate_result_run_id_eval_run"
        ),
        UniqueConstraint("run_id", "name", name="uq_eval_gate_result_name"),
        CheckConstraint("position >= 0", name="ck_eval_gate_result_position"),
        {"comment": "The gates of one eval run, in the harness's order, with the previous value."},
    )

    run_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    position: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(200))
    metric: Mapped[str] = mapped_column(String(100))
    threshold: Mapped[float] = mapped_column(Float)
    value: Mapped[float | None] = mapped_column(Float)
    passed: Mapped[bool] = mapped_column(Boolean)
    previous_value: Mapped[float | None] = mapped_column(Float)


class EvalTriageItemRow(Base):
    __tablename__ = "eval_triage_item"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_triage_item"),
        Index("ix_eval_triage_item_status_created", "status", "created_at"),
        {"comment": "Masked Q&A feedback triage queue; platform data, no tenant."},
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid)
    question_masked: Mapped[str] = mapped_column(Text)
    answer_excerpt_masked: Mapped[str] = mapped_column(Text)
    feedback: Mapped[str] = mapped_column(String(40))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20))
    decision: Mapped[str | None] = mapped_column(String(20))
    decision_note: Mapped[str] = mapped_column(Text, default="")
    decided_by: Mapped[str | None] = mapped_column(String(128))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[str | None] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EvalDeliverySnapshotRow(Base):
    __tablename__ = "eval_delivery_snapshot"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_delivery_snapshot"),
        Index("ix_eval_delivery_snapshot_recorded", "recorded_at"),
        {"comment": "Notification delivery quality snapshots; platform data, no tenant."},
    )

    id: Mapped[str] = mapped_column(String(64))
    period_label: Mapped[str] = mapped_column(String(40))
    channel: Mapped[str] = mapped_column(String(32))
    sent: Mapped[int] = mapped_column(Integer)
    delivered: Mapped[int] = mapped_column(Integer)
    failed: Mapped[int] = mapped_column(Integer)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EvalBudgetAlarmRow(Base):
    __tablename__ = "eval_budget_alarm"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_budget_alarm"),
        Index("ix_eval_budget_alarm_month_raised", "month", "raised_at"),
        {"comment": "Recorded LLM budget alarms; platform data, no tenant."},
    )

    id: Mapped[str] = mapped_column(String(64))
    scope: Mapped[str] = mapped_column(String(32))
    scope_key: Mapped[str] = mapped_column(String(128))
    month: Mapped[str] = mapped_column(String(7))
    spent_usd: Mapped[float] = mapped_column(Float)
    budget_usd: Mapped[float] = mapped_column(Float)
    raised_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EvalCostRecordRow(Base):
    __tablename__ = "eval_cost_record"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_cost_record"),
        Index("ix_eval_cost_record_month_feature", "month", "feature"),
        {"comment": "Aggregated LLM cost records; platform data, no tenant."},
    )

    id: Mapped[str] = mapped_column(String(64))
    month: Mapped[str] = mapped_column(String(7))
    feature: Mapped[str] = mapped_column(String(64))
    model: Mapped[str] = mapped_column(String(128))
    calls: Mapped[int] = mapped_column(Integer)
    input_tokens: Mapped[int] = mapped_column(Integer)
    output_tokens: Mapped[int] = mapped_column(Integer)
    total_usd: Mapped[float] = mapped_column(Float)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EvalComparisonRow(Base):
    __tablename__ = "eval_comparison"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_comparison"),
        {"comment": "Stored comparisons between two eval runs; platform data, no tenant."},
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid)
    baseline_run_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    candidate_run_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    suite: Mapped[str] = mapped_column(String(20))
    gates: Mapped[list[dict[str, object]]] = mapped_column(JSON)
    created_by: Mapped[str | None] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EvalGoldenSetApprovalRow(Base):
    __tablename__ = "eval_golden_set_approval"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_eval_golden_set_approval"),
        Index("ix_eval_golden_set_approval_set", "set_id", "approved_at"),
        {"comment": "Recorded approvals of golden evaluation sets; platform data, no tenant."},
    )

    id: Mapped[str] = mapped_column(String(64))
    set_id: Mapped[str] = mapped_column(String(128))
    version: Mapped[str] = mapped_column(String(64))
    note: Mapped[str] = mapped_column(Text)
    approved_by: Mapped[str | None] = mapped_column(String(128))
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
