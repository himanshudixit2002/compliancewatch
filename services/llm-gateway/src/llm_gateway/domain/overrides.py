"""Domain types and persistence protocol for runtime LLM route and prompt overrides."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from llm_gateway.domain.features import Feature
from llm_gateway.domain.prompts import PromptSpec


@dataclass(frozen=True, slots=True)
class ModelRouteOverride:
    """Admin override replacing the primary/fallback models for one feature."""

    feature: Feature
    primary: str
    fallback: str | None
    updated_by: str
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class PromptOverride:
    """Admin override registering or replacing a prompt metadata entry."""

    spec: PromptSpec
    updated_by: str
    updated_at: datetime


class OverrideStore(Protocol):
    """Durable store for runtime model-route and prompt overrides."""

    def list_model_overrides(self) -> Sequence[ModelRouteOverride]: ...

    def save_model_override(self, override: ModelRouteOverride) -> None: ...

    def delete_model_override(self, feature: Feature) -> bool: ...

    def list_prompt_overrides(self) -> Sequence[PromptOverride]: ...

    def save_prompt_override(self, override: PromptOverride) -> None: ...

    def delete_prompt_override(self, name: str, version: str) -> bool: ...
