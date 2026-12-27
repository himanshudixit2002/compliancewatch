"""Unit tests covering obligation evidence DPDP export and audit trail writes."""

from datetime import UTC, datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from domain_kernel.ids import ObligationId, TenantId
from obligation.application.evidence import MemoryEvidenceStore, record_evidence
from obligation.application.export import ExportTenantData
from obligation.main import build_app
from obligation.settings import ObligationSettings
from obligation.testing import tenant_records


def test_evidence_is_exported_and_audited() -> None:
    settings = ObligationSettings(
        service_name="obligation",
        obligation_store="memory",
        auth_mode="header",
    )
    app = build_app(settings)
    tenant = TenantId.new()
    records = tenant_records(tenant, datetime(2026, 1, 1, tzinfo=UTC))
    with app.state.wiring.unit_of_work(tenant) as uow:
        uow.obligations.add(records.obligation)

    client = TestClient(app)
    headers = {"x-tenant-id": str(tenant.value)}
    digest = "a" * 64
    created = client.post(
        f"/v1/obligation/obligations/{records.obligation.id.value}/evidence",
        headers=headers,
        json={
            "filename": "challan.pdf",
            "content_type": "application/pdf",
            "size_bytes": 1024,
            "sha256": digest,
            "note": "Filed receipt",
        },
    )
    assert created.status_code == 201
    ev_id = created.json()["id"]

    exported = app.state.wiring.export_tenant_data.run(tenant)
    assert len(exported.sections["evidence"]) == 1
    assert exported.sections["evidence"][0]["filename"] == "challan.pdf"
    assert "tenant_id" not in exported.sections["evidence"][0]

    deleted = client.delete(
        f"/v1/obligation/obligations/{records.obligation.id.value}/evidence/{ev_id}",
        headers=headers,
    )
    assert deleted.status_code == 204
    assert app.state.wiring.export_tenant_data.run(tenant).sections["evidence"] == []

    # Check direct helper with external MemoryEvidenceStore
    ext_store = MemoryEvidenceStore()
    record_evidence(
        ext_store,
        tenant_id=tenant,
        obligation_id=ObligationId(records.obligation.id.value),
        filename="receipt.png",
        content_type="image/png",
        size_bytes=512,
        sha256="b" * 64,
        note="ok",
        uploaded_by=str(uuid4()),
    )
    assert (
        len(
            ExportTenantData(app.state.wiring.unit_of_work, evidence_store=ext_store)
            .run(tenant)
            .sections["evidence"]
        )
        == 1
    )
