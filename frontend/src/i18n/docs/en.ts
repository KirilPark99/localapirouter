import { examples } from "./examples";
import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const en: DocContent = {
  "ui": {
    "searchPlaceholder": "Search docs (e.g. Ollama, Fallback, Fusion, API key)...",
    "noSectionsFound": "No matching documentation sections found.",
    "prevSection": "Previous Section",
    "nextSection": "Next Section",
    "copied": "Copied!",
    "copy": "Copy Code",
    "endpoints": "Endpoints",
    "tocTitle": "Documentation Index"
  },
  "sections": [
    {
      "id": "overview",
      "title": "System Overview",
      "group": "intro",
      "description": "Choose a model or a routing profile. Availability depends on your providers and API key permissions.",
      "subsections": [
        {
          "title": "Routing Modes Comparison",
          "table": {
            "headers": [
              "Mode",
              "model / API",
              "Target"
            ],
            "rows": [
              [
                "Direct Routing",
                "provider/model",
                "Single Provider Model"
              ],
              [
                "Priority Fallback",
                "route/*",
                "Ordered Chain of Models/Profiles"
              ],
              [
                "Model Fusion",
                "fusion/*",
                "Multi-Model Ensemble + Judge"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "Discrete Decision Primitives"
              ],
              [
                "Judge Router",
                "judge/*",
                "A judge selects a candidate before generation."
              ],
              [
                "Saved prompt",
                "prompt/*",
                "Applies a saved prompt to the configured target."
              ]
            ]
          }
        }
      ],
      "badge": "Core Architecture",
      "highlights": [
        "Provider credentials are encrypted with the installation’s ROUTER_MASTER_KEY."
      ]
    },
    {
      "id": "quickstart",
      "title": "Quickstart Guide",
      "group": "intro",
      "description": "Create a router API key. Replace <ROUTER_API_KEY> with that key and <MODEL_ID> with an ID from GET /v1/models. Sending a request can use provider quota.",
      "subsections": [
        {
          "title": "1. cURL Quickstart",
          "code": {
            "title": "cURL Chat Completion",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python Client (Streaming)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript OpenAI Client",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
    },
    {
      "id": "models",
      "title": "Model Addressing & Resolution",
      "group": "models",
      "description": "Flexible multi-mode model addressing: canonical slugs, provider-qualified identifiers, priority fallback routes, and fusion juries.",
      "subsections": [
        {
          "title": "Addressing Hierarchy",
          "table": {
            "headers": [
              "Addressing Type",
              "Example Request",
              "Routing Behavior"
            ],
            "rows": [
              [
                "Model ID",
                "openai/gpt-oss-20b",
                "Use the full ID from /v1/models to select a specific provider. A raw model ID can match multiple providers."
              ],
              [
                "Provider-Qualified",
                "groq/openai/gpt-oss-20b",
                "Forces execution strictly via specified upstream provider"
              ],
              [
                "Route Profile",
                "route/coding-fallback",
                "Uses the configured candidate order and retries only when the error policy allows it."
              ],
              [
                "Fusion Profile",
                "fusion/code-jury",
                "Parallel multi-model execution synthesized by a Judge LLM"
              ],
              [
                "Judge Router",
                "judge/<slug>",
                "A judge selects a candidate before generation."
              ],
              [
                "Saved prompt",
                "prompt/<slug>",
                "Applies a saved prompt to the configured target."
              ]
            ]
          }
        },
        {
          "title": "Model types",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
          ]
        }
      ],
      "badge": "Addressing"
    },
    {
      "id": "ollama",
      "title": "Ollama Compatibility API",
      "group": "models",
      "description": "List and inspect models using Ollama-compatible endpoints. For inference, use the OpenAI-compatible API.",
      "subsections": [
        {
          "title": "cURL · Router key or admin session",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
          }
        },
        {
          "title": "Supported Ollama Endpoints",
          "table": {
            "headers": [
              "Endpoint",
              "Method",
              "Description"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Lists models and profiles visible to this caller in Ollama format."
              ],
              [
                "/api/show",
                "POST",
                "Returns detailed model parameters, template info, and context length"
              ],
              [
                "/api/version",
                "GET",
                "Returns gateway compatibility version info"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "Ratings & Benchmarks",
      "group": "models",
      "description": "Ratings and prices depend on available data. Missing values do not mean zero.",
      "subsections": [
        {
          "title": "Benchmark Metrics",
          "table": {
            "headers": [
              "Metric",
              "Field",
              "Description"
            ],
            "rows": [
              [
                "Quality Index",
                "intelligence_index",
                "Composite intelligence index based on coding, math, reasoning, and instruction following"
              ],
              [
                "Output Speed",
                "speed_tokens_per_sec",
                "Median streaming completion velocity measured on real workloads"
              ],
              [
                "Context Window",
                "context_length",
                "Maximum active input context supported by the model architecture"
              ],
              [
                "Pricing (1M tokens)",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
              ]
            ]
          }
        }
      ],
      "badge": "Benchmarks"
    },
    {
      "id": "model-limits",
      "title": "API Limits & Quotas",
      "group": "models",
      "description": "Two-tier rate limiting: protect upstream accounts with per-credential RPM/TPM bounds while regulating client API key usage.",
      "subsections": [
        {
          "title": "Dual-Layer Enforcement",
          "table": {
            "headers": [
              "Layer",
              "Target",
              "Configurable Parameters",
              "Behavior on Limit"
            ],
            "rows": [
              [
                "Upstream Layer",
                "Provider Credential",
                "RPM limit, TPM limit, max concurrency",
                "Skips busy key, routes to next available healthy key"
              ],
              [
                "Client Router Layer",
                "Router API Key",
                "RPM, TPM, total requests quota, expiration",
                "Returns HTTP 429 Too Many Requests to client app"
              ]
            ]
          }
        }
      ],
      "badge": "Quotas & RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Reasoning Levels (CoT)",
      "group": "routing",
      "description": "The router converts reasoning_effort to a token budget when an adapter needs one. Model support varies.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "cURL Reasoning Request",
            "lang": "bash",
            "content": examples.reasoning
          }
        },
        {
          "title": "reasoning_effort → budget_tokens",
          "table": {
            "headers": [
              "reasoning_effort",
              "budget_tokens"
            ],
            "rows": [
              [
                "none",
                "0"
              ],
              [
                "minimal",
                "1024"
              ],
              [
                "low",
                "1024"
              ],
              [
                "medium",
                "4096"
              ],
              [
                "high",
                "16384"
              ],
              [
                "xhigh",
                "24576"
              ],
              [
                "max",
                "32000"
              ]
            ]
          }
        }
      ],
      "badge": "Reasoning Effort"
    },
    {
      "id": "direct-routing",
      "title": "Direct routing",
      "group": "routing",
      "description": "Use the full ID from /v1/models to select a specific provider. A raw model ID can match multiple providers.",
      "subsections": [
        {
          "title": "Addressing Code Sample",
          "code": {
            "title": "Direct Routing Requests",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
    },
    {
      "id": "priority-fallback",
      "title": "Priority & Fallback Chains",
      "group": "routing",
      "description": "Route profiles can reference other profiles. Candidate selection and retry policies determine whether a failed request may be tried again.",
      "subsections": [
        {
          "title": "Fallback Mechanics",
          "table": {
            "headers": [
              "Feature",
              "Configuration",
              "Benefit"
            ],
            "rows": [
              [
                "Candidate Sequence",
                "priority_order",
                "Sets the order for priority routing. Adaptive routing also considers load within a priority."
              ],
              [
                "Nested Profiles",
                "candidate_type=\"profile\", target_profile_id",
                "Allows sharing base queues (e.g. embed route/standard inside route/premium)"
              ],
              [
                "Credential Groups",
                "credential_group=\"team\"",
                "Matches a named group. Omit the field to use the provider pool."
              ],
              [
                "Overrides",
                "temperature, thinking_effort",
                "Fine-tunes behavior per fallback step independently of request"
              ]
            ]
          },
          "description": "Routing strategies (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "Nested Chains"
    },
    {
      "id": "fusion",
      "title": "Model Fusion (Ensembles)",
      "group": "routing",
      "description": "The judge combines or selects drafts. A single request can trigger multiple provider calls.",
      "subsections": [
        {
          "title": "Streaming Deliberation Example",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
          }
        },
        {
          "title": "Judge Strategies",
          "table": {
            "headers": [
              "Strategy",
              "ID",
              "Operation"
            ],
            "rows": [
              [
                "Model Fusion",
                "synthesize",
                "The judge combines or selects drafts. A single request can trigger multiple provider calls."
              ],
              [
                "Best-of-N",
                "best_of_n",
                "Compares all candidate drafts and selects the highest scoring complete response"
              ],
              [
                "Consensus",
                "consensus",
                "Synthesizes a unified response combining best points and resolving discrepancies"
              ],
              [
                "Critique & Rewrite",
                "critique_and_rewrite",
                "Critiques weaknesses in each draft and writes a superior comprehensive answer"
              ]
            ]
          }
        }
      ],
      "badge": "AI Ensembles"
    },
    {
      "id": "jev-systemone",
      "title": "Jev (System One) Decision Engine",
      "group": "routing",
      "description": "Send state and a questions object keyed by question ID. Read results by the same ID in answers. Providers may use native execution or structured emulation.",
      "subsections": [
        {
          "title": "Decision Primitives & Rubrics",
          "table": {
            "headers": [
              "Primitive",
              "Type",
              "Output Structure"
            ],
            "rows": [
              [
                "choice",
                "Categorical",
                "choice, probabilities"
              ],
              [
                "score",
                "Quantitative",
                "score, probabilities"
              ],
              [
                "noul",
                "Binary",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "REST API Specification (POST /v1/systemone)",
          "code": {
            "title": "System One Decision Request",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Playground Studio & Visual Presets",
          "bullets": [
            "State Context Editor: Provide rich context (user profiles, audit logs, code diffs, financial transactions, or policy documents) for the decision engine.",
            "Visual Question Builder: Add questions, configure primitive types (choice, score, noul), and specify discrete options with live validation or toggle to raw JSON."
          ]
        }
      ],
      "badge": "⚡ System One Decisions",
      "highlights": [
        "3 Decision Primitives: Choice (categorical distribution), Score (quantitative metric), and Noul (binary assertion)"
      ]
    },
    {
      "id": "providers",
      "title": "Provider presets and local connections",
      "group": "management",
      "description": "Custom Base URL support for vLLM, LM Studio, and OpenAI-compatible corporate gateways",
      "subsections": [
        {
          "title": "Provider Capabilities Matrix",
          "table": {
            "headers": [
              "Provider",
              "ID",
              "Default Base URL",
              "Keyless",
              "Streaming"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "No",
                "Yes (SSE)"
              ],
              [
                "Google Gemini",
                "google",
                "https://generativelanguage.googleapis.com",
                "No",
                "Yes (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
                "No",
                "Yes (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "No",
                "Yes (SSE)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "No",
                "Yes (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "No",
                "Yes (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "No",
                "Yes (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "No",
                "Yes (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Providers",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "Multi-Provider",
      "highlights": [
        "Keyless Mode: Connect local Ollama (http://localhost:11434) without requiring mock API keys",
        "Dedicated HTTP/SOCKS5 proxy binding per provider credential"
      ]
    },
    {
      "id": "credentials",
      "title": "Upstream Credentials & Key Vault",
      "group": "management",
      "description": "Provider credentials are encrypted with ROUTER_MASTER_KEY. Profile tests can contact the provider.",
      "subsections": [
        {
          "title": "Credentials",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "Profile checks clear INVALID authorization only; rate limits remain."
          ]
        }
      ],
      "badge": "Encrypted Vault",
      "highlights": [
        "Credential Groups: Organize keys into logical folders (Production, Staging, Backup, Team)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Router API Keys & Permissions",
      "group": "management",
      "description": "Issue, monitor, and revoke client access tokens (sk-router-...) with per-key rate limits (RPM/TPM) and model whitelisting.",
      "subsections": [
        {
          "title": "Client Key Parameters Reference",
          "table": {
            "headers": [
              "Field",
              "Type",
              "Default",
              "Description"
            ],
            "rows": [
              [
                "name",
                "string",
                "Required",
                "Human-readable label for the client or application"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (unlimited)",
                "Maximum allowed HTTP requests per 60-second window"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (unlimited)",
                "Maximum total tokens allowed per 60-second window"
              ],
              [
                "allowed_models",
                "string[]",
                "[\"*\"]",
                "Array of model slugs permitted for inference"
              ],
              [
                "expiration_date",
                "ISO string",
                "null (never)",
                "UTC timestamp after which requests return HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "Priority Fallback"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "Model Fusion"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "Judge Router"
              ]
            ]
          }
        }
      ],
      "badge": "Access Governance",
      "highlights": [
        "Rate Limiting: Granular limits on Requests Per Minute (RPM) and Tokens Per Minute (TPM)",
        "Automatic Expiry: Set expiration dates for contract teams, interns, or temporary demo deployments"
      ]
    },
    {
      "id": "proxies",
      "title": "Proxy Management & Geo-Tagging",
      "group": "management",
      "description": "Dedicated HTTP/SOCKS5 proxy binding per provider credential",
      "subsections": [
        {
          "title": "Proxy Format Examples",
          "code": {
            "title": "Supported Proxy URI Formats",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "Egress & Geo",
      "highlights": [
        "Full Protocol Support: HTTP, HTTPS, and SOCKS5 (socks5://user:pass@host:port)",
        "Country / Geo Flags: Assign ISO codes (US, DE, SG, JP) to match provider regional requirements"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Export and import provider settings",
      "group": "system",
      "description": "Export or import providers, upstream credentials and optional proxies as encrypted JSON.",
      "subsections": [
        {
          "title": "Export via the admin API",
          "code": {
            "title": "Encrypted Backup Endpoint",
            "lang": "bash",
            "content": examples.backup
          }
        }
      ],
      "badge": "Disaster Recovery",
      "highlights": [
        "Fernet encryption with a PBKDF2-HMAC-SHA256 key and a random 16-byte salt.",
        "The backup does not include routing profiles or router API keys.",
        "Preview the import before merging it into the target server."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "Analytics",
      "description": "In Analytics, filter by provider, model and streaming mode. Open the filtered logs to inspect individual attempts.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "Review errors and usage in the console. Estimates are not billing statements; content logging is disabled by default.",
          "table": {
            "headers": [
              "Field",
              "Meaning"
            ],
            "rows": [
              [
                "request_id",
                "Request ID"
              ],
              [
                "requested_model",
                "Requested model"
              ],
              [
                "status",
                "Result status"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "Latency in milliseconds"
              ],
              [
                "input_tokens + output_tokens",
                "Total tokens"
              ],
              [
                "estimated_cost_usd",
                "Estimated cost in USD"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "Circuit breaker",
      "description": "Availability depends on credential, model, project and proxy limits.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "Three consecutive retryable failures trigger a 60-second cooldown by default. The profile can be tried again after the cooldown.",
          "table": {
            "headers": [
              "State",
              "Meaning"
            ],
            "rows": [
              [
                "HEALTHY",
                "Available after successful requests"
              ],
              [
                "DEGRADED",
                "Failures detected"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "Temporary cooldown or rate limit"
              ],
              [
                "INVALID",
                "Authentication failed; repair credentials"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "API reference",
      "group": "system",
      "description": "For the full HTTP schema, open /openapi.json on this server.",
      "subsections": [
        {
          "title": "Public & Admin Endpoints Table",
          "table": {
            "headers": [
              "Method",
              "Path",
              "Auth Scheme",
              "Purpose"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Router key or admin session",
                "OpenAI-compatible text & vision chat completion (streaming supported)"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Router key or admin session",
                "Send model and input as JSON. Returns audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Router key or admin session",
                "Upload model and file as multipart form data. Returns JSON by default."
              ],
              [
                "POST",
                "/v1/systemone",
                "Router key or admin session",
                "Jev System One decision engine: evaluate state against discrete criteria (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Router key or admin session",
                "Alias for /v1/systemone decision evaluation endpoint"
              ],
              [
                "GET",
                "/v1/models",
                "Router key or admin session",
                "List all active models, aliases, fallback routes, and fusion juries"
              ],
              [
                "POST",
                "/v1/messages",
                "Router key or admin session",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "Router key or admin session",
                "Invalid input or unsupported models return 400; vectors are not logged."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "Router key or admin session",
                "Returns an estimated input_tokens count without a provider call."
              ],
              [
                "GET",
                "/v1/usage",
                "Router key required",
                "Totals for this key only; timezone required, maximum 366 days."
              ],
              [
                "POST",
                "/v1/responses",
                "Router key or admin session",
                "Stateful options are rejected; resend the full input."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Bearer router key required",
                "Invalid key closes with 4401; disconnect does not replay generation."
              ],
              [
                "GET / POST",
                "/api/tags",
                "Router key or admin session",
                "Lists models and profiles visible to this caller in Ollama format."
              ],
              [
                "POST",
                "/api/show",
                "Router key or admin session",
                "Returns detailed model parameters, template info, and context length"
              ],
              [
                "GET",
                "/api/version",
                "None",
                "Ollama protocol: returns Ollama compatibility version tag"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Admin Session / Token",
                "List encrypted upstream provider credentials with health metrics"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Admin Session / Token",
                "Create a Priority Fallback route"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Admin Session / Token",
                "Create a Model Fusion profile"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Admin Session / Token",
                "Retrieve real-time token volume, latency distributions, and costs"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Admin Session / Token",
                "Generate encrypted passphrase-protected JSON backup archive"
              ],
              [
                "GET",
                "/api/health/ready",
                "None",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "Text to speech",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "Audio transcription",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "REST Reference",
      "highlights": [
        "Jev System One Decisions: /v1/systemone, /v1/decisions (discrete decision intelligence)",
        "Ollama Protocol: /api/tags, /api/show, /api/version",
        "Core Management: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "System & Health: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "HTTP Error Codes & Troubleshooting",
      "group": "system",
      "description": "Use the HTTP status and request log to narrow down a failure.",
      "subsections": [
        {
          "title": "HTTP Status Codes Catalog",
          "table": {
            "headers": [
              "Status",
              "Error Name",
              "Likely Cause",
              "Resolution"
            ],
            "rows": [
              [
                "400",
                "Bad Request",
                "Malformed JSON body or invalid parameter type",
                "Verify JSON syntax and data types against API specification"
              ],
              [
                "401",
                "Unauthorized",
                "Missing or invalid Bearer sk-router-... API key",
                "Generate a valid client API key in Admin UI and pass in Authorization header"
              ],
              [
                "403",
                "Forbidden",
                "Client key exists but requested model is not whitelisted",
                "Add the requested model to allowed_models in client key settings"
              ],
              [
                "404",
                "Not Found",
                "Requested model slug does not exist in router database",
                "Check /v1/models or create a model mapping / fallback route in router"
              ],
              [
                "422",
                "Unprocessable Entity",
                "Pydantic validation failed on payload fields",
                "Inspect error response details to locate offending field and type mismatch"
              ],
              [
                "429",
                "Rate Limit Exceeded",
                "Client exceeded configured RPM or TPM quota, or upstream 429",
                "Reduce request concurrency or increase RPM/TPM thresholds in client key settings"
              ],
              [
                "502",
                "Bad Gateway",
                "All upstream provider candidates failed or returned errors",
                "Verify upstream API keys, network connectivity, and proxy settings in router"
              ],
              [
                "503",
                "Service Unavailable",
                "No available candidate",
                "Check profile availability and retry after the cooldown."
              ],
              [
                "504",
                "Gateway Timeout",
                "Upstream provider took longer than timeout threshold",
                "Increase model timeout limit or configure fallback route to faster provider (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Troubleshooting",
      "highlights": [
        "Actionable Diagnostics: Specific error messages indicate whether failure was caused by quota, auth, or model resolution"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "Environment",
      "description": "Configure the root .env and keep secrets private.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "Variable",
              "Purpose"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "Fernet encryption key. Keep a secure backup."
              ],
              [
                "ADMIN_PASSWORD",
                "Admin password (12+ characters)"
              ],
              [
                "JWT_SECRET",
                "JWT secret (32+ characters)"
              ],
              [
                "FINGERPRINT_SALT",
                "Unique fingerprint salt (16+ characters)"
              ],
              [
                "DATABASE_URL",
                "Database URL; relative SQLite paths use the process working directory"
              ],
              [
                "COOKIE_SECURE",
                "Secure cookies; false only for local HTTP"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Extended endpoints",
      "group": "system",
      "description": "Inference, usage and admin diagnostics.",
      "subsections": [
        {
          "title": "Inference",
          "table": {
            "headers": [
              "Endpoint",
              "Authentication",
              "Fields",
              "Notes"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Router key or admin session",
                "model, input, encoding_format=float, dimensions, user",
                "Invalid input or unsupported models return 400; vectors are not logged."
              ],
              [
                "POST /v1/messages/count_tokens",
                "Router key or admin session",
                "model, max_tokens, messages, system, tools",
                "Returns an estimated input_tokens count without a provider call."
              ],
              [
                "GET /v1/usage",
                "Router key required",
                "start, end (ISO-8601)",
                "Totals for this key only; timezone required, maximum 366 days."
              ],
              [
                "POST /v1/responses",
                "Router key or admin session",
                "model, input, tools, store=false, stream",
                "Stateful options are rejected; resend the full input."
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest, response.cancel",
                "Invalid key closes with 4401; disconnect does not replay generation."
              ]
            ]
          }
        },
        {
          "title": "Admin diagnostics",
          "table": {
            "headers": [
              "Endpoint",
              "Purpose",
              "Effect"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Check capabilities on one profile",
                "Uses provider quota; does not change model access"
              ],
              [
                "POST /api/admin/routes/preview",
                "Preview candidates and skip reasons",
                "Read-only snapshot; no provider calls or reservations"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Provider health and TTFT",
                "Reads stored logs only"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Proxy cooldowns",
                "Read-only view"
              ]
            ]
          }
        },
        {
          "title": "Routing",
          "bullets": [
            "Profile checks clear INVALID authorization only; rate limits remain.",
            "Active breaker limits persist across restarts.",
            "Adaptive routing selects the least busy profile within a priority.",
            "Affinity uses prompt_cache_key without overriding availability.",
            "Admission queue is opt-in; MYAIROUTER_ADMISSION_QUEUE_SECONDS defaults to 0."
          ]
        }
      ]
    }
  ]
};
