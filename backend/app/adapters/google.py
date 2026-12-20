from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple
import json
import re
import httpx
from app.adapters.base import BaseProviderAdapter, DiscoveredModelData
from app.adapters.openai import GenericOpenAIAdapter
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatCompletionResponse,
)
from app.core.http_client import http_client_manager
from app.core.errors import RouterException

class GoogleAIStudioAdapter(BaseProviderAdapter):
    def __init__(self):
        self._openai_delegate = GenericOpenAIAdapter()

    async def list_models(
        self,
        base_url: str,
        api_key: str,
        extra_headers: Dict[str, Any],
        configuration: Dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: float = 30.0,
    ) -> List[DiscoveredModelData]:
        """Fetch actual available models for this Google AI Studio API key using Gemini v1beta API."""
        client = await http_client_manager.get_client(proxy_url=proxy_url, timeout=timeout)
        
        # Primary: Google AI Studio native discovery endpoint
        url = "https://generativelanguage.googleapis.com/v1beta/models"
        params = {"key": api_key}
        headers = {"Content-Type": "application/json"}
        if extra_headers:
            headers.update({k: str(v) for k, v in extra_headers.items()})

        try:
            resp = await client.get(url, headers=headers, params=params)
        except Exception as e:
            raise self.normalize_error(exception=e)

        if resp.status_code != 200:
            # If native endpoint failed, try openai-compatible endpoint
            try:
                openai_base = base_url.rstrip("/") if base_url else "https://generativelanguage.googleapis.com/v1beta/openai"
                return await self._openai_delegate.list_models(
                    base_url=openai_base,
                    api_key=api_key,
                    extra_headers=extra_headers,
                    configuration={"auth_type": "bearer"},
                    proxy_url=proxy_url,
                    timeout=timeout,
                )
            except Exception:
                retry_after = None
                if "Retry-After" in resp.headers:
                    try:
                        retry_after = float(resp.headers["Retry-After"])
                    except Exception:
                        pass
                raise self.normalize_error(status_code=resp.status_code, response_body=resp.text, retry_after=retry_after)

        data = resp.json()
        models_raw = data.get("models", [])
        seen_pages = set()
        while data.get("nextPageToken"):
            page = data["nextPageToken"]
            if not isinstance(page, str) or page in seen_pages or len(seen_pages) >= 1000:
                raise self.normalize_error(exception=httpx.RemoteProtocolError("Invalid or repeated Google models pagination cursor"))
            seen_pages.add(page)
            try:
                resp = await client.get(url, headers=headers, params={**params, "pageToken": page})
            except Exception as exc:
                raise self.normalize_error(exception=exc)
            if resp.status_code != 200:
                raise self.normalize_error(status_code=resp.status_code, response_body=resp.text)
            data = resp.json()
            if not isinstance(data, dict) or not isinstance(data.get("models", []), list):
                raise self.normalize_error(exception=httpx.RemoteProtocolError("Invalid Google models page"))
            models_raw.extend(data.get("models", []))
        discovered: List[DiscoveredModelData] = []
        seen_models = set()

        for m in models_raw:
            raw_name = m.get("name", "")  # e.g. "models/gemini-2.5-flash"
            model_id = raw_name.replace("models/", "")
            if not model_id or model_id in seen_models:
                continue
            seen_models.add(model_id)
            methods = m.get("supportedGenerationMethods", [])
            # Only include models capable of generating content
            if "generateContent" not in methods and "chat" not in methods:
                continue

            display_name = m.get("displayName") or model_id
            input_limit = m.get("inputTokenLimit")
            output_limit = m.get("outputTokenLimit")

            is_vision = any(term in model_id.lower() for term in ["flash", "pro", "vision", "gemini"])
            is_thinking = any(term in model_id.lower() for term in ["thinking", "reasoning", "2.5-pro", "3.", "gemma-4", "gemma4"])

            capabilities = {
                "chat": True,
                "streaming": True,
                "tools": True,
                "vision": is_vision,
                "audio_input": True if "gemini" in model_id.lower() else "unknown",
                "audio_output": "unknown",
                "embeddings": "embedContent" in methods,
                "structured_output": True,
                "reasoning": is_thinking,
            }

            discovered.append(
                DiscoveredModelData(
                    provider_model_id=model_id,
                    display_name=display_name,
                    capabilities=capabilities,
                    supported_endpoints=["/chat/completions", "/responses"],
                    context_length=input_limit,
                    max_output_tokens=output_limit,
                )
            )

        return discovered

    async def validate_credentials(
        self,
        base_url: str,
        api_key: str,
        extra_headers: Dict[str, Any],
        configuration: Dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: float = 15.0,
    ) -> Tuple[bool, str, int]:
        try:
            models = await self.list_models(
                base_url=base_url,
                api_key=api_key,
                extra_headers=extra_headers,
                configuration=configuration,
                proxy_url=proxy_url,
                timeout=timeout,
            )
            return True, f"Google AI Studio key verified! Discovered {len(models)} Gemini models.", len(models)
        except RouterException as re:
            return False, re.message, 0
        except Exception as e:
            return False, str(e), 0

    async def synthesize_speech(self, base_url, api_key, model_id, payload, extra_headers, configuration,
                                proxy_url=None, timeout=120):
        import base64
        import io
        import shutil
        import wave
        from urllib.parse import quote
        from app.core.errors import ErrorCategory
        from app.services.audio_service import SpeechAudio, SPEECH_MEDIA_TYPES, encode_speech, post_speech
        if (payload.response_format not in ('wav', 'pcm') or payload.speed != 1) and not shutil.which('ffmpeg'):
            raise RouterException('Google speech requires ffmpeg for this format or speed; use WAV/PCM at speed=1',
                                  ErrorCategory.INVALID_REQUEST)
        native = model_id.removeprefix('models/')
        part = {'text': payload.input}
        if payload.instructions:
            version = re.match(r'gemini-(\d+)\.(\d+)', native)
            if version and tuple(map(int, version.groups())) >= (3, 8):
                part['speechMetadata'] = {'style': payload.instructions}
            else:
                part['text'] = f'{payload.instructions}\n\nRead aloud only the following text:\n{payload.input}'
        body = {'contents': [{'role': 'user', 'parts': [part]}], 'generationConfig': {
            'responseModalities': ['AUDIO'], 'speechConfig': {'voiceConfig': {
                'prebuiltVoiceConfig': {'voiceName': payload.voice or 'Kore'}}}}}
        base = (base_url or 'https://generativelanguage.googleapis.com/v1beta').rstrip('/').removesuffix('/openai')
        if base == 'https://generativelanguage.googleapis.com':
            base += '/v1beta'
        headers = {**(extra_headers or {}), 'x-goog-api-key': api_key, 'Content-Type': 'application/json'}
        client = await http_client_manager.get_client(proxy_url=proxy_url, timeout=timeout)
        response = await post_speech(self, client, f'{base}/models/{quote(native, safe="")}:generateContent', headers=headers, body=body)
        usage = None
        try:
            data = response.json()
            metadata = data.get('usageMetadata') or {}
            usage = {}
            for source, target in (('promptTokenCount', 'prompt_tokens'), ('candidatesTokenCount', 'completion_tokens'),
                                   ('totalTokenCount', 'total_tokens')):
                count = metadata.get(source)
                if type(count) is int and count >= 0:
                    usage[target] = count
            for source, target in (('promptTokensDetails', 'prompt_tokens_details'),
                                   ('candidatesTokensDetails', 'completion_tokens_details')):
                details = {str(item['modality']).lower() + '_tokens': item['tokenCount']
                    for item in metadata.get(source, []) if isinstance(item, dict) and
                    item.get('modality') in ('TEXT', 'AUDIO') and type(item.get('tokenCount')) is int and item['tokenCount'] >= 0}
                if details:
                    usage[target] = details
            usage = usage or None
            candidate = data['candidates'][0]
            if candidate.get('finishReason') != 'STOP':
                raise ValueError('Speech generation did not finish successfully')
            pcm, rate = bytearray(), None
            for part in candidate['content']['parts']:
                inline = part.get('inlineData')
                if not inline:
                    continue
                mime = inline.get('mimeType', '').lower()
                chunk = base64.b64decode(inline['data'], validate=True)
                if mime.split(';')[0].strip() in ('audio/wav', 'audio/x-wav', 'audio/wave'):
                    with wave.open(io.BytesIO(chunk), 'rb') as wav:
                        if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getcomptype() != 'NONE':
                            raise ValueError('Unsupported speech WAV encoding')
                        chunk_rate, chunk = wav.getframerate(), wav.readframes(wav.getnframes())
                elif mime.split(';')[0].strip() in ('audio/l16', 'audio/pcm'):
                    match = re.search(r'(?:^|;)\s*rate=(\d+)', mime)
                    chunk_rate = int(match[1]) if match else 24000
                    if re.search(r'(?:^|;)\s*channels=(?!1(?:;|$))', mime):
                        raise ValueError('Only mono PCM speech is supported')
                else:
                    raise ValueError('Unsupported Google speech MIME type')
                if rate is not None and chunk_rate != rate:
                    raise ValueError('Inconsistent Google PCM sample rates')
                rate = chunk_rate
                pcm.extend(chunk)
            audio = await encode_speech(bytes(pcm), rate or 24000, payload)
            return SpeechAudio(audio, SPEECH_MEDIA_TYPES[payload.response_format], usage)
        except Exception as exc:
            raise RouterException('Google returned invalid, incomplete or unconvertible speech audio',
                ErrorCategory.UPSTREAM_5XX, replay_safe=False, raw_error={'speech_usage': usage}) from exc

    def _get_effective_base_url(self, base_url: str) -> str:
        if not base_url or base_url.strip() in ("https://generativelanguage.googleapis.com", "https://generativelanguage.googleapis.com/v1beta"):
            return "https://generativelanguage.googleapis.com/v1beta/openai"
        return base_url.rstrip("/")

    @staticmethod
    def _prepare_reasoning_request(model_id: str, request: ChatCompletionRequest) -> ChatCompletionRequest:
        # Gemini 3 Flash-Lite cannot disable thinking; use its lowest supported level.
        native = model_id.lower().removeprefix("google/").removeprefix("models/")
        effort = request.get_effective_reasoning_effort()
        if (re.fullmatch(r"gemini-3(?:\.\d+)?-flash-lite(?:-.*)?", native)
                and effort is not None and str(effort).strip().lower() in ("none", "off", "disabled")):
            return request.model_copy(update={"reasoning_effort": "minimal", "reasoning": None, "thinking": None})
        return request

    async def chat_completions(
        self,
        base_url: str,
        api_key: str,
        model_id: str,
        request: ChatCompletionRequest,
        extra_headers: Dict[str, Any],
        configuration: Dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: float = 60.0,
    ) -> ChatCompletionResponse:
        effective_base = self._get_effective_base_url(base_url)
        clean_model_id = model_id.replace("models/", "")
        return await self._openai_delegate.chat_completions(
            base_url=effective_base,
            api_key=api_key,
            model_id=clean_model_id,
            request=self._prepare_reasoning_request(clean_model_id, request),
            extra_headers=extra_headers,
            configuration={"chat_endpoint": "/chat/completions", "auth_type": "bearer"},
            proxy_url=proxy_url,
            timeout=timeout,
        )

    async def stream_chat(
        self,
        base_url: str,
        api_key: str,
        model_id: str,
        request: ChatCompletionRequest,
        extra_headers: Dict[str, Any],
        configuration: Dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: float = 60.0,
    ) -> AsyncGenerator[str, None]:
        effective_base = self._get_effective_base_url(base_url)
        clean_model_id = model_id.replace("models/", "")
        async for chunk in self._openai_delegate.stream_chat(
            base_url=effective_base,
            api_key=api_key,
            model_id=clean_model_id,
            request=self._prepare_reasoning_request(clean_model_id, request),
            extra_headers=extra_headers,
            configuration={"chat_endpoint": "/chat/completions", "auth_type": "bearer"},
            proxy_url=proxy_url,
            timeout=timeout,
        ):
            yield chunk
