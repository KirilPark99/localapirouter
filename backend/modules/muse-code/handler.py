"""Meta Muse Code · Responses API (OmniRoute, see ../LICENSE.omniroute)."""
import json
import re
import secrets
import time
import uuid
from contextlib import aclosing

import httpx

from app.adapters.base import DiscoveredModelData
from app.core.errors import ErrorCategory, RouterException
from app.core.http_client import http_client_manager
from app.modules.base import BaseModuleAdapter, collect_chat_completion
from app.modules.responses import invalid, messages_to_input, responses_to_chat, tool_options
from modules._omniroute import catalog, check_status, model_id

API = "https://api.meta.ai"
MODELS = catalog(__file__)
RESERVED = {"read_file", "write_file", "edit_file", "apply_patch", "bash", "shell", "search", "web_search"}


def _key(value):
    if not isinstance(value, str) or not re.fullmatch(r"[!-~]{1,8192}", value.strip()):
        raise RouterException("Muse Code: нужен API key или dca: токен", ErrorCategory.AUTH_ERROR)
    return value.strip()


async def _headers(client, ctx):
    token = _key(ctx.credentials.get("api_key") or ctx.credentials.get("access_token"))
    if token.startswith("dca:"):
        response = await client.post(API + "/muse-code/key", follow_redirects=False,
                                     headers={"Authorization": f"Bearer {token}", "User-Agent": "muse-code/1.0.2"},
                                     json={"dca_token": token})
        check_status(response, "Muse Code")
        data = response.json()
        token = _key(data.get("api_key") or data.get("apiKey"))
    # UUIDv7 for the session, thread and root, as in the Muse client.
    bits = (time.time_ns() // 1_000_000 << 80) | (7 << 76) | (secrets.randbits(12) << 64) | (2 << 62) | secrets.randbits(62)
    session = str(uuid.UUID(int=bits))
    return {"Authorization": f"Bearer {token}", "X-Client-Id": "tbh:exec",
            "User-Agent": "muse-build/1.4.28 (non-interactive; linux-x86_64; build 6e0a20b82fdab9e08ea5fa21cb894d1ef1d7e14c)",
            "X-Tbh-Session-Id": session, "X-Meta-Ai-Gateway-Session-Id": session,
            "X-Tbh-Thread-Id": session, "X-Tbh-Root-Session-Id": session, "X-Tbh-Agent-Role": "main",
            "traceparent": f"00-{secrets.token_hex(16)}-{secrets.token_hex(8)}-01"}


def _payload(request, model):
    try:
        options = tool_options(request.model_copy(update={"temperature": None, "top_p": None}))
        items = messages_to_input(request.messages)
    except (KeyError, TypeError, AttributeError):
        invalid("Muse Code: неверные сообщения или инструменты")
    if "max_output_tokens" in options:
        if options["max_output_tokens"] < 1:
            invalid("Muse Code: max_tokens должен быть положительным")
        options["max_output_tokens"] = max(512, options["max_output_tokens"])
    if options.get("reasoning", {}).get("effort") in ("auto", "none", "off"):
        options.pop("reasoning")
    for key in ("temperature", "top_p"):
        if getattr(request, key) is not None:
            options[key] = getattr(request, key)
    targets = [*options.get("tools", []), *(i for i in items if i.get("type") == "function_call")]
    if isinstance(options.get("tool_choice"), dict):
        targets.append(options["tool_choice"])
    names = [t["name"] for t in targets]
    if any(not isinstance(n, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", n) for n in names):
        invalid("Muse Code: некорректное имя функции")
    aliases = {}
    for name in RESERVED.intersection(names):
        alias = "omniroute_" + name
        while alias in names:
            alias += "_"
        aliases[name] = alias
    for target in targets:
        target["name"] = aliases.get(target["name"], target["name"])
    return ({"model": model, "input": items, "stream": True, "store": False,
             "prompt_cache_retention": "24h", **options}, {v: k for k, v in aliases.items()})


class MuseCode(BaseModuleAdapter):
    async def list_models(self, ctx):
        if not ctx.credentials:
            return list(MODELS.values())
        async with await http_client_manager.get_client(ctx.proxy_url, ctx.timeout) as client:
            headers = await _headers(client, ctx)
            response = await client.get(API + "/v1/models", headers=headers, follow_redirects=False)
            check_status(response, "Muse Code")
            data = response.json()
            if not isinstance(data, dict) or not isinstance(data.get("data"), list):
                raise RouterException("Muse Code: неверный каталог моделей", ErrorCategory.UPSTREAM_5XX)
            models = {}
            for item in data["data"]:
                key = item.get("id") if isinstance(item, dict) else None
                if not isinstance(key, str) or not re.fullmatch(r"[\w.-]{1,160}", key):
                    raise RouterException("Muse Code: неверный идентификатор модели", ErrorCategory.UPSTREAM_5XX)
                if not key.startswith("muse-image-"):
                    models[key] = MODELS.get(key) or DiscoveredModelData(provider_model_id=key, display_name=key)
            return list(models.values())

    async def validate_credentials(self, ctx):
        try:
            _key(ctx.credentials.get("api_key") or ctx.credentials.get("access_token"))
            models = await self.list_models(ctx)
            return bool(models), "OK" if models else "Muse Code: нет доступных моделей", len(models)
        except RouterException as exc:
            return False, exc.message, 0
        except (httpx.HTTPError, ValueError, AttributeError):
            return False, "Muse Code: каталог недоступен", 0

    async def chat_completions(self, request, ctx):
        return await collect_chat_completion(self.stream_chat(request, ctx), model_id(request, ctx, "muse-code"), True)

    async def stream_chat(self, request, ctx):
        model = model_id(request, ctx, "muse-code")
        body, aliases = _payload(request, model)
        submitted = False
        try:
            async with await http_client_manager.get_client(ctx.proxy_url, ctx.timeout) as client:
                headers = await _headers(client, ctx)
                headers["Accept"] = "text/event-stream"
                async with client.stream("POST", API + "/v1/responses", headers=headers, json=body,
                                         follow_redirects=False) as response:
                    check_status(response, "Muse Code")
                    submitted = True
                    source = responses_to_chat(response.aiter_lines(), model, f"chatcmpl-{uuid.uuid4().hex}", int(time.time()))
                    async with aclosing(source):
                        async for chunk in source:
                            if aliases and '"tool_calls"' in chunk:
                                data = json.loads(chunk[5:])
                                for call in data["choices"][0]["delta"].get("tool_calls", []):
                                    fn = call["function"]
                                    if fn.get("name") in aliases:
                                        fn["name"] = aliases[fn["name"]]
                                chunk = f"data: {json.dumps(data, ensure_ascii=False)}\n\n"
                            yield chunk
        except RouterException as exc:
            if submitted:
                raise RouterException("Muse Code: ошибка потока Responses", exc.category, exc.status_code,
                                      replay_safe=False) from None
            raise
        except (httpx.TimeoutException, TimeoutError):
            raise RouterException("Muse Code: тайм-аут", ErrorCategory.TIMEOUT, replay_safe=False) from None
        except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
            raise RouterException("Muse Code: ошибка протокола", ErrorCategory.UPSTREAM_5XX, replay_safe=False) from None
