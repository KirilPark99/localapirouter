import json
import uuid

import pytest
from sqlalchemy import select

from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory, RouterException
from app.models.entities import CredentialModelAccess, DiscoveredModel, Provider, ProviderCredential
from app.services import model_discovery_service as catalog
from app.services import model_probe_service as probes
from app.services.model_probe_service import ModelProbeService


def response(content=None, tool_calls=None):
    from types import SimpleNamespace
    message = SimpleNamespace(content=content, tool_calls=tool_calls, reasoning_content=None)
    return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)


class FakeAdapter:
    async def chat_completions(self, **kwargs):
        request = kwargs["request"]
        if request.tools:
            return response(content="I cannot call tools")
        if request.response_format:
            return response(content=json.dumps({"ok": True}))
        if request.reasoning_effort:
            raise RouterException("limit", ErrorCategory.RATE_LIMIT, status_code=429, retry_after=5)
        return response(content="OK")

    async def stream_chat(self, **kwargs):
        yield 'data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'
        yield "data: [DONE]\n\n"


@pytest.mark.asyncio
async def test_probe_records_statuses_without_changing_access(monkeypatch):
    monkeypatch.setattr(probes, "get_adapter", lambda _: FakeAdapter())
    async with AsyncSessionLocal() as db:
        provider = Provider(name="probe", slug=uuid.uuid4().hex, adapter_type="openai",
                            base_url="https://fixture.invalid", configuration={})
        db.add(provider)
        await db.flush()
        cred = ProviderCredential(provider_id=provider.id, name="p", encrypted_api_key=encrypt_secret("k"),
                                  key_fingerprint=uuid.uuid4().hex, masked_key="k")
        db.add(cred)
        await db.flush()
        model = DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m",
                                canonical_slug=provider.slug + "/m", supported_endpoints=["/chat/completions"])
        db.add(model)
        await db.commit()
        result = await ModelProbeService.probe(db, model.id, cred.id,
                                              ["text", "streaming", "tools", "json_schema", "reasoning", "responses"])
        assert result["results"]["text"]["status"] == "confirmed"
        assert result["results"]["streaming"]["status"] == "confirmed"
        assert result["results"]["tools"] == {**result["results"]["tools"], "status": "unsupported",
                                              "reason": "text_instead_of_tool_call"}
        assert result["results"]["json_schema"]["status"] == "confirmed"
        assert result["results"]["reasoning"]["status"] == "indeterminate"
        assert result["results"]["responses"]["status"] != "confirmed"
        assert result["planned_requests"] == 5
        assert await ModelProbeService.get_matrix(db, -1) is None
        row = await db.scalar(select(CredentialModelAccess).where(
            CredentialModelAccess.credential_id == cred.id, CredentialModelAccess.model_id == model.id))
        assert row is not None and "tools" in row.probes and row.allowed is None
        assert await catalog.filter_model_profiles(db, model, [cred]) == [cred]
        with pytest.raises(ValueError):
            await ModelProbeService.probe(db, model.id, cred.id, ["unknown"])
