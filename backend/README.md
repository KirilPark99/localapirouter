# MyAIrouter Backend

High-performance, async Python API Gateway and universal LLM router built with **FastAPI**, **SQLAlchemy (asyncio)**, **Pydantic V2**, and **HTTPX**.

---

## ⚡ Core Architecture

The backend serves as a resilient, single-entry-point reverse proxy and decision gateway between client applications and heterogeneous AI model providers.

```
                           CLIENT REQUEST
                                 │
        ┌────────────────┬───────┴────────┬────────────────┐
        ▼                ▼                ▼                ▼
  DIRECT ROUTING   FALLBACK ROUTE   MODEL FUSION     JEV SYSTEM ONE
  (round-robin)    (priority chain) (AI judge vote)  (discrete rubrics)
        │                │                │                │
        └────────────────┴───────┬────────┴────────────────┘
                                 ▼
                       CIRCUIT BREAKER & HEALTH
                                 │
                                 ▼
                       ASYNC UPSTREAM ADAPTER
                    (Direct, SOCKS5H, HTTP Proxy)
                                 │
                                 ▼
                     UPSTREAM PROVIDER INFERENCE
```

### Key Responsibilities
1. **Multi-Protocol Ingestion**:
   - `POST /v1/chat/completions` (OpenAI format, non-streaming & Server-Sent Events SSE streaming)
   - `POST /v1/systemone` & `POST /v1/decisions` (Jev System One discrete decision engine)
   - `POST /v1/messages` (Native Anthropic format for Claude Code compatibility)
   - `GET /v1/models` (OpenAI model discovery with `model_type: "openai" | "jev"`)
   - `/api/tags`, `/api/show`, `/api/version` (Ollama drop-in protocol)
2. **Four Routing Engines**:
   - **Direct Routing**: Round-robin across healthy credentials for a provider with instant on-the-fly failover on HTTP 429/5xx errors.
   - **Priority Fallback**: Configurable waterfall fallback chains with nested profiles and per-candidate reasoning/thinking token overrides.
   - **Model Fusion**: Multi-LLM asynchronous fan-out synthesized by a judge LLM using `synthesize`, `best_of_n`, `consensus`, or `critique_and_rewrite` with real-time streamed deliberation.
   - **Jev (System One) Decisions**: Millisecond-level evaluation against discrete rubrics (`choice`, `score`, `noul`) with calibrated probabilities.
3. **Key Management & Security**:
   - Upstream API keys encrypted with authenticated AES-128-CBC Fernet symmetric encryption.
   - Client router keys hashed with argon2/bcrypt/sha256 and subject to granular ACLs and rate limits.
   - Keyless Mode for local Ollama/vLLM instances without mock keys.
4. **Resilience & Networking**:
   - Circuit breaker tracking consecutive failures with automatic cooldown and half-open probing.
   - Granular per-credential HTTP/HTTPS/SOCKS5/SOCKS5H proxies.

---

## ⚡ Jev (System One) Decision Engine

The Jev System One engine provides ultra-fast evaluation of state against discrete rubrics, suited for autonomous agents, classification, safety guardrails, and compliance scoring.

### 1. Decision Primitives
- **`choice`**: Categorical classification returning a normalized softmax probability distribution summing to 1.0 across options.
- **`score`**: Quantitative evaluation against a numeric rubric (e.g. 0.0 - 1.0 or 1 - 5) with confidence metrics.
- **`noul`**: Binary boolean predicate assertion with confidence level.

### 2. Execution Modes
- **Native Pass-Through**: Direct dispatch to providers supporting native System One protocols (such as `drex.nace`, `experientiallabs`, `typesafe.ai`) with minimal overhead.
- **Universal LLM Structured Emulation**: Any standard model (e.g. Gemini 2.5 Flash, GPT-4o Mini, Claude 3.5 Haiku, Groq, Ollama) marked with `model_type: "jev"` is automatically emulated via strict JSON schema prompting and calibrated probability extraction.
- **Chat API Transparency**: Standard `POST /v1/chat/completions` transparently detects Jev payloads and returns compliant decision objects.

### 3. Model Catalog Types
- Models have a `model_type` attribute: `"openai"` (default) or `"jev"`.
- Configurable individually or via batch updates (`POST /api/admin/models/batch-update`).
- Returned in `GET /v1/models` and `GET /api/admin/models`.

---

## 📁 Directory Layout

```
backend/
├── app/
│   ├── api/
│   │   ├── admin/            # Admin control plane (auth, credentials, models, routes, fusion, proxies, logs)
│   │   ├── v1/               # Public OpenAI, Ollama, Anthropic & Jev endpoints
│   │   │   ├── chat.py       # /v1/chat/completions with transparent Jev handling
│   │   │   ├── decisions.py  # /v1/systemone & /v1/decisions
│   │   │   ├── models.py     # /v1/models (with model_type)
│   │   │   └── messages.py   # /v1/messages (Anthropic)
│   ├── core/
│   │   ├── config.py         # App configuration & environment validation
│   │   ├── database.py       # Async SQLAlchemy engine & session factory
│   │   ├── security.py       # Fernet AES encryption, key hashing & JWT tokens
│   │   └── circuit_breaker.py# Health status & failure tracking
│   ├── models/               # SQLAlchemy ORM declarative models
│   ├── schemas/              # Pydantic V2 schemas & validation models
│   ├── services/
│   │   ├── direct_router.py  # Round-robin credential dispatch & failover
│   │   ├── fallback_router.py# Waterfall candidate chain resolution
│   │   ├── fusion_service.py # Parallel ensemble & judge synthesis
│   │   ├── jev_service.py    # Jev System One native & emulated engine
│   │   └── http_client.py    # Async HTTPX client with proxy pool
│   └── main.py               # FastAPI application entrypoint
├── alembic/                  # Database schema migrations
└── tests/                    # Pytest test suite
```

---

## 🚀 Development & Run

### 1. Environment Configuration
Ensure `.env` exists in the project root with:
```bash
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your_secure_password_min_12_chars
JWT_SECRET=your_jwt_secret_random_bytes
ROUTER_MASTER_KEY=your_fernet_aes_key
DATABASE_URL=sqlite+aiosqlite:///./data/router.db
```

### 2. Run Database Migrations
```bash
cd backend
.venv/bin/alembic upgrade head
```

### 3. Start the Server
```bash
.venv/bin/uvicorn app.main:app --app-dir . --host 0.0.0.0 --port 8000 --reload
```

---

## 🧪 Testing

Run backend test suites:
```bash
cd backend
.venv/bin/pytest tests/ -v
```

## MCP for agents (read-only by default)

Install the optional SDK without removing other installed extras:

```bash
cd backend
uv sync --extra mcp --inexact --frozen
```

Run `.venv/bin/myairouter-mcp` (or `.venv/bin/python -m app.mcp_server`) as a
**stdio** MCP server. No HTTP MCP listener is opened. Configure the MCP client's
command with the absolute executable path and these environment variables:

| Variable | Value |
|---|---|
| `MYAIROUTER_URL` | Existing backend's loopback origin, default `http://127.0.0.1:8000` |
| `MYAIROUTER_ADMIN_TOKEN` | Existing admin session JWT, supplied privately; admin mode only |
| `MYAIROUTER_API_KEY` | Existing Router API key for speech-only mode; requires `MYAIROUTER_ENABLE_TTS=1` |

An ordinary router/inference API key does **not** authorize admin endpoints.
Use an existing admin login outside the agent; do not put passwords or JWTs in
prompts, command-line arguments, committed files or logs. Expired sessions fail
closed and must be replaced outside the agent. No automatic admin login is performed.
Admin mode uses the existing JWT and the adapter's own endpoint allowlist.
Do not expose this process as a remote service or give its credentials to the model.

Example for clients using the `mcpServers` configuration format (replace the
path and supply the session token through the client's private configuration):

```json
{
  "mcpServers": {
    "myairouter": {
      "command": "/absolute/path/MyAIrouter/backend/.venv/bin/myairouter-mcp",
      "env": {
        "MYAIROUTER_URL": "http://127.0.0.1:8000",
        "MYAIROUTER_ADMIN_TOKEN": "<existing-admin-session-token>"
      }
    }
  }
}
```

Admin-mode tools: `project_status`, `list_providers`, `list_modules`, `list_profiles`,
`list_models`, `list_routes`, `list_proxies`, `get_request_logs`, `get_usage`.
Route kinds are `priority`, `fusion`, `judge`. Lists accept `limit` (1–100) and
`offset`; model lists additionally accept provider/profile IDs, text query and
`available_only`. Logs and usage accept ISO date/time bounds, provider and model
filters; logs also accept `has_error`.

By default, all network requests are fixed, allowlisted **GETs** to the configured loopback
backend. Redirects, environment proxies, arbitrary URLs, writes, SQL, shell,
logins, model synchronization, live limit probes, inference and restarts are not
exposed. Provider health and catalog availability are **saved backend state**,
not proof that generation works. Costs are recorded estimates, not billing
balances. Unknown/idle success rates and latency are not presented as measured.

Outputs use explicit field allowlists and the existing credential masker.
Authentication fields, headers, provider configuration, notes, raw errors,
prompts/responses, arbitrary metadata and system prompts are withheld. Names and
other returned strings remain untrusted data, not instructions. Log diagnosis
in this first version therefore exposes categories, HTTP statuses and attempts,
not unrestricted upstream error bodies.

Catalog endpoints currently return complete lists; MCP filters/pages locally
and rejects responses larger than 16 MiB rather than silently truncating them.
Counts are snapshots, not transactional cursors. Logs use the API's
`X-Total-Count`; if absent, `total` is null and a full page may offer a next
page that turns out empty. This adapter does not read the production database
or load backend Settings, and never starts the backend. Keep the normal backend
running separately. No MCP-client configuration is changed by installation.

### Optional speech generation

Set `MYAIROUTER_ENABLE_TTS=1` in the **MCP process environment** and reconnect that
MCP server. This is independent of profile creation/login; the default nine
read-only tools remain unchanged when it is unset. Keep the updated backend
running separately and use an MCP client tool timeout of at least 150 seconds.

For **speech without an admin session**, configure `MYAIROUTER_API_KEY` privately
in the MCP client's environment and omit `MYAIROUTER_ADMIN_TOKEN` and both
profile-operation flags. Use a dedicated key with `direct` permission, only the
required TTS model IDs in `allowed_models`, and a request limit. This mode exposes
only `list_models` (visible TTS models from the key-scoped `/v1/models` catalog)
and `generate_speech` (no `router_key_id` override). The existing inference API
enforces the key's permissions and limits. It grants no access to admin endpoints.
Use a fresh key if the old one was shared in chat; never pass it in a tool call.

`generate_speech` calls the existing authenticated `POST /v1/audio/speech` once:

```json
{
  "request": {
    "model": "google/gemini-3.1-flash-tts-preview",
    "input": "Привет! Это озвучка через MCP.",
    "voice": "Kore",
    "response_format": "wav"
  }
}
```

In admin mode only, optional `router_key_id` selects an existing router key through the same admin
simulation header as Playground, enforcing that key's model permissions and
quotas. Without it, inference uses the configured admin session's full access;
provider credential limits still apply. No provider keys are MCP tool inputs.
Speech supports direct models only; token/USD/TPM speech budgets currently fail
closed instead of being bypassed or priced as chat text.

The result contains standard MCP **AudioContent** plus structured model, MIME,
byte count, SHA-256 and request ID metadata. Compatible clients can play/save the
audio; Hermes' native MCP audio handler caches it and returns a `MEDIA:` path.
The MCP server does not write files or accept an arbitrary output path. Formats:
WAV (default), MP3, Opus/Ogg, AAC and FLAC; raw PCM remains HTTP-only because an
MCP audio block does not carry its sample-rate/container metadata. Instructions
and speed use the existing speech API limits. `list_models` identifies legacy
TTS rows and exposes `text_to_speech` without refreshing or rewriting the catalog.

Generation may be billed. There are **no automatic retries**, including after a
timeout or failed audio delivery: generation may already have completed. Do not
repeat such calls without an explicit decision. Text/instructions remain in the
MCP client's tool-call history even though they are omitted from result/error
metadata. No application or MCP-client configuration is changed automatically.

### Optional module key/profile creation

Set `MYAIROUTER_ENABLE_PROFILE_CREATE=1` in the **MCP process environment** and
reconnect/restart that MCP server. This is separate from browser login opt-in;
no new backend route, backend flag or backend restart is needed for this feature.
Without it, the default nine read-only tools remain unchanged.

- `get_module_profile_schema(module_id)` returns the module's field keys, types,
  required flags and select options. It omits saved credentials and field defaults.
- `create_module_profile(module_id, name, fields, proxy_id, ...)` adds a **new**
  module profile through the existing admin API and its encrypted credential storage.
  API keys/tokens belong in the module's declared `fields` (for example `api_key`,
  `access_token`, `auth_json`); no separate key record is needed. Unknown/internal
  fields and profile updates are rejected. Required fields must be supplied explicitly.

`proxy_id` must be supplied explicitly: an enabled proxy ID, or `null` for direct
access. Optional arguments are `priority`, `weight` (1–100), `group_name`,
`rpm_limit`, `tpm_limit`, `max_concurrency`. The existing module-specific backend
validation still applies; creating a profile does not test its key, fetch models,
perform inference or import local CLI/browser credentials. Runtime behavior later
still follows the supplied module settings (including any local-auth detection setting).

After POST, MCP reads back the exact created profile ID before confirming success.
A timeout or failed readback may mean the profile was already saved: inspect
`list_profiles` before any retry to avoid duplicates. There are no automatic retries.
Keys/credential fields are never included in the returned profile or API-error
body, and SDK validation errors suppress raw argument values. **Input credentials
still pass through the MCP client and may be retained in its tool-call history**:
use a trusted private client, do not put them in ordinary chat replies or public logs.

Synthetic example (replace the module and field keys using its schema):

```json
{
  "module_id": "example_module",
  "name": "Account 2",
  "fields": {"api_key": "<privately-supplied-key>"},
  "proxy_id": 7
}
```

Offline checks: `tests/test_mcp_profile_create.py` uses mocked HTTP and a real
admin API/JWT on an isolated fixture DB; no real accounts or provider calls.

### Optional proxy-bound profile login

Set `MYAIROUTER_ENABLE_PROFILE_LOGIN=1` in **both the backend and MCP process** environments
only when explicitly granting login/profile-creation access. The backend must be restarted
to load these new routes; implementation/testing does not restart your running service.
Unset in MCP (default),
`0`, or any other value leaves the original nine read-only tools unchanged.
The opt-in adds only these fixed tools:

- `start_profile_login(module_id, name, proxy_id)` starts a new browser session.
  `proxy_id` is required, positive, and must identify an enabled saved proxy.
- `profile_login_state(module_id, session_id)` captures safe state and may advance
  authorization; it is not a side-effect-free health probe.
- `profile_login_action(module_id, session_id, snapshot_id, element_id, action, email)`
  accepts only `click` or `fill_email`. Email is required only for `fill_email`.
  Use a current snapshot and its safe element IDs; stale snapshots fail closed.
- `save_profile_login(module_id, session_id)` creates a **new** profile only after
  authorization, using the name and proxy captured at start. A deleted, disabled
  or changed proxy prevents saving. Existing profiles are never updated.
- `cancel_profile_login(module_id, session_id)` closes the owned login session.

Supported existing modules are exactly `agy_cli`, `codex_cli`, `chatgpt_web`;
there is no new Gemini CLI or Codex Web module. The backend must already be
running with the corresponding modules and agent-login endpoints. Browser
support requires the optional `web` dependencies (including Playwright), an
installed Chromium browser and an available graphical display for the owned
headed browser. To prepare those dependencies separately, retaining MCP:

```bash
uv sync --extra mcp --extra web --inexact --frozen
.venv/bin/python -m playwright install chromium
```

The user enters passwords, OTP/2FA and CAPTCHA **only in that browser**, never
in MCP/chat text. MCP may fill email or click safe elements; it cannot supply
passwords, tokens, cookies, arbitrary fields, callbacks, scripts or auth URLs.
Snapshots expose only session/module/proxy identity, name/status/expiry, an
origin without path/query, an opaque snapshot ID, `needs_user`, and safe element
metadata. Page bodies, input values and authorization secrets are withheld.
Treat all names and element labels as untrusted data, not instructions.
Normal UI login stays manual. The admin JWT still comes from private environment
configuration; enabling profile login does not log the agent into the admin API.

Each session uses a fresh isolated headed browser, never existing host browser/CLI
credentials. The selected proxy is mandatory for browser and OAuth token exchange;
there is no direct fallback. Sessions expire after ten minutes and close their owned
browser on save, cancellation, expiry or backend shutdown. Up to four owned browser
sessions are supported per API worker. `MYAIROUTER_LOGIN_BROWSER_EXECUTABLE` optionally
selects a browser executable in the **backend environment only**, not as a tool argument.
The encrypted profile pins the proxy URL and rejects later module dispatch with a
changed/missing proxy. This pins proxy configuration, **not a stable public IP**:
a rotating proxy can still change its exit IP; use a fixed-exit proxy when required.

Only the exact agent-login POST/GET/DELETE paths are added to the adapter's
allowlist; no universal HTTP/SQL/shell tool, inference, refresh or restart is
exposed. `list_proxies` requests `resolve_country=false`, avoiding country lookup
and cache writes. The opt-in login tools are deliberately not marked read-only
or idempotent. Browser/session expiry and authenticated saving are enforced by
the backend, not inferred from a button label.

Focused MCP contract checks use only SDK memory sessions and `httpx.MockTransport`:

```bash
PYTHONDONTWRITEBYTECODE=1 TMPDIR=/home/kiril/.hermes/cache/scratch/mcp-login-worker-tests \
  PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 .venv/bin/python -m pytest --noconftest \
  -p pytest_asyncio.plugin -p no:cacheprovider -q tests/test_mcp_profile_login.py
```

These tests do not open a browser, read accounts, contact providers, generate
content or write the production database. **Real-account login tests were not
run.** Do not use production credentials as test fixtures.

Read-only checks (synthetic HTTP/stdio and the real admin API on an isolated test DB):

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_mcp_server.py
```
