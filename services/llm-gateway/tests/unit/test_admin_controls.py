"""Unit tests for runtime prompt and model route overrides."""

from fastapi.testclient import TestClient

from llm_gateway.main import build_app
from llm_gateway.settings import GatewaySettings


def test_update_prompt_and_model_route() -> None:
    app = build_app(
        GatewaySettings(service_name="llm-gateway", llm_ledger="memory", auth_mode="header")
    )
    client = TestClient(app)

    prompt = client.put(
        "/v1/llm-gateway/prompts/example.custom",
        json={
            "version": "1",
            "owner": "ai-platform",
            "eval_cases": 2,
            "description": "Custom runtime prompt",
        },
    )
    assert prompt.status_code == 200
    assert prompt.json()["name"] == "example.custom"

    prompts = client.get("/v1/llm-gateway/prompts")
    assert any(p["name"] == "example.custom" for p in prompts.json())

    route = client.put(
        "/v1/llm-gateway/models/qa",
        json={"primary": "fake/custom", "fallback": "fake/echo"},
    )
    assert route.status_code == 200
    assert route.json()["primary"] == "fake/custom"
    assert route.json()["fallback"] == "fake/echo"
    assert route.json()["source"] == "override"

    completion = client.post(
        "/v1/llm-gateway/completions",
        headers={"x-tenant-id": "00000000-0000-4000-8000-0000000000a1"},
        json={
            "feature": "qa",
            "prompt": "example.custom@1",
            "user": "Hello",
        },
    )
    assert completion.status_code == 200
    assert completion.json()["model_served"] == "fake/custom"
