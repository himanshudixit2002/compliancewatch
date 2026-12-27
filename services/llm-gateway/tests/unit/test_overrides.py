"""Unit tests for persistent runtime LLM model-route and prompt overrides."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from llm_gateway.domain.features import Feature
from llm_gateway.domain.overrides import ModelRouteOverride, PromptOverride
from llm_gateway.domain.prompts import MutablePromptRegistry, PromptSpec
from llm_gateway.domain.residency import ResidencyPolicy
from llm_gateway.domain.routing import LiveRoutingTable, RoutingTable
from llm_gateway.infrastructure.overrides import MemoryOverrideStore, PostgresOverrideStore, _Base
from llm_gateway.main import _hydrate_overrides, build_app
from llm_gateway.settings import GatewaySettings


def test_postgres_override_store_crud_and_hydration() -> None:
    engine = create_engine("sqlite:///:memory:")
    _Base.metadata.create_all(engine)
    store = PostgresOverrideStore(engine)
    now = datetime(2026, 12, 28, tzinfo=UTC)

    route_override = ModelRouteOverride(
        feature=Feature.QA,
        primary="fake/primary-v2",
        fallback="fake/fallback-v2",
        updated_by="admin-1",
        updated_at=now,
    )
    store.save_model_override(route_override)
    store.save_model_override(
        ModelRouteOverride(
            feature=Feature.EXTRACTION,
            primary="provider/blocked-outside-india",
            fallback=None,
            updated_by="admin-1",
            updated_at=now,
        )
    )
    prompt_spec = PromptSpec(
        name="qa.answer",
        version="2",
        owner="ai-platform",
        eval_cases=5,
        description="Updated override",
    )
    store.save_prompt_override(
        PromptOverride(spec=prompt_spec, updated_by="admin-1", updated_at=now)
    )

    assert len(store.list_model_overrides()) == 2
    assert len(store.list_prompt_overrides()) == 1

    routing = LiveRoutingTable(RoutingTable.default())
    registry = MutablePromptRegistry(_StaticRegistry([]))
    _hydrate_overrides(store, routing, registry, ResidencyPolicy("india_only"))
    assert routing[Feature.QA].primary == "fake/primary-v2"
    assert routing[Feature.EXTRACTION].primary != "provider/blocked-outside-india"
    assert registry.get("qa.answer", "2") == prompt_spec

    assert store.delete_model_override(Feature.QA) is True
    assert store.delete_model_override(Feature.QA) is False
    assert store.delete_prompt_override("qa.answer", "2") is True
    assert store.delete_prompt_override("qa.answer", "2") is False


def test_override_put_and_delete_routes_restore_defaults() -> None:
    app = build_app(
        GatewaySettings(
            service_name="llm-gateway",
            llm_ledger="memory",
            llm_provider="fake",
            llm_residency="global",
            auth_mode="header",
        )
    )
    client = TestClient(app)

    assert client.delete("/v1/llm-gateway/models/qa").status_code == 404
    assert client.delete("/v1/llm-gateway/prompts/qa.custom/1").status_code == 404

    default_qa = next(
        row for row in client.get("/v1/llm-gateway/models").json() if row["feature"] == "qa"
    )
    put_model = client.put(
        "/v1/llm-gateway/models/qa",
        json={"primary": "fake/override-a", "fallback": "fake/override-b"},
    )
    assert put_model.status_code == 200
    assert put_model.json()["primary"] == "fake/override-a"
    assert put_model.json()["source"] == "override"

    reset_model = client.delete("/v1/llm-gateway/models/qa")
    assert reset_model.status_code == 200
    assert reset_model.json()["primary"] == default_qa["primary"]
    assert reset_model.json()["source"] == default_qa["source"]

    put_prompt = client.put(
        "/v1/llm-gateway/prompts/qa.custom",
        json={"version": "1", "owner": "ai-platform", "eval_cases": 2, "description": "Custom"},
    )
    assert put_prompt.status_code == 200
    assert any(p["name"] == "qa.custom" for p in client.get("/v1/llm-gateway/prompts").json())

    reset_prompt = client.delete("/v1/llm-gateway/prompts/qa.custom/1")
    assert reset_prompt.status_code == 204
    assert not any(p["name"] == "qa.custom" for p in client.get("/v1/llm-gateway/prompts").json())

    mem = MemoryOverrideStore()
    assert mem.list_model_overrides() == ()
    assert mem.list_prompt_overrides() == ()


class _StaticRegistry:
    def __init__(self, items: list[PromptSpec]) -> None:
        self._items = items

    def get(self, name: str, version: str) -> PromptSpec | None:
        return next((p for p in self._items if p.name == name and p.version == version), None)

    def list(self) -> list[PromptSpec]:
        return list(self._items)
