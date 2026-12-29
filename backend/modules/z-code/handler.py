"""ZCode app-server: native model requests only, never an agent turn (see ../LICENSE.omniroute)."""
import asyncio
import io
import json
import os
from pathlib import Path
import shutil
import struct
import tempfile

from anyio import CancelScope

from app.cache.response_cache import ResponseCacheService
from app.core.errors import ErrorCategory, RouterException
from app.modules.base import BaseModuleAdapter
from app.modules.responses import invalid
from app.schemas.chat import ChatCompletionResponse
from modules._omniroute import catalog, model_id, varint
from modules.qoder.handler import stop_process
from modules.workbuddy.handler import _image

MODELS = catalog(__file__)
PROVIDERS = ("account:zai-individual-coding-plan", "builtin:zai-coding-plan")
MAX_FRAME = 32 * 1024 * 1024


API_BASE = "https://api.z.ai/api/anthropic/v1"
NATIVE_IDS = {k: m.display_name.split(" (")[0].replace(" ", "-") for k, m in MODELS.items()}
NATIVE_IDS["glm-5.3-max"] = "GLM-5.3"


def _private_profile(root, key):
    if not isinstance(key, str) or not 1 <= len(key) <= 512 or not key.isascii() or not key.isprintable() or " " in key:
        raise RouterException("ZCode: нужен API key Coding Plan", ErrorCategory.AUTH_ERROR)
    rule = {"providerId": "myairouter-zcode", "config": {
        "group": "standard-personal", "personalModelIds": list(dict.fromkeys(NATIVE_IDS.values())),
        "api": {"type": "anthropic-messages", "baseUrl": API_BASE}, "access": {"type": "api-key", "apiKey": key},
    }}
    config = {"providerConfigRules": {"providerRules": [rule]},
              "modelConfigRules": {"providerModelRules": [], "manualProviderModelRules": []}}
    path = root / ".zcode/v2/provider_config.json"
    path.parent.mkdir(parents=True, mode=0o700)
    path.touch(mode=0o600, exist_ok=False)
    path.write_text(json.dumps({"schemaVersion": 1, "config": config}))


def _command(env, private):
    server = Path.home() / ".zcode/server"
    if not private and (server / "node").is_file() and (server / "zcode-server.cjs").is_file():
        return [server / "node", server / "zcode-server.cjs"]
    cli = shutil.which("zcode")
    if not cli:
        raise RouterException("Не найден ZCode app-server", ErrorCategory.INVALID_REQUEST)
    # The Linux system launcher is Electron; its bundled CLI accepts explicit config paths.
    resources = Path(cli).resolve().parent / "resources"
    entry = resources / "glm/zcode.cjs"
    if entry.is_file():
        env["ZCODE_BUILTIN_PROVIDER_CONFIG_FILE"] = str(resources / "config/provider/zcode-builtin.json")
        env["ZCODE_PERSONAL_PROVIDER_CONFIG_FILE"] = str(Path(env["HOME"]) / ".zcode/v2/provider_config.json")
        return ["node", entry, "app-server", "--stdio"]
    return [cli, "app-server"]


def _encode(value):
    if isinstance(value, list):
        return b"\x04" + varint(len(value)) + b"".join(map(_encode, value))
    if isinstance(value, int):
        return b"\x06" + varint(value)
    if isinstance(value, str):
        data = value.encode()
        return b"\x01" + varint(len(data)) + data
    data = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
    return b"\x05" + varint(len(data)) + data


def _decode(buf, depth=0):
    if depth > 8:
        raise ValueError()
    kind = buf.read(1)[0]
    if kind == 0:
        return None
    value = 0
    for shift in range(0, 56, 7):
        byte = buf.read(1)[0]
        value |= (byte & 127) << shift
        if byte < 128:
            break
    else:
        raise ValueError()
    if kind == 6:
        return value
    if kind == 4 and value <= 65536:
        return [_decode(buf, depth + 1) for _ in range(value)]
    if kind not in (1, 2, 5) or value > MAX_FRAME:
        raise ValueError()
    raw = buf.read(value)
    if len(raw) != value:
        raise ValueError()
    return json.loads(raw) if kind == 5 else raw.decode() if kind == 1 else raw


def _failure(error):
    raw = json.dumps(error, ensure_ascii=False).lower()
    if "[1310][weekly/monthly limit exhausted" in raw or '"status": 429' in raw:
        raise RouterException("ZCode: исчерпан лимит", ErrorCategory.RATE_LIMIT)
    if any(code in raw for code in ("unauthorized", "not logged in", "不存在 provider", '"status": 401')):
        raise RouterException("ZCode: войдите в выбранный Coding Plan", ErrorCategory.AUTH_ERROR)
    raise RouterException("ZCode отклонил запрос модели", ErrorCategory.UPSTREAM_5XX, replay_safe=False)


async def _binary(proc, seq, channel=None, method=None, args=None):
    if seq:
        data = _encode([100, seq, channel, method]) + _encode(args)
        proc.stdin.write(struct.pack(">B8xI", 1, len(data)) + data)
        await proc.stdin.drain()
    while True:
        kind, length = struct.unpack(">B8xI", await proc.stdout.readexactly(13))
        if length > MAX_FRAME:
            raise ValueError()
        buf = io.BytesIO(await proc.stdout.readexactly(length))
        if kind != 1:
            continue
        header = _decode(buf)
        if not seq and header[0] == 200:
            return
        if header[0] in (201, 202, 203) and header[1] == seq:
            payload = _decode(buf)
            if header[0] != 201:
                _failure(payload)
            return payload


async def _line(proc, seq, method, params):
    data = json.dumps(dict(id=seq, method=method, params=params), ensure_ascii=False, allow_nan=False).encode()
    proc.stdin.write(data + b"\n")
    await proc.stdin.drain()
    while True:
        reply = json.loads(await proc.stdout.readline())
        if "method" in reply or reply.get("id") != seq:
            continue
        if "error" in reply:
            _failure(reply["error"])
        return reply["result"]


async def _run(proc, root, provider, timeout, model, body):
    # Desktop releases speak JSON lines; the standalone server uses framed IPC after hello.
    first = json.loads(await proc.stdout.readline())
    workspace = {"workspacePath": str(root), "workspaceIdentity": str(root)}
    selection = {"providerId": provider}
    if first.get("type") == "zcode-hello":
        ack = dict(type="zcode-hello-ack", version="omniroute", clientId=f"myairouter-{proc.pid}")
        proc.stdin.write(json.dumps(ack).encode() + b"\n")
        await proc.stdin.drain()
        await _binary(proc, 0)
        init = await _binary(proc, 1, "zcode-agent", "initialize", [workspace])
        if init.get("available") is not True:
            raise RouterException("ZCode: провайдер не подключён", ErrorCategory.AUTH_ERROR)
        for seq in range(2, 43):
            view = await _binary(proc, seq, "model-selection", "getView", [])
            entries = {m["modelId"].lower(): m for p in view["providers"] if p.get("providerId") == provider
                       for m in p.get("models", []) if m.get("config", {}).get("enabled") is not False}
            if entries:
                break
            await asyncio.sleep(0.25)
        if not entries:
            raise RouterException("ZCode: нет доступных моделей Coding Plan", ErrorCategory.AUTH_ERROR)
        if not model:
            return len(entries.keys() & MODELS.keys())
        if model == "glm-5.3-max" and model not in entries and "glm-5.3" in entries:
            entries[model] = entries["glm-5.3"]
        if model not in entries:
            raise RouterException("ZCode: модель недоступна для профиля", ErrorCategory.MODEL_NOT_FOUND)
        entry = entries[model]
        selection["modelId"] = entry["modelId"]
        specs = entry.get("config", {}).get("optionSpecs", {})
        levels = specs.get("reasoningLevel", {}).get("values", [])
        if levels:
            level = "max" if model.endswith("-max") else "high"
            selection["options"] = {"reasoningLevel": level if level in levels else levels[0]}
        maximum = specs.get("maxOutputTokens", {}).get("max")
        if isinstance(maximum, int) and maximum > 0:
            body["maxOutputTokens"] = min(maximum, body.get("maxOutputTokens", maximum))
        return await _binary(proc, seq + 1, "zcode-agent", "generateWorkspaceText", [
            dict(**workspace, selection=selection, **body, requestTimeoutMs=int(timeout * 1000))])
    if not first.get("method", "").startswith("startup/"):
        raise ValueError()
    await _line(proc, 1, "runtime/capabilities", {})
    if not model:
        # No credential probe without a paid generation on the JSONL runtime.
        return None
    if any(isinstance(m["content"], list) for m in body["messages"]):
        invalid("Установленная JSONL-версия ZCode поддерживает только текст")
    selection["modelId"] = NATIVE_IDS[model]
    body["maxOutputTokens"] = min(body.get("maxOutputTokens", 4096), MODELS[model].max_output_tokens, 128000)
    if model.startswith(("glm-5.3", "glm-5.2")):
        selection["options"] = {"reasoningLevel": "max" if model.endswith("-max") else "high"}
    workspace["workspaceKey"] = str(root)
    return await _line(proc, 2, "workspace/generateText", dict(workspace=workspace, selection=selection, **body))


def _request(request, model):
    if request.tool_choice not in (None, "auto", "none") or request.response_format not in (None, {"type": "text"}):
        invalid("ZCode: поддерживаются текст и tool_choice auto/none")
    body = dict(messages=[], tools=[], querySource="omniroute")
    limit = request.get_effective_max_tokens()
    if limit is not None:
        if limit <= 0:
            invalid("ZCode: неверный max_tokens")
        body["maxOutputTokens"] = limit
    names = {}
    images = 0
    for msg in request.messages:
        role = "system" if msg.role == "developer" else msg.role
        if role not in ("system", "assistant", "user", "tool"):
            invalid("ZCode: неверная роль")
        content = msg.content or ""
        if isinstance(content, list):
            parts = []
            for part in content:
                if part.get("type") in ("text", "input_text", "output_text") and isinstance(part.get("text"), str):
                    parts.append({"type": "text", "text": part["text"]})
                elif part.get("type") == "image_url" and role == "user" and MODELS[model].capabilities["vision"]:
                    images += 1
                    if images > 12:
                        invalid("ZCode: не более 12 изображений")
                    image = _image(part.get("image_url"))["source"]
                    parts.append(dict(type="image", mediaType=image["media_type"],
                                      dataUrl=f"data:{image['media_type']};base64,{image['data']}"))
                else:
                    invalid("ZCode: неподдерживаемый тип контента")
            content = parts if any(p["type"] == "image" for p in parts) else "".join(p["text"] for p in parts)
        item = dict(role=role, content=content)
        for call in msg.tool_calls or []:
            if role != "assistant" or not call.id or not call.function.name:
                invalid("ZCode: некорректный вызов функции")
            params = json.loads(call.function.arguments)
            if not isinstance(params, dict):
                invalid("ZCode: нужны аргументы в виде объекта")
            names[call.id] = call.function.name
            item.setdefault("toolCalls", []).append(dict(id=call.id, name=call.function.name, input=params))
        if role == "tool":
            name = msg.name or names.get(msg.tool_call_id)
            if not msg.tool_call_id or not name:
                invalid("ZCode: результат без соответствующего вызова")
            item.update(toolCallId=msg.tool_call_id, toolName=name)
        body["messages"].append(item)
    if request.tool_choice != "none":
        for tool in request.tools or []:
            fn = tool.get("function")
            if (tool.get("type") != "function" or not isinstance(fn, dict) or not isinstance(fn.get("name"), str)
                    or not fn["name"] or not isinstance(fn.get("parameters", {}), dict)):
                invalid("ZCode: нужны функции с именем и схемой параметров")
            body["tools"].append(dict(name=fn["name"], description=fn.get("description") or "",
                                      inputSchema=fn.get("parameters", {})))
    return body


class ZCode(BaseModuleAdapter):
    async def list_models(self, ctx):
        return list(MODELS.values())

    async def validate_credentials(self, ctx):
        try:
            count = await self._generate(ctx, None, None)
            if count is None:
                if ctx.credentials.get("provider_id") != "api_key" and not (Path.home() / ".zcode/v2/provider_config.json").is_file():
                    return False, "ZCode: нет локального профиля. Войдите в CLI или выберите отдельный ключ", 0
                return True, "ZCode CLI доступен. Авторизация проверяется при генерации", 0
            return bool(count), "OK" if count else "Нет доступных моделей", count
        except RouterException as exc:
            return False, exc.message, 0

    async def _generate(self, ctx, model, body):
        if ctx.proxy_url:
            invalid("ZCode app-server: нельзя гарантировать использование прокси профиля")
        provider = ctx.credentials.get("provider_id")
        private = provider == "api_key"
        if not private and provider not in PROVIDERS:
            invalid("Выберите локальный профиль ZCode Coding Plan")
        env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "TMPDIR", "XDG_CONFIG_HOME") if k in os.environ}
        try:
            with tempfile.TemporaryDirectory(prefix="zc-") as folder:
                root = Path(folder)
                if private:
                    _private_profile(root, ctx.credentials.get("api_key"))
                    env.update(HOME=folder, XDG_CONFIG_HOME=str(root / ".config"))
                    provider = "myairouter-zcode"
                command = _command(env, private)
                proc = await asyncio.create_subprocess_exec(*command, cwd=root, env=env, start_new_session=True,
                    stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                    limit=MAX_FRAME)
                try:
                    async with asyncio.timeout(ctx.timeout):
                        return await _run(proc, root, provider, ctx.timeout, model, body)
                finally:
                    with CancelScope(shield=True):
                        await stop_process(proc)
        except TimeoutError:
            raise RouterException("ZCode: тайм-аут", ErrorCategory.TIMEOUT, replay_safe=False) from None
        except (OSError, EOFError, ValueError, TypeError, AttributeError, IndexError, KeyError):
            raise RouterException("ZCode: ошибка app-server, проверьте CLI и вход в Coding Plan",
                                  ErrorCategory.UPSTREAM_5XX, replay_safe=False) from None

    async def chat_completions(self, request, ctx):
        model = model_id(request, ctx, "z-code").removeprefix("zcode/")
        if model not in MODELS:
            invalid("ZCode: неизвестная модель")
        try:
            body = _request(request, model)
            if len(json.dumps(body, ensure_ascii=False, allow_nan=False).encode()) > MAX_FRAME - 4096:
                invalid("ZCode: слишком большой запрос")
        except ValueError:
            invalid("ZCode: неверный JSON в запросе")
        result = await self._generate(ctx, model, body)
        try:
            calls = [dict(id=c["id"], type="function", function=dict(name=c["name"],
                     arguments=json.dumps(c.get("input", {}), ensure_ascii=False))) for c in result.get("toolCalls", [])]
            text = result.get("text") or ""
            if not isinstance(text, str) or not (calls or text) or result.get("finishReason") in ("error", "cancelled"):
                raise ValueError()
            finish = "length" if result.get("finishReason") in ("length", "max-tokens") else "stop"
            usage = None
            if u := result.get("usage"):
                inp, out = u.get("inputTokens", 0), u.get("outputTokens", 0)
                usage = dict(prompt_tokens=inp, completion_tokens=out, total_tokens=u.get("totalTokens", inp + out),
                             prompt_tokens_details={"cached_tokens": u.get("cacheReadTokens", 0)},
                             completion_tokens_details={"reasoning_tokens": u.get("reasoningTokens", 0)})
            msg = dict(role="assistant", content=text, tool_calls=calls or None)
            return ChatCompletionResponse(model=model, choices=[dict(message=msg, finish_reason="tool_calls" if calls else finish)],
                                          usage=usage)
        except (KeyError, TypeError, AttributeError, ValueError):
            raise RouterException("ZCode: некорректный ответ", ErrorCategory.UPSTREAM_5XX, replay_safe=False) from None

    async def stream_chat(self, request, ctx):
        # app-server returns a single completion, not token deltas.
        reply = await self.chat_completions(request, ctx)
        async for chunk in ResponseCacheService.synthesize_sse_stream(
            reply.model_dump(exclude_none=True), reply.id, (request.stream_options or {}).get("include_usage", False)
        ):
            yield chunk
