"""TTS catalog normalization and pre-quota chat refusal (isolated runner only)."""
import uuid
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, Mock

import pytest

from app.adapters.base import DiscoveredModelData
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory, RouterException
from app.models.entities import DiscoveredModel, Provider, ProviderCredential
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest, ChatMessage
from app.schemas.entities import DiscoveredModelUpdate
from app.services.audio_service import is_speech_model
from app.services.model_discovery_service import ModelDiscoveryService as Catalog
from app.services.quota_service import QuotaService


def assert_tts(model):
    assert model.model_type == 'tts'
    assert model.supported_endpoints == ['/audio/speech']
    assert model.capabilities['audio_output'] is True
    assert model.capabilities['text_to_speech'] is True
    for key in ('chat', 'streaming', 'tools', 'vision', 'audio_input', 'embeddings',
                'structured_output', 'reasoning', 'transcription'):
        assert model.capabilities[key] is False


@pytest.mark.parametrize('model_id,endpoints,expected', [
    ('gemini-2.5-flash-preview-tts', [], True),
    ('google/gemini-2.5-pro-tts-preview:free', [], True),
    ('openai/tts-1-hd:free', [], True),
    ('tts-1', [], True),
    ('openai/gpt-4o-mini-tts:free', [], True),
    ('custom-voice', ['/v1/audio/speech/'], True),
    ('gemini-2.5-flash', [], False),
    ('gpt-4o-audio-preview', [], False),
    ('whisper-1', ['/audio/transcriptions'], False),
])
def test_speech_classifier(model_id, endpoints, expected):
    assert is_speech_model(model_id, endpoints) is expected


@pytest.mark.asyncio
async def test_tts_catalog_fetch_manual_updates_and_refresh(monkeypatch):
    slug = 'tts-' + uuid.uuid4().hex
    monkeypatch.setattr('app.services.model_discovery_service.decrypt_secret', lambda _: 'synthetic')
    async with AsyncSessionLocal() as db:
        provider = Provider(name=slug, slug=slug, adapter_type='google',
                            base_url='https://fixture.invalid', configuration={}, extra_headers={})
        db.add(provider)
        await db.flush()
        cred = ProviderCredential(provider_id=provider.id, name=slug, encrypted_api_key='unused',
                                  key_fingerprint=slug, masked_key='synthetic')
        db.add(cred)
        await db.commit()
        manual = await Catalog.add_model_manually(db, provider.id, cred.id, 'custom-voice', 'Voice', model_type='tts')
        assert_tts(manual)
        native = await Catalog.add_model_manually(db, provider.id, cred.id, 'tts-1-hd', 'Native')
        assert_tts(native)
        legacy = DiscoveredModel(provider_id=provider.id, credential_id=cred.id,
            provider_model_id='gemini-2.5-flash-preview-tts', display_name='Legacy',
            canonical_slug=f'{slug}/gemini-2.5-flash-preview-tts', model_type='openai',
            capabilities={'chat': True}, supported_endpoints=['/chat/completions'],
            enabled=False, is_visible=False, input_price_per_1m=0., output_price_per_1m=9.)
        db.add(legacy)
        await db.commit()
        ids = ['custom-voice', 'tts-1-hd', legacy.provider_model_id, 'gpt-4o-mini-tts',
               'endpoint-voice', 'whisper-1', 'chat-model']
        def discovered():
            return [DiscoveredModelData(provider_model_id=mid, display_name=mid,
                capabilities={'chat': True, 'fixture': True},
                supported_endpoints=['/audio/speech'] if mid == 'endpoint-voice' else ['/chat/completions'],
                input_price_per_1m=2., output_price_per_1m=3.) for mid in ids]
        adapter = NS(list_models=AsyncMock(side_effect=lambda **kwargs: discovered()))
        monkeypatch.setattr('app.services.model_discovery_service.get_adapter', lambda _: adapter)
        for _ in range(2):
            reads = await Catalog.fetch_models_for_credential(db, cred.id)
            models = {model.provider_model_id: model for model in reads}
            assert len(models) == len(ids)
            for mid in ids[:5]:
                assert_tts(models[mid])
                assert models[mid].capabilities['fixture'] is True
            assert models['whisper-1'].model_type == 'audio'
            assert models['chat-model'].model_type == 'openai'
            old = models[legacy.provider_model_id]
            assert not old.enabled and not old.is_visible
            assert (old.input_price_per_1m, old.output_price_per_1m) == (0., 9.)
        for batch in (False, True):
            for kind in ('audio', 'openai', 'audio', 'tts', 'openai', 'tts'):
                if batch:
                    assert await Catalog.batch_update_models(db, [manual.id, manual.id, 2_000_000_000], model_type=kind, set_model_type=True) == 1
                    model = await Catalog.get_model_read(db, manual.id)
                else:
                    model = await Catalog.update_model(db, manual.id, DiscoveredModelUpdate(model_type=kind))
                if kind == 'tts':
                    assert_tts(model)
                elif kind == 'audio':
                    assert model.supported_endpoints == ['/audio/transcriptions']
                    assert model.capabilities['transcription'] is True
                    assert model.capabilities['text_to_speech'] is False
                    assert model.capabilities['audio_output'] is False
                else:
                    assert model.supported_endpoints == ['/chat/completions']
                    assert model.capabilities['chat'] is True and model.capabilities['streaming'] is True
                    assert model.capabilities['transcription'] is False
                    assert model.capabilities['text_to_speech'] is False
                    assert model.capabilities['audio_input'] == model.capabilities['audio_output'] == 'unknown'


@pytest.mark.asyncio
@pytest.mark.parametrize('model_type,mid,endpoints,target', [
    ('tts', 'custom-voice', [], '/v1/audio/speech'),
    ('openai', 'gemini-2.5-flash-preview-tts', ['/chat/completions'], '/v1/audio/speech'),
    ('openai', 'openai/tts-1:free', [], '/v1/audio/speech'),
    ('openai', 'custom-voice', ['/audio/speech'], '/v1/audio/speech'),
    ('audio', 'custom-stt', [], '/v1/audio/transcriptions'),
    ('openai', 'whisper-1', [], '/v1/audio/transcriptions'),
])
async def test_chat_guard_rejects_before_quota_or_admission(monkeypatch, model_type, mid, endpoints, target):
    quota = AsyncMock(side_effect=AssertionError('must not charge quota'))
    admission = Mock(side_effect=AssertionError('must not reserve admission'))
    monkeypatch.setattr(QuotaService, 'reserve_dispatch', quota)
    monkeypatch.setattr(RoutingEngine, '_reserve_credential', admission)
    model = NS(model_type=model_type, provider_model_id=mid, supported_endpoints=endpoints)
    with pytest.raises(RouterException, match=target) as caught:
        await RoutingEngine._reserve_dispatch(None, None, model, None)
    assert caught.value.category == ErrorCategory.INVALID_REQUEST
    assert caught.value.status_code == 400
    assert model.model_type == model_type  # Runtime fallback never rewrites the catalog.
    quota.assert_not_awaited()
    admission.assert_not_called()


@pytest.mark.asyncio
async def test_chat_guard_allows_regular_chat(monkeypatch):
    request = ChatCompletionRequest(model='fixture/chat', messages=[ChatMessage(role='user', content='offline')])
    quota = AsyncMock(return_value=(None, request))
    reservation = object()
    admission = Mock(return_value=(reservation, request))
    monkeypatch.setattr(QuotaService, 'reserve_dispatch', quota)
    monkeypatch.setattr(RoutingEngine, '_reserve_credential', admission)
    model = NS(model_type='openai', provider_model_id='gemini-2.5-flash', supported_endpoints=['/chat/completions'])
    provider = NS(adapter_type='google', configuration={})
    assert await RoutingEngine._reserve_dispatch(None, provider, model, request) == (reservation, request, None)
    quota.assert_awaited_once()
    admission.assert_called_once()
