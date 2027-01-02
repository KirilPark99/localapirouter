# MyAIrouter

MyAIrouter is a self-hosted AI gateway with a FastAPI backend and a React admin console. Applications use a router API key to call models from the providers you configure. The gateway can route requests, apply quotas, combine answers and record usage.

[Backend and MCP](backend/README.md) · [Frontend and translations](frontend/README.md) · [API policies](docs/sub2api-integration-endpoints.md) · [Audio](docs/audio-transcription.md) · [Backup and recovery](docs/instance-backup.md)

## Start locally

Use Python 3.12 or newer, Node.js 20.19+ on the 20.x line or 22.12+, and npm. The commands assume a POSIX shell, an existing checkout and the repository root as the working directory. Automatic SQLite migrations use `fcntl` file locks.

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -e ./backend
test -e .env || cp .env.example .env
chmod 600 .env
```

Fill in the four required values in the root `.env`. Choose a private `ADMIN_PASSWORD` of at least 12 characters. Generate independent secrets for the other three settings and save the printed values securely.

```bash
backend/.venv/bin/python - <<'PY'
import secrets
from cryptography.fernet import Fernet

print("ROUTER_MASTER_KEY=" + Fernet.generate_key().decode())
print("JWT_SECRET=" + secrets.token_urlsafe(32))
print("FINGERPRINT_SALT=" + secrets.token_urlsafe(32))
PY
```

For local HTTP set `COOKIE_SECURE=false`. Use `true` with HTTPS. Keep the existing master key and salt when upgrading. Losing the master key makes encrypted credentials unreadable.

```bash
npm --prefix frontend ci
npm --prefix frontend run build
backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Open [the console](http://127.0.0.1:8000/) and sign in with `ADMIN_USERNAME` (default `admin`) and your password. The first startup creates the configured admin account if missing. Editing `ADMIN_PASSWORD` later does not reset an existing password. Uvicorn uses the host and port on the command line. Substitute your port throughout if you change it.

| Check | Expected result |
|---|---|
| `GET /api/health/ready` | `{"ready":true}` when the database readiness check passes |
| `/#docs` | Localized guides, examples and searchable tables after login |
| `/docs` and `/openapi.json` | FastAPI explorer and HTTP schema for this build |

## Connect a client

1. Add an upstream credential under **Credentials** or sign in to a module profile. Fetch the model catalog for that provider. Discovery and capability probes may contact the provider.
2. Enable the model and make it visible. Check the candidate order in **Routing**. Route preview reads local state without sending a generation request.
3. Create a client key under **API Keys**. Set permissions, allowed targets and limits. Copy the raw key when it is returned. The upstream key stays on the server.
4. Set `ROUTER_API_KEY` privately in your shell. List the model IDs visible to this key, then replace `<MODEL_ID>` in the example. The second command can consume quota.

```bash
export ROUTER_URL=http://127.0.0.1:8000
curl -fsS "$ROUTER_URL/v1/models" -H "Authorization: Bearer $ROUTER_API_KEY"

curl --fail-with-body "$ROUTER_URL/v1/chat/completions" \
  -H "Authorization: Bearer $ROUTER_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"<MODEL_ID>","messages":[{"role":"user","content":"Hello"}]}'
```

### Streaming with the Python OpenAI client

Install `openai` in the client environment and set `ROUTER_MODEL` to the selected ID. The base URL ends in `/v1`.

```python
import os
from openai import OpenAI

client = OpenAI(base_url=os.environ["ROUTER_URL"].rstrip("/") + "/v1",
                api_key=os.environ["ROUTER_API_KEY"])
stream = client.chat.completions.create(
    model=os.environ["ROUTER_MODEL"],
    messages=[{"role": "user", "content": "Hello"}],
    stream=True,
)
for chunk in stream:
    if chunk.choices and chunk.choices[0].delta.content:
        print(chunk.choices[0].delta.content, end="", flush=True)
```

### Choosing a target

| Model ID | What happens |
|---|---|
| `provider/model` | Uses the selected provider and eligible credentials. Copy the full ID, including any additional slashes. |
| `route/<slug>` | Tries eligible candidates under a routing policy. Nested routes and profile-specific overrides are supported. |
| `judge/<slug>` | Uses a judge to choose a candidate before generation. |
| `fusion/<slug>` | Generates drafts and asks a judge to synthesize or select an answer. Several calls can be billed. |
| `prompt/<slug>` | Applies a saved prompt to the configured target. The target must be allowed for this key. |

Use the full model ID when the same upstream name exists at several providers. Routing policies include `priority`, `cache-optimized`, `round_robin`, `least_latency` and `adaptive`. An unavailable candidate may be skipped. Failover depends on the failure category and whether the request can safely be retried. Never assume an interrupted stream will resume.

## Protocols and permissions

HTTP inference clients can send `Authorization: Bearer <ROUTER_API_KEY>` or `x-api-key`. The console uses an admin session, which can run Playground requests without a client key. To test a specific key's limits, select it in the Playground or use it directly. Admin access does not grant free upstream usage.

| Endpoint | Notes |
|---|---|
| `GET /v1/models`, `GET /v1/models/{id}` | List and inspect permitted models and profiles. |
| `POST /v1/chat/completions` | Chat, streaming and supported options such as tools, vision and reasoning. Capabilities depend on the adapter and model. |
| `POST /v1/responses`, `WebSocket /v1/responses` | Send full input on each turn. WebSocket requires a router key. |
| `POST /v1/messages`, `POST /v1/messages/count_tokens` | Anthropic Messages and a local token estimate. |
| `POST /v1/embeddings` | Use an eligible embedding model and a string or batch of strings. |
| `POST /v1/systemone`, `POST /v1/decisions` | Jev decisions. Send `state` and a `questions` object indexed by question ID. Read `answers` by ID. |
| `POST /v1/audio/speech`, `POST /v1/audio/transcriptions` | [Speech generation and multipart transcription](docs/audio-transcription.md). |
| `GET /v1/usage` | Totals for the caller's router key. Requires a real router key. |
| `/api/tags`, `/api/show`, `/api/version` | Ollama-compatible catalog operations. Tags and show require authentication. Use the chat API for generation. |

The same `/v1` routes are also mounted at `/api/v1`. The [endpoint guide](docs/sub2api-integration-endpoints.md) covers limits, response events, diagnostic endpoints and side effects. Management endpoints under `/api/admin` require an admin session except for the public authentication flow.

## Configuration, upgrades and privacy

Settings load from the repository-root `.env`. Process environment variables take precedence. See [the example](.env.example) and [settings definitions](backend/app/core/config.py).

| Setting | Operational effect |
|---|---|
| `DATABASE_URL` | The example points to `./myairouter.db` relative to the process directory. Omitting the variable selects `backend/myairouter.db`. Use an absolute path when running from different directories. |
| `CORS_ORIGINS` | Comma-separated browser origins. The default includes localhost and 127.0.0.1 on port 5173. |
| `LOG_REQUEST_CONTENT` | Off by default. Metadata, usage and cache entries can still contain sensitive information. Providers receive the content they process. |
| `DEFAULT_TIMEOUT_SECONDS`, `FUSION_TIMEOUT_SECONDS` | Default timeouts of 60 and 120 seconds. |
| `MYAIROUTER_AUTO_MIGRATE` | Set to `0` in the server process environment to disable startup migration. See [manual upgrades](backend/README.md#database-and-upgrades). |

Before upgrading, create an [encrypted instance backup](docs/instance-backup.md). The console's encrypted provider export covers selected provider settings, credentials and optional proxies. Full recovery also requires the database, secrets and any external profile files. Keep `.env`, SQLite files, `*.bak-*` and login profiles out of Git. Build the frontend before starting the backend so it can mount the assets.

For remote access, terminate TLS, restrict who can reach the admin console and configure secure cookies. An admin login, model discovery, provider probes and actual generation have different permissions and costs. Review logging and retention before sending sensitive data.

## Troubleshooting

| Symptom | First check |
|---|---|
| Console missing or stale | Build `frontend/dist` and restart if it was absent at startup. For development, check the [Vite proxy target](frontend/README.md). |
| Fresh-looking database after restart | Compare the process working directory and the resolved SQLite URL before creating accounts or importing a backup. |
| 401 or 403 | Check the key or session, expiry, IP restrictions, allowed models and profile permissions. |
| 429 or 503 | Inspect the key quota, profile availability, model cooldowns and the routing preview. Respect retry delays. |
| 502, timeout or a failed stream | Inspect attempts in **Request Logs**. The **Analytics** provider panel links to the corresponding filtered logs. |

See the [backend checks](backend/README.md#development-checks) and [frontend checks](frontend/README.md#checks) before submitting changes.

## License

MIT License.
