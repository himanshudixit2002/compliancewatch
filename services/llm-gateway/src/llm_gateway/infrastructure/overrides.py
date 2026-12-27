"""In-memory and SQLAlchemy stores for runtime LLM route and prompt overrides."""

import threading
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import DateTime, Engine, Integer, String, Text, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from llm_gateway.domain.features import Feature
from llm_gateway.domain.overrides import ModelRouteOverride, PromptOverride
from llm_gateway.domain.prompts import PromptSpec


class _Base(DeclarativeBase):
    pass


class _ModelRouteOverrideRow(_Base):
    __tablename__ = "model_route_override"

    feature: Mapped[str] = mapped_column(String(32), primary_key=True)
    primary_model: Mapped[str] = mapped_column(String(120), nullable=False)
    fallback_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    updated_by: Mapped[str] = mapped_column(String(120), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class _PromptOverrideRow(_Base):
    __tablename__ = "prompt_override"

    name: Mapped[str] = mapped_column(String(120), primary_key=True)
    version: Mapped[str] = mapped_column(String(40), primary_key=True)
    owner: Mapped[str] = mapped_column(String(120), nullable=False)
    eval_cases: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    updated_by: Mapped[str] = mapped_column(String(120), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class MemoryOverrideStore:
    """Thread-safe in-memory override store for tests and memory-ledger local runs."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._models: dict[Feature, ModelRouteOverride] = {}
        self._prompts: dict[tuple[str, str], PromptOverride] = {}

    def list_model_overrides(self) -> Sequence[ModelRouteOverride]:
        with self._lock:
            return tuple(self._models.values())

    def save_model_override(self, override: ModelRouteOverride) -> None:
        with self._lock:
            self._models[override.feature] = override

    def delete_model_override(self, feature: Feature) -> bool:
        with self._lock:
            return self._models.pop(feature, None) is not None

    def list_prompt_overrides(self) -> Sequence[PromptOverride]:
        with self._lock:
            return tuple(self._prompts.values())

    def save_prompt_override(self, override: PromptOverride) -> None:
        with self._lock:
            self._prompts[(override.spec.name, override.spec.version)] = override

    def delete_prompt_override(self, name: str, version: str) -> bool:
        with self._lock:
            return self._prompts.pop((name, version), None) is not None


class PostgresOverrideStore:
    """SQLAlchemy-backed override store sharing the cost ledger engine."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def list_model_overrides(self) -> Sequence[ModelRouteOverride]:
        with Session(self._engine) as session:
            rows = session.scalars(select(_ModelRouteOverrideRow)).all()
        return tuple(
            ModelRouteOverride(
                feature=Feature(row.feature),
                primary=row.primary_model,
                fallback=row.fallback_model,
                updated_by=row.updated_by,
                updated_at=row.updated_at,
            )
            for row in rows
        )

    def save_model_override(self, override: ModelRouteOverride) -> None:
        with Session(self._engine) as session, session.begin():
            session.merge(
                _ModelRouteOverrideRow(
                    feature=override.feature.value,
                    primary_model=override.primary,
                    fallback_model=override.fallback,
                    updated_by=override.updated_by,
                    updated_at=override.updated_at,
                )
            )

    def delete_model_override(self, feature: Feature) -> bool:
        with Session(self._engine) as session, session.begin():
            row = session.get(_ModelRouteOverrideRow, feature.value)
            if row is None:
                return False
            session.delete(row)
            return True

    def list_prompt_overrides(self) -> Sequence[PromptOverride]:
        with Session(self._engine) as session:
            rows = session.scalars(select(_PromptOverrideRow)).all()
        return tuple(
            PromptOverride(
                spec=PromptSpec(
                    name=row.name,
                    version=row.version,
                    owner=row.owner,
                    eval_cases=row.eval_cases,
                    sha256=row.sha256,
                    description=row.description,
                ),
                updated_by=row.updated_by,
                updated_at=row.updated_at,
            )
            for row in rows
        )

    def save_prompt_override(self, override: PromptOverride) -> None:
        spec = override.spec
        with Session(self._engine) as session, session.begin():
            session.merge(
                _PromptOverrideRow(
                    name=spec.name,
                    version=spec.version,
                    owner=spec.owner,
                    eval_cases=spec.eval_cases,
                    sha256=spec.sha256,
                    description=spec.description,
                    updated_by=override.updated_by,
                    updated_at=override.updated_at,
                )
            )

    def delete_prompt_override(self, name: str, version: str) -> bool:
        with Session(self._engine) as session, session.begin():
            row = session.get(_PromptOverrideRow, (name, version))
            if row is None:
                return False
            session.delete(row)
            return True
