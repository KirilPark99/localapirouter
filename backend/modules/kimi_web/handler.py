import asyncio
import base64
import json
import time
import uuid
import struct
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from app.core.errors import normalize_upstream_error, RouterException, ErrorCategory
from app.modules.base import BaseModuleAdapter, ChatStreamAccumulator, ModuleExecutionContext, collect_chat_completion
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
)
from app.adapters.base import DiscoveredModelData
from modules import _muse_web as web
from modules._omniroute import catalog

BASE_URL = "https://www.kimi.ai"
CHAT_URL = f"{BASE_URL}/apiv2/kimi.gateway.chat.v1.ChatService/Chat"
REFRESH_URL = f"{BASE_URL}/api/auth/token/refresh"
ACCOUNT_URL = f"{BASE_URL}/api/user"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36"
)
MAX_FRAME_LEN = 8 * 1024 * 1024
REFRESH_WINDOW = 240


def _token_exp(token: str) -> Optional[float]:
    """Read JWT exp for refresh timing; the token is still validated by Kimi."""
    try:
        payload = token.split(".", 2)[1]
        payload += "=" * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(payload.encode("ascii")))
        exp = data.get("exp") if isinstance(data, dict) else None
        return float(exp) if isinstance(exp, (int, float)) and not isinstance(exp, bool) else None
    except Exception:
        return None


def frame_connect_message(json_obj: Dict[str, Any]) -> bytes:
    payload = json.dumps(json_obj).encode("utf-8")
    length = len(payload)
    return struct.pack(">BI", 0, length) + payload


def decode_connect_frame(buf: bytes, offset: int = 0) -> Tuple[int, Optional[int], Optional[Dict[str, Any]]]:
    if len(buf) < offset + 5:
        return 0, None, None
    flags, length = struct.unpack_from(">BI", buf, offset)
    if length > MAX_FRAME_LEN:
        return -1, None, None
    if len(buf) < offset + 5 + length:
        return 0, None, None
    payload = buf[offset + 5 : offset + 5 + length]
    msg = None
    if length > 0:
        try:
            msg = json.loads(payload.decode("utf-8"))
        except Exception:
            pass
    return 5 + length, flags, msg


def extract_delta(msg: Optional[Dict[str, Any]]) -> Optional[Tuple[str, str]]:
    """
    Extracts delta text and kind ('text' or 'think') from a Kimi Connect message.
    """
    if not msg:
        return None
    op = str(msg.get("op") or "")
    mask = str(msg.get("mask") or "")
    block = msg.get("block") or {}

    if op == "append":
        if mask == "block.text.content":
            text = str((block.get("text") or {}).get("content") or "")
            return ("text", text) if text else None
        if mask == "block.think.content":
            text = str((block.get("think") or {}).get("content") or "")
            return ("think", text) if text else None
        return None

    if op == "set":
        if mask == "block.text":
            text = str((block.get("text") or {}).get("content") or "")
            return ("text", text) if text else None
        if mask == "block.think":
            text = str((block.get("think") or {}).get("content") or "")
            return ("think", text) if text else None

    return None


def fold_messages(messages: List[ChatMessage]) -> Tuple[str, str]:
    system_parts = []
    convo_parts = []

    for m in messages:
        text = m.content if isinstance(m.content, str) else json.dumps(m.content)
        if not text:
            continue
        role = (m.role or "").lower()
        if role in ("system", "developer"):
            system_parts.append(text)
        elif role == "user":
            convo_parts.append(f"User: {text}" if convo_parts else text)
        elif role == "assistant":
            convo_parts.append(f"Assistant: {text}")

    prompt = "\n\n".join(convo_parts).strip()
    system_prompt = "\n\n".join(system_parts).strip()
    return prompt, system_prompt


class KimiWebAdapter(BaseModuleAdapter):
    """
    Adapter for Kimi Web Chat (www.kimi.ai).
    Uses Connect-RPC 5-byte unary stream framing.
    """

    def __init__(self):
        super().__init__()
        self._refresh_locks: Dict[str, asyncio.Lock] = {}
        self._profile_epochs: Dict[str, int] = {}
        self._token_cache: Dict[str, Dict[str, Any]] = {}

    async def close_profile(self, credential_id):
        key = str(credential_id)
        self._profile_epochs[key] = self._profile_epochs.get(key, 0) + 1
        self._token_cache.pop(key, None)

    def _token_values(self, ctx: ModuleExecutionContext) -> Tuple[str, str]:
        credentials = ctx.credentials
        access = str(
            credentials.get("access_token")
            or credentials.get("accessToken")
            or credentials.get("api_key")
            or credentials.get("token")
            or ""
        ).strip()
        refresh = str(credentials.get("refresh_token") or credentials.get("refreshToken") or "").strip()
        if access.startswith("{") and access.endswith("}"):
            try:
                parsed = json.loads(access)
                if isinstance(parsed, dict):
                    access = str(parsed.get("access_token") or parsed.get("token") or "").strip()
                    refresh = refresh or str(parsed.get("refresh_token") or "").strip()
            except ValueError:
                pass
        return access, refresh

    def _get_token(self, ctx: ModuleExecutionContext) -> str:
        return self._token_values(ctx)[0]

    @staticmethod
    def _update_credentials(ctx: ModuleExecutionContext, access: str, refresh: str) -> None:
        fields = {"access_token": access}
        if refresh:
            fields["refresh_token"] = refresh
        ctx.credentials.update(fields)

    def _build_headers(self, token: str) -> Dict[str, str]:
        headers = {
            "Content-Type": "application/connect+json",
            "Accept": "*/*",
            "User-Agent": USER_AGENT,
            "Origin": BASE_URL,
            "Referer": f"{BASE_URL}/",
            "connect-protocol-version": "1",
        }
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    @staticmethod
    def _json_headers(token: str) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/plain, */*",
            "Origin": BASE_URL,
            "Referer": f"{BASE_URL}/",
            "User-Agent": USER_AGENT,
        }

    async def _get_access_token(
        self,
        ctx: ModuleExecutionContext,
        client: Any,
        rejected: Optional[str] = None,
    ) -> str:
        access, refresh = self._token_values(ctx)
        credential_key = str(ctx.extra_config.get("credential_id") or refresh or access)
        reader = ctx.extra_config.get("read_credentials")
        epoch = self._profile_epochs.get(credential_key, 0)

        async def recover(failed_refresh: str) -> Optional[str]:
            """Adopt a winner's token after a refresh race; keep manual edits/account switches explicit."""
            if not reader:
                return None
            current = await reader()
            if not isinstance(current, dict):
                return None
            c_access, c_refresh = self._token_values(type("T", (), {"credentials": current})())
            if not c_access or (c_refresh and failed_refresh and c_refresh != failed_refresh and not c_refresh):
                return None
            # If refresh token rotated to a new valid value, it is a winner rotation, not a different account.
            if c_access == access or (rejected is not None and c_access == rejected):
                return None
            fields = {"access_token": c_access}
            if c_refresh:
                fields["refresh_token"] = c_refresh
            self._token_cache[credential_key] = {
                **fields, "source_token": c_refresh or c_access,
                "expires_at": _token_exp(c_access) or (time.time() + 900),
            }
            self._update_credentials(ctx, c_access, c_refresh)
            return c_access

        async with self._refresh_locks.setdefault(credential_key, asyncio.Lock()):
            if reader:
                current = await reader()
                if not isinstance(current, dict):
                    raise normalize_upstream_error(status_code=401, response_body="Kimi profile is no longer available")
                fresh_a, fresh_r = self._token_values(type("T", (), {"credentials": current})())
                if fresh_a or fresh_r:
                    access, refresh = fresh_a or access, fresh_r or refresh

            cached = self._token_cache.get(credential_key)
            source = refresh or access
            if cached and source not in (cached.get("source_token"), cached.get("refresh_token"), cached.get("access_token")):
                self._token_cache.pop(credential_key, None)
                cached = None
            if cached:
                if cached.get("access_token") and cached["access_token"] != rejected:
                    access = cached["access_token"]
                refresh = cached.get("refresh_token") or refresh
                if (access and access != rejected and
                        cached.get("expires_at", 0) > time.time() + REFRESH_WINDOW):
                    self._update_credentials(ctx, access, refresh)
                    return access
            expires = _token_exp(access) if access else None
            if access and rejected is None and (expires is None or expires > time.time() + REFRESH_WINDOW):
                return access
            if not refresh:
                if not access or rejected is not None:
                    raise normalize_upstream_error(status_code=401, response_body="Kimi access_token is missing or expired")
                return access

            resp = await client.get(REFRESH_URL, headers=self._json_headers(refresh), timeout=15.0)
            if resp.status_code != 200:
                err_code = ""
                try:
                    payload = resp.json()
                    if isinstance(payload, dict):
                        err_code = str(payload.get("error") or payload.get("code") or "")
                except Exception:
                    pass
                # Confirm refresh-token revocation once via fresh profile read.
                if resp.status_code in (400, 401, 403) and err_code in ("invalid_grant", "invalid_token", "unauthorized_client"):
                    winner = await recover(refresh)
                    if winner:
                        return winner
                    if epoch == self._profile_epochs.get(credential_key, 0):
                        raise normalize_upstream_error(status_code=401, response_body="Kimi token refresh rejected")
                    raise normalize_upstream_error(status_code=401, response_body="Kimi profile authorization changed during refresh")
                # Temporary upstream failure / network: never mark the credential INVALID.
                if epoch != self._profile_epochs.get(credential_key, 0):
                    raise normalize_upstream_error(status_code=503, response_body="Kimi profile changed during refresh")
                raise normalize_upstream_error(
                    status_code=resp.status_code if resp.status_code == 429 else (503 if resp.status_code >= 500 else 502),
                    response_body="Kimi token refresh temporarily failed",
                )
            try:
                data = resp.json()
            except ValueError:
                data = None
            new_access = data.get("access_token") if isinstance(data, dict) else None
            if not isinstance(new_access, str) or not new_access.strip():
                raise normalize_upstream_error(status_code=502, response_body="Kimi token refresh returned no access_token")
            new_access = new_access.strip()
            rotated = data.get("refresh_token") if isinstance(data, dict) else None
            new_refresh = rotated.strip() if isinstance(rotated, str) and rotated.strip() else refresh
            fields = {"access_token": new_access, "refresh_token": new_refresh}
            persist = ctx.extra_config.get("persist_credentials")
            if persist:
                try:
                    await persist(fields)
                except Exception:
                    self._token_cache.pop(credential_key, None)
                    winner = await recover(refresh)
                    if winner:
                        return winner
                    raise normalize_upstream_error(status_code=503, response_body="Kimi profile changed during refresh")
            self._token_cache[credential_key] = {
                **fields, "source_token": source or refresh,
                "expires_at": _token_exp(new_access) or (time.time() + 900),
            }
            self._update_credentials(ctx, new_access, new_refresh)
            return new_access

    async def validate_credentials(
        self,
        ctx: ModuleExecutionContext,
    ) -> Tuple[bool, str, int]:
        access, refresh = self._token_values(ctx)
        if not access and not refresh:
            return False, "Missing Kimi access_token", 0

        try:
            async with self.create_http_client(ctx) as client:
                token = await self._get_access_token(ctx, client)
                headers = self._json_headers(token)
                resp = await client.get(ACCOUNT_URL, headers=headers, timeout=15.0)
                if resp.status_code == 401 and refresh:
                    token = await self._get_access_token(ctx, client, rejected=token)
                    headers = self._json_headers(token)
                    resp = await client.get(ACCOUNT_URL, headers=headers, timeout=15.0)
                if resp.status_code in (401, 403):
                    return False, f"Authentication failed: HTTP {resp.status_code}", 0
                if resp.status_code != 200:
                    return False, f"Kimi returned HTTP {resp.status_code}", 0
                try:
                    user = resp.json()
                except ValueError:
                    user = None
                if not isinstance(user, dict) or not user.get("id"):
                    return False, "Kimi returned an invalid user response", 0
                models = await self.list_models(ctx)
                return True, "Kimi access_token is valid and active", len(models)
        except RouterException as exc:
            return False, exc.message, 0
        except Exception as exc:
            return False, f"Connection error: {str(exc)}", 0

    async def list_models(
        self,
        ctx: ModuleExecutionContext,
    ) -> List[DiscoveredModelData]:
        return list(catalog(__file__).values())

    async def chat_completions(
        self,
        request: ChatCompletionRequest,
        ctx: ModuleExecutionContext,
    ) -> ChatCompletionResponse:
        model = request.model or ctx.model_id or "kimi-k2.8"
        return await collect_chat_completion(self.stream_chat(request, ctx), model, require_complete=True)

    async def stream_chat(
        self,
        request: ChatCompletionRequest,
        ctx: ModuleExecutionContext,
    ) -> AsyncGenerator[str, None]:
        access, refresh = self._token_values(ctx)
        if not access and not refresh:
            raise RuntimeError("Missing Kimi access_token")

        model_name = request.model or ctx.model_id or "kimi-k2.8"
        clean_model = model_name
        if clean_model.startswith("kimi_web/"):
            clean_model = clean_model[9:]
        elif clean_model.startswith("kimi-web/"):
            clean_model = clean_model[9:]

        reasoning_effort = "REASONING_EFFORT_NONE"
        req_effort = getattr(request, "reasoning_effort", None)
        if "-thinking" in clean_model:
            reasoning_effort = "REASONING_EFFORT_LOW"
        elif req_effort:
            norm_effort = f"REASONING_EFFORT_{str(req_effort).upper()}"
            if norm_effort in ("REASONING_EFFORT_LOW", "REASONING_EFFORT_HIGH", "REASONING_EFFORT_MAX", "REASONING_EFFORT_NONE"):
                reasoning_effort = norm_effort
            else:
                reasoning_effort = "REASONING_EFFORT_LOW"

        tools, validate, nonce = await web.client_options(request, "Kimi")
        json_mode = bool(tools) or validate is not None
        if json_mode or any(m.tool_calls or m.role == "tool" for m in request.messages):
            turn = web.Turn(model_name)
            web._prompt(request, turn, None, tools, nonce, validate is not None, "Kimi")
            prompt, system_prompt = turn.prompt, ""
        else:
            prompt, system_prompt = fold_messages(request.messages)
        if not prompt:
            raise ValueError("Kimi Web requires a non-empty user message")

        options = {
            "thinking": True,
            "enable_plugin": False,
            "reasoning_effort": reasoning_effort,
        }
        if system_prompt:
            options["system_prompt"] = system_prompt

        req_body = {
            "chat_id": "",
            "scenario": "SCENARIO_K2D5",
            "tools": [],
            "message": {
                "id": "",
                "parent_id": "",
                "children_message_ids": [],
                "role": "user",
                "blocks": [{"id": "", "message_id": "", "text": {"content": prompt}}],
                "scenario": "SCENARIO_K2D5",
                "labels": [],
                "references": [],
                "is_goal": False,
            },
            "options": options,
            "project_id": "",
        }
        framed = frame_connect_message(req_body)

        base = dict(id=f"chatcmpl-kimi-{uuid.uuid4().hex[:12]}", object="chat.completion.chunk",
                    created=int(time.time()), model=model_name)

        def chunk(delta, finish=None, usage=None):
            data = dict(base, choices=[dict(index=0, delta=delta, finish_reason=finish)])
            if usage:
                data["usage"] = usage
            return f"data: {json.dumps(data)}\n\n"

        async with self.create_http_client(ctx) as client:
            token = await self._get_access_token(ctx, client)
            for auth_attempt in range(2):
                headers = self._build_headers(token)
                async with client.stream("POST", CHAT_URL, headers=headers, content=framed, timeout=ctx.timeout or 120.0) as resp:
                    if resp.status_code == 401 and auth_attempt == 0 and self._token_values(ctx)[1]:
                        await resp.aread()
                        token = await self._get_access_token(ctx, client, rejected=token)
                        continue
                    if resp.status_code != 200:
                        err_text = await resp.aread()
                        raise normalize_upstream_error(status_code=resp.status_code, response_body=err_text.decode("utf-8", errors="replace"))

                    buffer = bytearray()
                    role_emitted = False
                    reply = bytearray()

                    async for chunk_bytes in resp.aiter_bytes():
                        buffer.extend(chunk_bytes)

                        offset = 0
                        while offset < len(buffer):
                            consumed, flags, msg = decode_connect_frame(buffer, offset)
                            if consumed == -1:
                                raise RuntimeError("Kimi Connect frame exceeded max size")
                            if consumed == 0:
                                break
                            offset += consumed

                            if json_mode and (not isinstance(msg, dict) or flags not in (0, 2)):
                                raise RouterException("Kimi: invalid Connect frame", ErrorCategory.UPSTREAM_5XX, replay_safe=False)
                            if flags is not None and (flags & 0x02) != 0:
                                # End stream frame
                                if msg and msg.get("error"):
                                    err = msg["error"]
                                    code = err.get("code", "unknown")
                                    m_text = err.get("message", "upstream error")
                                    raise normalize_upstream_error(status_code=502, response_body=f"Kimi Connect EndStream error: {code}: {m_text}")
                                finish = "stop"
                                if json_mode:
                                    message = await asyncio.to_thread(web._json_reply, reply.decode(), request,
                                                                      tools, nonce, validate, "Kimi")
                                    delta = message.model_dump(exclude_none=True)
                                    if message.tool_calls:
                                        finish = "tool_calls"
                                        for i, call in enumerate(delta["tool_calls"]):
                                            call["index"] = i
                                    yield chunk(delta)
                                yield chunk({}, finish, msg.get("usage") if msg else None)
                                yield "data: [DONE]\n\n"
                                return

                            delta = extract_delta(msg)
                            if not delta:
                                continue
                            kind, text = delta
                            if json_mode:
                                # Never stream the private envelope or execute a partial call before EndStream.
                                if kind == "text":
                                    reply.extend(text.encode())
                                    if len(reply) > ChatStreamAccumulator.MAX_BYTES:
                                        raise RouterException("Kimi: reply too large", ErrorCategory.UPSTREAM_5XX, replay_safe=False)
                                continue
                            if not role_emitted:
                                role_emitted = True
                                yield chunk({"role": "assistant", "content": ""})
                            yield chunk({"reasoning_content" if kind == "think" else "content": text})

                        if offset > 0:
                            buffer = buffer[offset:]

                    raise normalize_upstream_error(status_code=502, response_body="Kimi Connect stream ended without EndStream or with incomplete frame")
