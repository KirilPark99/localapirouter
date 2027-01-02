# Endpoints and policies from the Sub2API integration plan

All `/v1/*` routes are also mounted under `/api/v1/*`. Authentication is the existing `Authorization: Bearer <router API key>` or an admin session (admin-session calls do not count against a router API key).

## Inference endpoints

### `POST /v1/embeddings`
- Send `model` and `input` as one nonblank string or a batch of up to 2048 nonblank strings. Each string can contain up to 100,000 characters, with 2,000,000 characters per batch. Optional fields are `encoding_format` (`"float"` only), `dimensions` (integer from 1 to 8192) and `user`. Extra fields are rejected.
- **Model eligibility:** the model must belong to an enabled provider, be enabled/available and declare `capabilities.embeddings == true` or list `/embeddings` in `supported_endpoints`. `custom_module` adapters without an `embeddings` method are rejected with HTTP 400 before upstream contact.
- The router returns one vector per input in index order. It rejects duplicate or missing indices, nonfinite values, inconsistent lengths and mismatches with `dimensions` with HTTP 502. Request logs exclude vectors.
- Router-key and credential limits apply to the whole batch. Only input tokens are charged. If the provider omits usage, the response flags the estimate with `usage.estimated`. Valid reported usage counts even when vector validation fails. Cancelling an already sent request releases concurrency slots and retains the period reservation when usage is unknown.
- The router rejects invalid batches and unsupported adapters with HTTP 400. Unavailable credentials can produce HTTP 503 or a more specific cooldown error. Authentication, permission and quota failures use HTTP 401, 403 and 429 respectively.

### `POST /v1/messages/count_tokens`
- **Input:** Anthropic Messages request body (`model`, `max_tokens`, `messages`, optional `system` and `tools`).
- **Output:** `{"input_tokens": <int>, "estimated": true}` computed locally by `app.compression.tokenizer.count_messages_tokens` over system/messages/tools.
- **Guarantees:** `estimated: true` explicitly distinguishes the local estimate from a provider's exact count. Zero upstream calls and zero token charges. HTTP 400 on an invalid body.

### `GET /v1/usage`
- **Auth:** requires a real router API key (`router_key is not None`, HTTP 401 otherwise). Aggregates only rows with `RequestLog.router_key_id == router_key.id`.
- **Query parameters:** `start` and `end` (ISO-8601 strings **including timezone**, UTC-normalized). Defaults: last 24 hours ending now. Constraints: `start < end` and `end - start <= 366 days` (HTTP 400 otherwise).
- **Output:** `object="usage"`, `router_key_id`, `start`, `end`, `requests` (`total`, `succeeded`, `failed`, `cache_hits` — cache hits are counted separately, not as generation successes), `tokens` (`input`, `output`, `cached`, `reasoning`, `total`), `estimated_cost_usd` and a note that token fields are measured where reported.

### `POST /v1/responses`
- **Validation before upstream (all routes):**
  - `previous_response_id`, `conversation`, `background=true` and `store=true` are rejected with HTTP 400 (`ResponsesRequest.to_chat_request`). The router does **not** persist Responses state; clients must resend full input. `store: false` is accepted.
  - `function_call` items require non-empty unique `call_id` and valid `name`/`arguments`. `function_call_output` must reference a `call_id` from an earlier `function_call` in the same input and may appear only once per `call_id`. Unknown input item types or unsupported content blocks return HTTP 400.
- Eligible direct `codex_cli` requests use the provider model ID and native Responses format. The router applies policy changes to the outgoing payload, accounts for router-key and credential usage, and records one dispatch. A failed stream is never replayed.
- Native streams normally forward deltas as they arrive. With outbound credential masking enabled, the router withholds deltas and returns the checked terminal event. It rejects streams that exceed the 8 MiB safety limit before completion. A disconnect during HTTP headers or body delivery closes the upstream stream and releases the slot.
- **Other models:** continue through the compatible Chat bridge (`_responses_payload`, `_responses_event_stream`). Routes (`route/...`), fusion/judge/prompt profiles and unsupported fields use the bridge or explicit validation errors.

### `WebSocket /v1/responses` (13d)
- Use `Authorization: Bearer <router API key>`. The router checks the key and its client IP restrictions at connection time and before each turn. If authentication fails, the socket closes with code `4401` after the handshake.
- Each turn runs the regular Responses permission, input, guardrail and quota checks. The router releases the key reservation before sending the terminal frame.
- **Turn rules:** one turn at a time per connection (frames for a new turn while one is active are ignored with `response.failed`). Incoming frames are read concurrently while a turn runs, so `response.cancel` **cancels the in-flight turn immediately** and emits `response.cancelled`; socket disconnect cancels the turn task and never replays it. Upstream HTTP 4xx/5xx responses are delivered as `response.failed` events. Idle timeout is 60 seconds.

## Administrative endpoints

The model probe matrix returns HTTP 404 for an unknown model. The `responses` check reads local capabilities without making a generation request. A declaration alone yields `indeterminate` with reason `declared_only`.

Provider health counts a successful fallback once for the final provider. The earlier failed attempt remains visible under its own provider. In the log viewer, provider or credential filters can match an earlier attempt when the model, status code and stream mode filters all match that same attempt.

| Endpoint | Behaviour |
|---|---|
| `GET /api/admin/models/{model_id}/probe` — saved capability matrix for all profiles of that model's provider (`matrix[]` per profile: `authorization`/`access`/`denied` + `probes`). <br>`POST /api/admin/models/{model_id}/probe` — Body: `credential_id` (int), `checks` (subset of `text`, `streaming`, `tools`, `tool_continuation`, `parallel_tools`, `json_schema`, `reasoning`, `vision`, `responses`). Only runs on the selected profile with its real model; 0 retries, no fallback, skipped (`indeterminate`) while the profile is in circuit-breaker cooldown. The UI shows the exact planned upstream request count (`Σ cost(checks)`) and confirmation before running. Stores per-check `{status, declared, implementation (native\|emulation), adapter_version, protocol, checked_at, reason?}` in `CredentialModelAccess.probes` **without changing model access**. Failed probes only filter candidates when the request actually uses that capability (`tools`, `response_format` schema, image input); plain text is never blocked by a failed tool probe. Rate limits, timeouts, network/5xx and auth errors produce `indeterminate`, never permanent `unsupported`. |
| `POST /api/admin/routes/preview` | Body: `model` (`provider/model` or `route/slug`), `endpoint` (default `/chat/completions`), `stream`, `tools`, `vision`, `router_key_id`. Checks router-key permissions (`key_allowed` / `key_denied_reason`), expands `route/...` with cycle protection, returns `provider` name per candidate. Uses the real candidate-selection helpers without reserving quota, writing logs, mutating circuit breakers, round-robin indices, affinity or caches. Returns `candidates[]` (`order`, `provider`/`model`/`credential_*`, `available`, `reason`, `retry_after`), `snapshot_at` and a note that live selection may change. Requires admin auth. |
| `GET /api/admin/logs/provider-health?hours=24` | Passive aggregation over stored `RequestLog` rows and `metadata_json.telemetry.dispatches` (`hours` clamped 1..720). No provider calls. Separates client requests, cache hits, client successes, attempts, 429s, transport failures, provider failures, fallback rescues, and p50/p95 TTFT/latency over measured samples. |
| `GET /api/admin/proxies/cooldowns` | Lists active `PROXY_ERROR` cooldowns with `proxy_id`, `credential_id`, `scope` (`route` for one profile/proxy pair, `proxy` for the whole proxy after ≥3 independent profiles fail on it), `reason` and `cooldown_remaining_seconds`; does not affect credential auth. `httpx.ProxyError` during connect is `replay_safe=True` (request provably not sent). |

## Profile status model (02)

Both `GET /api/admin/credentials` and `GET /api/admin/modules/{module_id}/profiles` use `CredentialService.availability_summary()` and return the same fields for the same profile ID:

- `status` — effective breaker status (`HEALTHY`, `DEGRADED`, `RATE_LIMITED`, `COOLDOWN`, `INVALID`, `DISABLED`).
- `authorization` — `authorized`, `invalid` or `disabled`.
- `service_availability` — `available`, `cooldown` or `disabled`.
- `generation_availability` — `available`, `model_limited`, `limited` or `disabled` (model cooldowns do not block other models).
- `cooldown_until`, `cooldown_remaining_seconds`, `model_cooldowns`, `reason`, `scope` — active independent deadlines, last restriction reason and its scope.
- `last_generation_at` — timestamp of the last recorded successful **generation** (nullable/unknown; distinct from `last_checked_at` and legacy `last_success_at`).

**Rules:**
- Testing a profile or replacing its secret calls `clear_auth()`, clearing only `INVALID`. Model, credential and project quotas remain in force, including on sibling profiles sharing a `quota_project`.
- Explicit admin reset (`POST /api/admin/credentials/{id}/reset-circuit-breaker`) resets the profile's own cooldowns and DB rows but preserves siblings' shared project cooldowns.
- `CircuitBreaker.flush()` writes active limits to `circuit_breaker_limits` and dirty `quota_project` / `last_generation_at` fields without touching `updated_at` (which is part of response-cache fingerprints). Lifespan `restore()` loads only unexpired rows for existing profiles before accepting traffic, and refuses startup if limits cannot be read.

## Adaptive routing, session affinity and admission queue

- **`adaptive` strategy (10):** optional on routing profiles; existing strategies are unchanged. Order: `priority` → ascending active requests (`Admission.load`, read-only) → smoothed provider error rate and TTFT over the last 30 min (only when ≥3 non-local samples exist) → last-minute request count → credential ID. Selection reason is recorded in dispatch telemetry.
- **Soft session affinity (11):** when a client sends an explicit `prompt_cache_key`, `SessionAffinity` (in-memory, TTL 1800 s, max 4096 entries) prefers the credential that last succeeded for `(router_key_id, provider_id, model_id, protocol, session_key)` provided it is still available. If that credential enters cooldown or is removed, the next turn can select another profile; full-history turns remain replayable on the new profile. Nothing binds when no explicit session key is supplied.
- **Admission queue (17):** disabled by default (`MYAIROUTER_ADMISSION_QUEUE_SECONDS=0` → immediate local concurrency refusal). When set to `0 < seconds <= 5`, `RoutingEngine` waits in FIFO-bounded `Admission.queue_slot` (max 8 queued per credential) **only** on local concurrency-limit errors, bounded by the remaining route deadline, re-checking admission on wake. Cancellation releases the queue slot; RPM/TPM/provider 429/auth errors never queue.

## Alembic schema revisions

Two new revisions sit on top of `r1s2t3u4v5w6` (`t3u4v5w6x7y8` is the current single head):

1. `s2t3u4v5w6x7` — adds `provider_credentials.catalog_checked_at`, `catalog_complete_at` and `credential_model_access` (`credential_id`, `model_id` PK/FK with `ON DELETE CASCADE`, nullable `allowed`, `source`, `checked_at`, `probes`). Sets legacy `discovered_models.credential_id` to `NULL` (keeps model rows and route FKs intact; per-profile access lives in the new table).
2. `t3u4v5w6x7y8` — adds `circuit_breaker_limits` (`kind`, `owner`, `model` unique key, `until`, `reason`, `source`) and `provider_credentials.quota_project`, `provider_credentials.last_generation_at`.

`module_loader.sync_with_db` no longer deletes discovered models that disappear from `manifest.json` and no longer overwrites live/cached model capabilities. Per-profile discovery records `allowed=True` rows for models seen in that profile's non-empty snapshot; an empty or failed snapshot never revokes previously known access. Model lists seen across profiles form the shared union. Routing filters candidates via `CredentialModelAccess`: a profile with `allowed=False` is denied; profiles with `allowed=True` are allowed; a profile with **no row yet** (not synced for that provider) passes **only if** no other profile has `allowed=True` for that model. Profiles with only probe rows (`source='probe'`, `allowed=None`) are not restricted by access filtering. Re-running catalog discovery marks absent models `allowed=False, source='discovery'` **without deleting** probe results or probe-only rows.

**Migration note:** `s2t3u4v5w6x7` clears `discovered_models.credential_id` on upgrade, which changes cache fingerprints once after upgrade. Running `POST /api/admin/models/fetch-all` after applying migrations populates per-profile `CredentialModelAccess` rows for all enabled profiles.

On startup, `lifespan` runs `ensure_schema_current()` before any ORM queries (`MYAIROUTER_AUTO_MIGRATE=0` disables it). For a SQLite database below Alembic head it writes a consistent backup `myairouter.db.<revision>.bak-<timestamp>` next to the DB file and runs `alembic upgrade head` under an `flock` lock (`myairouter.db.migrate.lock`). Unstamped databases that already have tables (created via `Base.metadata.create_all`) are stamped at `p9q0r1s2t3u4` and migrated through the idempotent tail revisions (`q0r1s2t3u4v5` … `t3u4v5w6x7y8`); empty databases run the full migration chain. Manual `cd backend && .venv/bin/alembic upgrade head` before starting uvicorn works identically and is a no-op afterwards.

## Multimodal image endpoints (18d — intentionally not implemented)

`POST /v1/images/generations`, `/images/edits`, async image tasks, batches and `/v1/videos` are **not** enabled because no module in this codebase currently implements a verified image-generation or image-edit provider contract (checked across `backend/modules/`). Per plan 18d ("только при выбранном провайдере и клиенте... не создавать фоновые очереди заранее") these endpoints remain unexposed until a concrete provider module and owner-bound storage/cancellation contract are chosen.

Similarly, `previous_response_id` continuation (13c) is intentionally rejected until a confirmed upstream or local state-store mechanism exists — Codex uses `store: false`, which does not support continuation.

## Offline verification

Use an isolated environment with loopback networking only, temporary `HOME`, `TMPDIR` and `PROFILES_DIR`, and a fresh SQLite test database. Keep live profiles, credentials, `.env` and the production database outside the sandbox.

- Run `pytest -k 'not test_live_local_cli_detection'` from `backend`. The excluded test reads real CLI credentials. The optional `tests/test_freebuff.py::test_managed_full_service` runs separately with `FREEBUFF_RUNTIME_CHECK=1`, a private `TMPDIR` containing `freebuff-offline-` in its path, and the Node worker available read-only.
- In a temporary copy of `frontend`, run `npm run build`, `python3 scripts/verify_i18n.py`, the Node checks in `scripts/*.mjs` and `oxlint src`. The analytics regression check is `node scripts/check_analytics_logs.mjs`.
- In Chromium, open the built UI with synthetic data at widths of 390, 1280 and 1440 pixels. Follow a failed attempt from Analytics to Logs, reset the filters and reload. Check that the first view matches the selected attempt and the reset view shows all requests.
