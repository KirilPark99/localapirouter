"""DuckDuckGo AI Chat (duck.ai) anonymous web adapter.

Protocol details follow OmniRoute 3.8.56's duckduckgo-web executor, adapted to
the local module runtime (sync urllib worker, proxy from ModuleExecutionContext).
"""
import asyncio
import base64
import hashlib
import json
import logging
import random
import re
import secrets
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional, Set, Tuple

from app.adapters.base import DiscoveredModelData
from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error, parse_retry_after
from app.modules.base import BaseModuleAdapter, ModuleExecutionContext, collect_chat_completion
from app.modules.responses import invalid
from app.schemas.chat import ChatCompletionRequest, ChatCompletionResponse, FunctionCall, ToolCall
from modules.workbuddy.handler import _client_tools

logger = logging.getLogger("app.modules.duckduckgo_web")

SOLVE_CJS_PATH = Path(__file__).parent / "solve.cjs"

DUCKDUCKGO_BASE = "https://duck.ai"
AUTH_TOKEN_URL = f"{DUCKDUCKGO_BASE}/duckchat/v1/auth/token"
COUNTRY_URL = f"{DUCKDUCKGO_BASE}/country.json"
STATUS_URL = f"{DUCKDUCKGO_BASE}/duckchat/v1/status"
CHAT_URL = f"{DUCKDUCKGO_BASE}/duckchat/v1/chat"
MODELS_URL = f"{DUCKDUCKGO_BASE}/duckchat/v1/models"
DEFAULT_FE_VERSION = "serp_20260424_180649_ET-0bdc33b2a02ebf8f235def65d887787f694720a1"
FE_VERSION_PATTERN = re.compile(r"serp_\d{8}_\d{6}_[A-Z]{2}-[0-9a-f]{20,40}")
DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36"
)

DEFAULT_MODEL = "gpt-5.4-mini"
MODEL_CACHE_TTL = 10 * 60
# ponytail: DuckDuckGo soft-blocks an IP for several minutes after 429; if the
# upstream omits Retry-After, wait 5 min instead of retrying into the block.
SOFT_BLOCK_RETRY_AFTER = 300.0

BASE_COOKIES = {
    "5": "1",
    "ah": "wt-wt",
    "dcs": "1",
    "dcm": "3",
    "isRecentChatOn": "1",
}

MODEL_ALIASES = {
    "gpt-4o-mini": "gpt-5.4-mini",
    "gpt-5-mini": "gpt-5.4-mini",
    "gpt-5.4-nano": "gpt-5.4-mini",
    "o3-mini": "gpt-5.4-mini",
    "claude-3-5-haiku-20241022": "claude-haiku-5-5",
    "claude-haiku-4-5": "claude-haiku-5-5",
    "mistral-small-24b-instruct-2501": "mistral-small-2603",
    "mistral-small-2501": "mistral-small-2603",
    "gpt-oss-120b": "tinfoil/gpt-oss-120b",
    "gemma4-31b": "tinfoil/gemma4-31b",
    "llama-3.3-70b-instruct": "gpt-5.4-mini",
    "llama-4-scout": "gpt-5.4-mini",
    "gpt-5.6-luna": "gpt-6-luna",
}

# Only free, anonymous models that require zero subscription/credentials.
STATIC_DEFAULT_MODELS: List[DiscoveredModelData] = [
    DiscoveredModelData(
        provider_model_id="gpt-6-luna",
        display_name="GPT-6 Luna (Everyday Use)",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True},
        context_length=128000,
        max_output_tokens=4096,
    ),
    DiscoveredModelData(
        provider_model_id="gpt-5.4-mini",
        display_name="GPT-5.4 mini",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True},
        context_length=128000,
        max_output_tokens=4096,
    ),
    DiscoveredModelData(
        provider_model_id="claude-haiku-5-5",
        display_name="Claude Haiku 5.5",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True},
        context_length=200000,
        max_output_tokens=4096,
    ),
    DiscoveredModelData(
        provider_model_id="mistral-small-2603",
        display_name="Mistral Small 4",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": False},
        context_length=128000,
        max_output_tokens=4096,
    ),
    DiscoveredModelData(
        provider_model_id="tinfoil/gpt-oss-120b",
        display_name="gpt-oss 120B",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True},
        context_length=128000,
        max_output_tokens=4096,
    ),
    DiscoveredModelData(
        provider_model_id="tinfoil/gemma4-31b",
        display_name="Gemma 4 31B",
        capabilities={"chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True},
        context_length=128000,
        max_output_tokens=4096,
    ),
]

REASONING_EFFORTS: Dict[str, Tuple[str, ...]] = {
    "gpt-6.1-terra": ("none", "low", "medium"),
    "gpt-6.2-sol": ("none", "low", "medium"),
    "gpt-6-luna": ("none", "low"),
    "gpt-5.4-mini": ("none", "low", "medium"),
    "claude-haiku-5-5": ("none", "low"),
    "claude-sonnet-5-5": ("none", "low"),
    "claude-opus-5-5": ("none", "low", "medium"),
    "mistral-small-2603": ("none",),
    "tinfoil/gpt-oss-120b": ("low",),
    "tinfoil/gemma4-31b": ("none", "low"),
}
DEFAULT_REASONING_EFFORT = {
    "claude-haiku-5-5": "low",
    "claude-sonnet-5-5": "low",
    "claude-opus-5-5": "low",
    "tinfoil/gpt-oss-120b": "low",
}

TOOL_BLOCK_RE = re.compile(r"<(tool|tool_call)(?:\s[^<>]*)?>([\s\S]*?)</\1>", re.IGNORECASE)

_DURABLE_JWK: Optional[Dict[str, Any]] = None
_DURABLE_JWK_LOCK = threading.Lock()


def _parse_cookie_header(raw: Any) -> Dict[str, str]:
    if not isinstance(raw, str):
        return {}
    raw = raw.strip()
    if raw.lower().startswith("cookie:"):
        raw = raw[7:].strip()
    result: Dict[str, str] = {}
    for part in raw.split(";"):
        name, sep, value = part.strip().partition("=")
        if sep and name and "\r" not in name and "\n" not in name:
            result[name.strip()] = value.strip()
    return result


def normalize_model(model_name: Optional[str]) -> str:
    if not model_name:
        return DEFAULT_MODEL
    clean = model_name.strip()
    if clean.startswith("duckduckgo_web/"):
        clean = clean[len("duckduckgo_web/"):]
    elif clean.startswith("duckduckgo-web/"):
        clean = clean[len("duckduckgo-web/"):]
    return MODEL_ALIASES.get(clean, clean)


def _reasoning_effort(model: str, request: ChatCompletionRequest) -> str:
    supported = REASONING_EFFORTS.get(model, ("none",))
    requested = (request.get_effective_reasoning_effort() or "").strip().lower()
    if requested in supported:
        return requested
    if requested == "minimal" and "low" in supported:
        return "low"
    if requested in ("high", "xhigh", "max"):
        for effort in ("medium", "low"):
            if effort in supported:
                return effort
    default = DEFAULT_REASONING_EFFORT.get(model, "none")
    return default if default in supported else ("none" if "none" in supported else supported[0])


def _b64url_uint(value: int) -> str:
    raw = value.to_bytes(max(1, (value.bit_length() + 7) // 8), "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _durable_public_jwk() -> Dict[str, Any]:
    global _DURABLE_JWK
    if _DURABLE_JWK is None:
        with _DURABLE_JWK_LOCK:
            if _DURABLE_JWK is None:
                from cryptography.hazmat.primitives.asymmetric import rsa

                private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
                numbers = private.public_key().public_numbers()
                _DURABLE_JWK = {
                    "kty": "RSA",
                    "n": _b64url_uint(numbers.n),
                    "e": _b64url_uint(numbers.e),
                    "alg": "RSA-OAEP-256",
                    "ext": True,
                    "key_ops": ["encrypt"],
                    "use": "enc",
                }
    return dict(_DURABLE_JWK)


def _make_fe_signals() -> str:
    start = int(time.time() * 1000) - 3000
    delta = 80 + random.randint(0, 100)
    events = [{"name": "onboarding_impression_1", "delta": delta}]
    delta += 120 + random.randint(0, 140)
    events.append({"name": "onboarding_impression_2", "delta": delta})
    delta += 200 + random.randint(0, 300)
    events.append({"name": "startNewChat", "delta": delta})
    for _ in range(6 + random.randint(0, 12)):
        delta += 40 + random.randint(0, 140)
        events.append({"name": "user_input", "delta": delta})
    delta += 120 + random.randint(0, 230)
    events.append({"name": "user_submit", "delta": delta})
    payload = {
        "start": start,
        "events": events,
        "end": max(delta + 20 + random.randint(0, 70), 3000),
    }
    return base64.b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()


def solve_challenge_sync(challenge_b64: str, user_agent: str = DEFAULT_USER_AGENT) -> str:
    res = subprocess.run(
        ["node", str(SOLVE_CJS_PATH), challenge_b64, user_agent],
        capture_output=True,
        text=True,
        timeout=10,
    )
    if res.returncode != 0:
        raise RuntimeError(f"Failed to solve DuckDuckGo challenge: {res.stderr.strip()}")
    return res.stdout.strip()


def build_opener(proxy_url: Optional[str] = None) -> urllib.request.OpenerDirector:
    handlers: List[Any] = []
    if proxy_url:
        handlers.append(urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url}))
    return urllib.request.build_opener(*handlers)


def _error_info(body: str) -> Tuple[str, str]:
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return "", ""
    if not isinstance(data, dict):
        return "", ""
    etype = data.get("type")
    override = data.get("overrideCode")
    return (etype if isinstance(etype, str) else "",
            override if isinstance(override, str) else "")


def _retry_after(headers: Any) -> Optional[float]:
    return parse_retry_after(headers.get('Retry-After')) if headers is not None else None


def _cooldown_after(retry_after: Optional[float]) -> float:
    return retry_after if retry_after and retry_after > 0 else SOFT_BLOCK_RETRY_AFTER


def _chat_error(status: int, body: str, retry_after: Optional[float] = None) -> RouterException:
    etype, override = _error_info(body)
    cooldown = _cooldown_after(retry_after)
    if etype == "ERR_MODEL_RESTRICTED" or body.strip() == "ERR_MODEL_RESTRICTED":
        return RouterException(
            "DuckDuckGo: выбранная модель требует DuckDuckGo Pro",
            ErrorCategory.MODEL_NOT_FOUND, reason="MODEL_RESTRICTED", scope="model",
            status_code=403, upstream_status=status,
        )
    if etype == "ERR_BN_LIMIT":
        return RouterException(
            f"DuckDuckGo AI Chat: IP/сессия ограничены анти-ботом (ERR_BN_LIMIT{': ' + override if override else ''}). "
            "Повторите позже или смените прокси.",
            ErrorCategory.RATE_LIMIT,
            status_code=429,
            upstream_status=status,
            retry_after=cooldown,
        )
    if etype == "ERR_CHALLENGE":
        return RouterException(
            f"DuckDuckGo AI Chat: anti-bot challenge не принят (ERR_CHALLENGE{': ' + override if override else ''})",
            ErrorCategory.UPSTREAM_5XX, reason="CHALLENGE_REQUIRED", replay_safe=False,
            status_code=502, upstream_status=status,
        )
    if status == 429:
        return RouterException(
            "DuckDuckGo временно ограничил частоту запросов (HTTP 429).",
            ErrorCategory.RATE_LIMIT,
            status_code=429,
            upstream_status=status,
            retry_after=cooldown,
        )
    return normalize_upstream_error(status_code=status, response_body=body, retry_after=retry_after)


def _parse_live_models(data: Any, has_cookie: bool) -> Tuple[List[DiscoveredModelData], Set[str]]:
    if not isinstance(data, dict) or not isinstance(data.get("models"), list):
        return [], set()
    result: List[DiscoveredModelData] = []
    ids: Set[str] = set()
    for raw in data["models"]:
        if not isinstance(raw, dict):
            continue
        model_id = raw.get("id")
        if not isinstance(model_id, str) or not model_id:
            continue
        tiers = [t for t in (raw.get("accessTier") or []) if isinstance(t, str)]
        is_free = bool(raw.get("entityHasAccess")) or "free" in tiers
        if not has_cookie and not is_free:
            continue
        ids.add(model_id)
        raw_name = raw.get("name")
        name = raw_name if isinstance(raw_name, str) and raw_name else model_id
        display = name if is_free else f"{name} ({'/'.join(tiers)})"
        efforts = [e for e in (raw.get("supportedReasoningEffort") or []) if isinstance(e, str)]
        result.append(
            DiscoveredModelData(
                provider_model_id=model_id,
                display_name=display,
                capabilities={
                    "chat": True,
                    "streaming": True,
                    "vision": False,
                    "tools": True,
                    "reasoning": bool(efforts),
                },
                context_length=200000 if "claude" in model_id else 128000,
                max_output_tokens=4096,
            )
        )
    return result, ids


def _client_tools_for_ddg(request: ChatCompletionRequest) -> Dict[str, Any]:
    try:
        return _client_tools(request)
    except RouterException as exc:
        raise RouterException(
            exc.message.replace("CodeBuddy:", "DuckDuckGo AI Chat:"),
            exc.category,
            status_code=exc.status_code,
        ) from None


def _tool_prompt(tools: Dict[str, Any], nonce: str, request: ChatCompletionRequest) -> str:
    rules = [
        "The client application provides tools beyond your built-in ones. They are NOT in your native "
        "tool registry; they are invoked via a plain-text protocol: the client parses your reply and "
        "executes the tool on the user machine. Treat these client tools as fully available to you; "
        "never claim they are unavailable. To invoke one, reply with a single line containing a <tool> block",
        f'with JSON that includes the secret binding "_nonce": "{nonce}":',
        f'<tool>{{"name": "<tool_name>", "arguments": {{ ... }}, "_nonce": "{nonce}"}}</tool>',
        "These client tools ARE available to you in this conversation. If the user asks you to inspect, "
        "create, edit, or verify files or call a listed function, you MUST invoke the relevant client tool "
        "before answering. Do not claim that the tools are unavailable and do not describe steps instead "
        "of invoking them.",
        "Use a tool ONLY when the request genuinely needs workspace action or the listed function. For "
        "greetings, small talk, thanks, or any question you can answer from your own knowledge, reply "
        "directly with the answer and NO <tool> block; calling a tool there is a protocol violation.",
    ]
    if request.parallel_tool_calls is False:
        rules.append("Return at most one tool call.")
    if request.tool_choice == "required":
        rules.append("At least one tool call is required in this reply.")
    rules.extend(["", "Available tools:"])
    for name, fn in tools.items():
        description = str(fn.get("description") or "").strip()
        if len(description) > 1000:
            description = description[:997] + "..."
        try:
            parameters = json.dumps(fn.get("parameters", {}), ensure_ascii=False, separators=(",", ":"))
        except (TypeError, ValueError, RecursionError):
            parameters = ""
        line = f"- {name}" + (f": {description}" if description else "")
        if parameters and parameters != "{}":
            line += f"\n  parameters: {parameters}"
        rules.append(line)
    return "\n".join(rules)


def _tool_reminder(tools: Dict[str, Any]) -> str:
    names = ", ".join(tools)
    return ("\n\n[Client protocol reminder: the client-tool contract in the system instructions is active "
            f"in this conversation. These client tools ARE available via the <tool> block protocol: {names}.]")


def _tool_name(name: str, tools: Dict[str, Any]) -> Optional[str]:
    if name in tools:
        return name
    normalized = re.sub(r"[^a-z0-9]", "", name.lower())
    matches = [tool for tool in tools if re.sub(r"[^a-z0-9]", "", tool.lower()) == normalized]
    return matches[0] if len(matches) == 1 else None


def _parse_tool_calls(text: str, tools: Dict[str, Any], nonce: str,
                      request: ChatCompletionRequest) -> Tuple[str, List[ToolCall]]:
    if not tools or ("<tool>" not in text and "<tool_call" not in text):
        return text, []
    calls: List[ToolCall] = []
    ranges: List[Tuple[int, int]] = []
    for match in TOOL_BLOCK_RE.finditer(text):
        try:
            obj = json.loads(match.group(2).strip())
        except (ValueError, TypeError):
            continue
        if not isinstance(obj, dict):
            continue
        raw_name = obj.get("name")
        if not isinstance(raw_name, str):
            continue
        name = _tool_name(raw_name, tools)
        if not name:
            continue
        supplied_nonce = obj.get("_nonce")
        if not nonce or supplied_nonce != nonce:
            continue
        args = obj.get("arguments", {})
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except (ValueError, TypeError):
                continue
        if not isinstance(args, dict):
            continue
        calls.append(ToolCall(function=FunctionCall(
            name=name, arguments=json.dumps(args, ensure_ascii=False, separators=(",", ":")))))
        ranges.append((match.start(), match.end()))
    if not calls:
        return text, []
    if request.parallel_tool_calls is False and len(calls) > 1:
        return text, []
    chunks = []
    position = 0
    for start, end in ranges:
        chunks.append(text[position:start])
        position = end
    chunks.append(text[position:])
    return "".join(chunks).strip(), calls


class DuckDuckGoWebAdapter(BaseModuleAdapter):
    """Adapter for DuckDuckGo AI Chat (duck.ai)."""

    def __init__(self):
        self._lock = threading.RLock()
        self._cookies: Dict[str, Dict[str, str]] = {}
        self._warmed: Set[str] = set()
        self._pending_vqd: Dict[str, str] = {}
        self._models_cache: Dict[Any, Tuple[float, Tuple[List[DiscoveredModelData], Set[str]]]] = {}
        self._fe_version = DEFAULT_FE_VERSION

    def _profile_key(self, ctx: ModuleExecutionContext) -> str:
        credential_id = ctx.extra_config.get("credential_id")
        if credential_id is not None:
            return f"credential:{credential_id}"
        cookie = ctx.credentials.get("cookie") or ""
        if isinstance(cookie, str) and cookie:
            return "cookie:" + hashlib.sha256(cookie.encode()).hexdigest()[:16]
        return "anonymous"

    async def close_profile(self, credential_id):
        key = f"credential:{credential_id}"
        with self._lock:
            self._cookies.pop(key, None)
            self._warmed.discard(key)
            self._pending_vqd.pop(key, None)
            for cache_key in [k for k in self._models_cache if k[0] == key]:
                self._models_cache.pop(cache_key, None)

    async def close(self):
        with self._lock:
            self._cookies.clear()
            self._warmed.clear()
            self._pending_vqd.clear()
            self._models_cache.clear()

    def _cookie_jar(self, ctx: ModuleExecutionContext) -> Dict[str, str]:
        key = self._profile_key(ctx)
        with self._lock:
            jar = self._cookies.get(key)
            if jar is None:
                jar = dict(BASE_COOKIES)
                jar.update(_parse_cookie_header(ctx.credentials.get("cookie")))
                self._cookies[key] = jar
            return jar

    def _remember_cookies(self, ctx: ModuleExecutionContext, headers: Any) -> None:
        try:
            values = headers.get_all("Set-Cookie") or []
        except Exception:
            return
        for raw in values:
            pair = str(raw).split(";", 1)[0].strip()
            name, sep, value = pair.partition("=")
            if sep and name:
                with self._lock:
                    self._cookie_jar(ctx)[name.strip()] = value.strip()

    def _request_headers(self, ctx: ModuleExecutionContext, extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
        headers = {
            "Accept": "*/*",
            "Accept-Language": "en-US,en;q=0.9",
            "Cache-Control": "no-cache",
            "Origin": DUCKDUCKGO_BASE,
            "Pragma": "no-cache",
            "Referer": DUCKDUCKGO_BASE + "/",
            "Priority": "u=1, i",
            "Sec-Ch-Ua": '"Chromium";v="149", "Not-A.Brand";v="24", "Google Chrome";v="149"',
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"Linux"',
            "Sec-Fetch-Dest": "empty",
            "Sec-Fetch-Mode": "cors",
            "Sec-Fetch-Site": "same-origin",
            "User-Agent": DEFAULT_USER_AGENT,
        }
        with self._lock:
            jar = self._cookie_jar(ctx)
            if jar:
                headers["Cookie"] = "; ".join(f"{key}={value}" for key, value in jar.items())
        if extra:
            headers.update(extra)
        return headers

    def _fe_version_value(self) -> str:
        with self._lock:
            return self._fe_version

    def _remember_challenge(self, ctx: ModuleExecutionContext, headers: Any) -> None:
        try:
            value = headers.get("x-vqd-hash-1")
        except Exception:
            return
        if value:
            with self._lock:
                self._pending_vqd[self._profile_key(ctx)] = value

    def _reset_session(self, ctx: ModuleExecutionContext) -> None:
        key = self._profile_key(ctx)
        with self._lock:
            self._pending_vqd.pop(key, None)
            self._cookies.pop(key, None)
            self._warmed.discard(key)

    def _clear_pending(self, ctx: ModuleExecutionContext) -> None:
        with self._lock:
            self._pending_vqd.pop(self._profile_key(ctx), None)

    def _warm_session_sync(self, ctx: ModuleExecutionContext) -> None:
        key = self._profile_key(ctx)
        with self._lock:
            if key in self._warmed:
                return
            self._warmed.add(key)
        opener = build_opener(ctx.proxy_url)
        timeout = min(8.0, ctx.timeout or 8.0)

        def fetch(url: str, extra: Dict[str, str], read_html: bool = False) -> Optional[str]:
            try:
                request = urllib.request.Request(url, headers=self._request_headers(ctx, extra))
                with opener.open(request, timeout=timeout) as response:
                    self._remember_cookies(ctx, getattr(response, "headers", None))
                    if read_html:
                        return response.read(2_000_000).decode("utf-8", "replace")
                    try:
                        response.read(65536)
                    except Exception:
                        pass
            except Exception as exc:
                logger.debug("DuckDuckGo warm request failed for %s: %s", url, type(exc).__name__)
            return None

        html = fetch(
            DUCKDUCKGO_BASE + "/",
            {
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Sec-Fetch-Dest": "document",
                "Sec-Fetch-Mode": "navigate",
                "Sec-Fetch-Site": "none",
                "Upgrade-Insecure-Requests": "1",
            },
            read_html=True,
        )
        if html:
            match = FE_VERSION_PATTERN.search(html)
            if match:
                with self._lock:
                    self._fe_version = match.group(0)
        fetch(COUNTRY_URL, {"Accept": "*/*"})
        fetch(AUTH_TOKEN_URL, {"Accept": "*/*"})
        fetch(
            DUCKDUCKGO_BASE + "/?q=DuckDuckGo+AI+Chat&ia=chat&duckai=1",
            {
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Origin": DUCKDUCKGO_BASE,
                "Referer": DUCKDUCKGO_BASE + "/",
                "Sec-Fetch-Dest": "document",
                "Sec-Fetch-Mode": "navigate",
                "Sec-Fetch-Site": "none",
                "Upgrade-Insecure-Requests": "1",
            },
        )

    def _fetch_live_catalog_sync(
        self, ctx: ModuleExecutionContext
    ) -> Optional[Tuple[List[DiscoveredModelData], Set[str]]]:
        has_cookie = bool(ctx.credentials.get("cookie"))
        cache_key = (self._profile_key(ctx), has_cookie)
        now = time.monotonic()
        with self._lock:
            cached = self._models_cache.get(cache_key)
            if cached and cached[0] > now:
                return cached[1]
        try:
            opener = build_opener(ctx.proxy_url)
            request = urllib.request.Request(
                MODELS_URL,
                headers=self._request_headers(ctx, {"Accept": "application/json"}),
            )
            with opener.open(request, timeout=10) as response:
                if response.status != 200:
                    return None
                self._remember_cookies(ctx, getattr(response, "headers", None))
                data = json.loads(response.read().decode("utf-8"))
            parsed = _parse_live_models(data, has_cookie)
            if not parsed[1]:
                return None
            with self._lock:
                self._models_cache[cache_key] = (now + MODEL_CACHE_TTL, parsed)
            return parsed
        except Exception as exc:
            logger.debug("Failed to query live DuckDuckGo models endpoint: %s", exc)
            return None

    def _fetch_status_sync(
        self, opener: urllib.request.OpenerDirector, ctx: ModuleExecutionContext
    ) -> Tuple[int, Optional[str], Optional[str]]:
        request = urllib.request.Request(
            STATUS_URL,
            headers=self._request_headers(ctx, {
                "Accept": "*/*",
                "Cache-Control": "no-store",
                "x-vqd-accept": "1",
            }),
        )
        try:
            response = opener.open(request, timeout=15)
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            retry_after = _retry_after(getattr(exc, "headers", None))
            try:
                exc.close()
            except Exception:
                pass
            if exc.code == 429:
                raise RouterException(
                    "DuckDuckGo временно ограничил частоту запросов (HTTP 429).",
                    upstream_status=429, stage="auth",
                    category=ErrorCategory.RATE_LIMIT,
                    status_code=429,
                    retry_after=_cooldown_after(retry_after),
                ) from None
            raise normalize_upstream_error(status_code=exc.code, response_body=body, retry_after=retry_after)
        with response:
            resp_headers = getattr(response, "headers", None)
            self._remember_cookies(ctx, resp_headers)
            status = getattr(response, "status", 200)
            vqd4 = resp_headers.get("x-vqd-4") if resp_headers is not None else None
            vqd_hash1 = resp_headers.get("x-vqd-hash-1") if resp_headers is not None else None
            try:
                response.read(1024)
            except Exception:
                pass
            return status, vqd4, vqd_hash1

    def _acquire_auth_headers_sync(
        self,
        ctx: ModuleExecutionContext,
        cookie: Optional[str] = None,
    ) -> Dict[str, str]:
        # cookie is kept in the signature for backward compatibility; the jar
        # was already seeded from ctx.credentials.
        key = self._profile_key(ctx)
        with self._lock:
            pending = self._pending_vqd.pop(key, None)
        if pending:
            try:
                return {"x-vqd-hash-1": solve_challenge_sync(pending, DEFAULT_USER_AGENT)}
            except Exception as exc:
                logger.debug("Failed to solve pending DuckDuckGo challenge: %s", exc)
        opener = build_opener(ctx.proxy_url)
        _, vqd4, vqd_hash1 = self._fetch_status_sync(opener, ctx)
        if vqd_hash1:
            try:
                result: Dict[str, str] = {}
                if vqd4:
                    result["x-vqd-4"] = vqd4
                result["x-vqd-hash-1"] = solve_challenge_sync(vqd_hash1, DEFAULT_USER_AGENT)
                return result
            except Exception as exc:
                logger.debug("Failed to solve DuckDuckGo challenge, retrying status once: %s", exc)
                _, vqd4b, vqd_hash1b = self._fetch_status_sync(opener, ctx)
                if vqd_hash1b:
                    try:
                        result = {}
                        if vqd4b:
                            result["x-vqd-4"] = vqd4b
                        result["x-vqd-hash-1"] = solve_challenge_sync(vqd_hash1b, DEFAULT_USER_AGENT)
                        return result
                    except Exception as retry_exc:
                        logger.debug("DuckDuckGo challenge retry failed: %s", retry_exc)
                if vqd4b:
                    return {"x-vqd-4": vqd4b}
                raise RouterException(
                    "DuckDuckGo AI Chat: не удалось решить anti-bot challenge",
                    ErrorCategory.UPSTREAM_5XX,
                    status_code=503,
                ) from None
        if vqd4:
            return {"x-vqd-4": vqd4}
        raise RouterException(
            "DuckDuckGo AI Chat: сервер не выдал VQD/challenge",
            ErrorCategory.UPSTREAM_5XX,
            status_code=503,
        )

    def _message_text(self, content: Any) -> str:
        if content is None:
            return ""
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            parts = []
            for part in content:
                if not isinstance(part, dict):
                    invalid("DuckDuckGo AI Chat: неверный формат вложения")
                if part.get("type") in ("text", "input_text", "output_text") and isinstance(part.get("text"), str):
                    parts.append(part["text"])
                else:
                    invalid("DuckDuckGo AI Chat: изображения и другие вложения не поддерживаются")
            return "\n".join(parts)
        invalid("DuckDuckGo AI Chat: неверный формат сообщения")
        return ""

    def _build_payload(self, request: ChatCompletionRequest, model: str,
                       tools: Optional[Dict[str, Any]] = None,
                       nonce: Optional[str] = None) -> Dict[str, Any]:
        system_prompts: List[str] = []
        conversation_messages: List[Dict[str, str]] = []
        for message in request.messages:
            role = "system" if message.role == "developer" else message.role
            text = self._message_text(message.content)
            if role == "system":
                if text:
                    system_prompts.append(text)
                continue
            if role == "assistant":
                if message.tool_calls:
                    payload = {"tool_calls": [call.model_dump(exclude_none=True) for call in message.tool_calls]}
                    text = (text + "\n" if text else "") + json.dumps(payload, ensure_ascii=False)
                if text:
                    conversation_messages.append({"role": "assistant", "content": text})
                continue
            if role == "user":
                if text:
                    conversation_messages.append({"role": "user", "content": text})
                continue
            if role in ("tool", "function"):
                conversation_messages.append({
                    "role": "user",
                    "content": "[Tool result]\n" + json.dumps(
                        {"tool_call_id": message.tool_call_id, "result": text},
                        ensure_ascii=False,
                    ),
                })
                continue
            if text:
                conversation_messages.append({"role": "user", "content": text})

        if tools and nonce:
            system_prompts.append(_tool_prompt(tools, nonce, request))
            reminder = _tool_reminder(tools)
            for index in range(len(conversation_messages) - 1, -1, -1):
                if (conversation_messages[index]["role"] == "user"
                        and not conversation_messages[index]["content"].startswith("[Tool result]")):
                    conversation_messages[index]["content"] += reminder
                    break

        if system_prompts:
            combined_system = "\n\n".join(system_prompts)
            if conversation_messages:
                first = conversation_messages[0]
                if first["role"] == "user":
                    first["content"] = (
                        f"[System Instructions]\n{combined_system}\n\n[User Message]\n{first['content']}"
                    )
                else:
                    conversation_messages.insert(0, {
                        "role": "user",
                        "content": f"[System Instructions]\n{combined_system}",
                    })
            else:
                conversation_messages.append({
                    "role": "user",
                    "content": f"[System Instructions]\n{combined_system}",
                })
        if not conversation_messages:
            conversation_messages = [{"role": "user", "content": "Hello"}]

        return {
            "model": model,
            "messages": conversation_messages,
            "metadata": {
                "toolChoice": {
                    "NewsSearch": False,
                    "VideosSearch": False,
                    "LocalSearch": False,
                    "WeatherForecast": False,
                },
            },
            "canUseTools": True,
            "reasoningEffort": _reasoning_effort(model, request),
            "canUseApproxLocation": None,
            "canDelegateImageGeneration": None,
            "durableStream": {
                "messageId": str(uuid.uuid4()),
                "conversationId": str(uuid.uuid4()),
                "publicKey": _durable_public_jwk(),
            },
        }

    async def validate_credentials(self, ctx: ModuleExecutionContext) -> Tuple[bool, str, int]:
        def check() -> bool:
            opener = build_opener(ctx.proxy_url)
            request = urllib.request.Request(
                STATUS_URL,
                headers=self._request_headers(ctx, {
                    "Accept": "*/*",
                    "Cache-Control": "no-store",
                    "x-vqd-accept": "1",
                }),
            )
            with opener.open(request, timeout=15) as response:
                self._remember_cookies(ctx, getattr(response, "headers", None))
                headers = response.headers
                return response.status == 200 and (
                    bool(headers.get("x-vqd-4")) or bool(headers.get("x-vqd-hash-1"))
                )

        try:
            ok = await asyncio.to_thread(check)
            if ok:
                models = await self.list_models(ctx)
                return True, "DuckDuckGo AI Chat is operational (VQD acquired)", len(models)
            return False, "Failed to acquire VQD token from DuckDuckGo", 0
        except Exception as exc:
            return False, f"Connection failed: {exc}", 0

    async def list_models(self, ctx: ModuleExecutionContext) -> List[DiscoveredModelData]:
        live = await asyncio.to_thread(self._fetch_live_catalog_sync, ctx)
        if live and live[0]:
            return live[0]
        return list(STATIC_DEFAULT_MODELS)

    async def _resolve_model(self, requested: Optional[str], ctx: ModuleExecutionContext) -> str:
        clean = normalize_model(requested)
        live = await asyncio.to_thread(self._fetch_live_catalog_sync, ctx)
        if live and live[1]:
            ids = live[1]
            if clean in ids:
                return clean
            aliased = MODEL_ALIASES.get(clean, clean)
            if aliased in ids:
                return aliased
            raise RouterException("Model absent from DuckDuckGo catalog", ErrorCategory.MODEL_NOT_FOUND, stage="catalog")
        return clean

    async def chat_completions(self, request: ChatCompletionRequest, ctx: ModuleExecutionContext) -> ChatCompletionResponse:
        model = await self._resolve_model(request.model or ctx.model_id, ctx)
        return await collect_chat_completion(self.stream_chat(request, ctx), model, require_complete=True)

    async def stream_chat(self, request: ChatCompletionRequest, ctx: ModuleExecutionContext) -> AsyncGenerator[str, None]:
        model = await self._resolve_model(request.model or ctx.model_id, ctx)
        tools = _client_tools_for_ddg(request)
        nonce = secrets.token_hex(12) if tools else None
        payload = self._build_payload(request, model, tools or None, nonce)

        queue: asyncio.Queue = asyncio.Queue(maxsize=64)
        loop = asyncio.get_running_loop()
        stop = threading.Event()
        active_response: List[Any] = []
        req_id = f"chatcmpl-ddg-{uuid.uuid4().hex[:12]}"
        created_ts = int(time.time())

        def deliver(item):
            # Bounded backpressure; callbacks mutate asyncio.Queue only on its loop.
            while not stop.is_set():
                acknowledged = threading.Event()
                accepted = []

                def put():
                    try:
                        if not stop.is_set():
                            queue.put_nowait(item)
                            accepted.append(True)
                    except asyncio.QueueFull:
                        pass
                    finally:
                        acknowledged.set()

                try:
                    loop.call_soon_threadsafe(put)
                except RuntimeError:
                    return
                while not acknowledged.wait(.05):
                    if stop.is_set():
                        return
                if accepted:
                    return
                stop.wait(.01)

        def _worker():
            try:
                opener = build_opener(ctx.proxy_url)
                self._warm_session_sync(ctx)
                if stop.is_set():
                    return
                auth_headers = self._acquire_auth_headers_sync(ctx, ctx.credentials.get("cookie"))
                if stop.is_set():
                    return
                data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

                def send(headers: Dict[str, str]):
                    extra = {
                        "Content-Type": "application/json",
                        "Accept": "text/event-stream",
                        "x-ddg-journey-id": uuid.uuid4().hex,
                        "x-fe-signals": _make_fe_signals(),
                        "x-fe-version": self._fe_version_value(),
                        **headers,
                    }
                    request_obj = urllib.request.Request(
                        CHAT_URL,
                        data=data_bytes,
                        headers=self._request_headers(ctx, extra),
                        method="POST",
                    )
                    object.__setattr__(request, '_upstream_submission_started', True)
                    return opener.open(request_obj, timeout=ctx.timeout or 60)

                response = None
                for attempt in range(2):
                    if stop.is_set():
                        return
                    try:
                        response = send(auth_headers)
                        break
                    except urllib.error.HTTPError as exc:
                        body = exc.read().decode("utf-8", errors="replace")
                        retry_after = _retry_after(getattr(exc, "headers", None))
                        try:
                            exc.close()
                        except Exception:
                            pass
                        etype, _ = _error_info(body)
                        if exc.code in (401, 403, 418, 429):
                            object.__setattr__(request, '_upstream_submission_started', False)
                        retryable = attempt == 0 and exc.code in (401, 403, 418) and etype == 'ERR_CHALLENGE'
                        if retryable:
                            self._clear_pending(ctx)
                            auth_headers = self._acquire_auth_headers_sync(ctx, ctx.credentials.get("cookie"))
                            continue
                        if exc.code == 429 or etype in ("ERR_BN_LIMIT", "ERR_CHALLENGE"):
                            self._reset_session(ctx)
                        raise _chat_error(exc.code, body, retry_after)
                if response is None:
                    raise RouterException(
                        "DuckDuckGo AI Chat: не удалось отправить запрос",
                        ErrorCategory.UPSTREAM_5XX,
                        status_code=502,
                    )
                response_headers = getattr(response, "headers", None)
                self._remember_cookies(ctx, response_headers)
                self._remember_challenge(ctx, response_headers)
                active_response.append(response)
                if stop.is_set():
                    response.close()
                    return
                terminal = False
                saw_content = False
                with response:
                    try:
                        content_type = str(response_headers.get("Content-Type") or "") if response_headers is not None else ""
                    except Exception:
                        content_type = ""
                    if content_type and "text/event-stream" not in content_type.lower():
                        body = ""
                        try:
                            body = response.read(200_000).decode("utf-8", errors="replace")
                        except Exception:
                            pass
                        self._reset_session(ctx)
                        status_code = getattr(response, "status", 200) or 200
                        retry_after = _retry_after(response_headers)
                        etype, _ = _error_info(body)
                        if status_code >= 400 or etype in ("ERR_MODEL_RESTRICTED", "ERR_BN_LIMIT", "ERR_CHALLENGE"):
                            raise _chat_error(status_code, body, retry_after)
                        raise RouterException(
                            "DuckDuckGo returned a non-SSE response", ErrorCategory.UPSTREAM_5XX,
                            upstream_status=status_code, reason='UNEXPECTED_RESPONSE',
                            stage='response_validation', replay_safe=False,
                        )
                    for line_bytes in response:
                        if stop.is_set():
                            return
                        line = line_bytes.decode("utf-8", errors="replace").strip()
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            terminal = True
                            break
                        try:
                            data = json.loads(raw)
                        except (ValueError, TypeError):
                            data = None
                        if not isinstance(data, dict):
                            raise RouterException('Invalid DuckDuckGo event', ErrorCategory.UPSTREAM_5XX,
                                                  upstream_status=response.status, reason='UNEXPECTED_RESPONSE',
                                                  stage='stream', replay_safe=False)
                        if data.get("error") or str(data.get("type") or "").startswith("ERR_"):
                            raw_data = json.dumps(data, ensure_ascii=False)
                            self._reset_session(ctx)
                            etype, _ = _error_info(raw_data)
                            if etype:
                                raise _chat_error(
                                    getattr(response, "status", 200) or 200,
                                    raw_data,
                                    _retry_after(response_headers),
                                )
                            raise normalize_upstream_error(response_body=data)
                        content = data.get("message") or data.get("content") or ""
                        if isinstance(content, str) and content:
                            saw_content |= bool(content.strip())
                            deliver(content)
                if not stop.is_set() and not (terminal and saw_content):
                    self._reset_session(ctx)
                    raise RouterException(
                        'DuckDuckGo stream incomplete' if saw_content else 'Empty DuckDuckGo stream',
                        ErrorCategory.UPSTREAM_5XX, upstream_status=getattr(response, 'status', None),
                        reason='STREAM_TRUNCATED' if saw_content else 'UNEXPECTED_RESPONSE',
                        stage='stream', replay_safe=False,
                    )
            except Exception as exc:
                error = exc if isinstance(exc, RouterException) else normalize_upstream_error(exception=exc)
                if getattr(request, '_upstream_submission_started', False):
                    error.replay_safe = False
                deliver(error)
            finally:
                deliver(None)

        worker = loop.run_in_executor(None, _worker)

        def chunk(delta: Dict[str, Any], finish: Optional[str] = None) -> str:
            return "data: " + json.dumps({
                "id": req_id,
                "object": "chat.completion.chunk",
                "created": created_ts,
                "model": model,
                "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
            }, ensure_ascii=False) + "\n\n"

        try:
            if not tools:
                while True:
                    item = await queue.get()
                    if item is None:
                        break
                    if isinstance(item, Exception):
                        raise item
                    yield chunk({"content": item})
                yield chunk({}, "stop")
                yield "data: [DONE]\n\n"
                return

            # ponytail: buffer tool turns to parse complete <tool> blocks; stream
            # chunks directly if tool latency ever matters more than parsing.
            parts: List[str] = []
            while True:
                item = await queue.get()
                if item is None:
                    break
                if isinstance(item, Exception):
                    raise item
                parts.append(item)
            text = "".join(parts)
            content, calls = _parse_tool_calls(text, tools, nonce or "", request)
            if re.search(r'<tool(?:_call)?(?:[>\s]|$)', content, re.I):
                raise RouterException('Invalid or incomplete DuckDuckGo tool call', ErrorCategory.UPSTREAM_5XX,
                                      reason='STREAM_TRUNCATED', stage='tool_validation', replay_safe=False)
            if calls:
                if content:
                    yield chunk({"content": content})
                for index, call in enumerate(calls):
                    yield chunk({
                        "tool_calls": [{
                            "index": index,
                            "id": call.id,
                            "type": "function",
                            "function": {
                                "name": call.function.name,
                                "arguments": call.function.arguments,
                            },
                        }],
                    })
                yield chunk({}, "tool_calls")
            else:
                if content:
                    yield chunk({"content": content})
                yield chunk({}, "stop")
            yield "data: [DONE]\n\n"
        finally:
            stop.set()
            if active_response:
                active_response[0].close()
            # A blocked connect is bounded by HTTP timeout; never hang cancellation.
            try:
                await asyncio.wait_for(asyncio.shield(worker), .5)
            except (TimeoutError, asyncio.CancelledError):
                pass
