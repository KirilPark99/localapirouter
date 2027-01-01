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
      "description": "Universal self-hosted LLM gateway with Direct, Priority Fallback, Model Fusion, and Jev System One decision engines, multi-provider key pooling, and Ollama compatibility.",
      "subsections": [
        {
          "title": "Routing Modes Comparison",
          "table": {
            "headers": [
              "Mode / Мод",
              "Slug Prefix",
              "Target / Цель",
              "Strategy / Стратегия",
              "Latency / Задержка"
            ],
            "rows": [
              [
                "Direct Routing",
                "none or provider/",
                "Single Provider Model",
                "Round-robin across healthy credentials",
                "Lowest (single hop)"
              ],
              [
                "Priority Fallback",
                "route/*",
                "Ordered Chain of Models/Profiles",
                "Sequential try-next on 429 / 5xx error",
                "Fast on 1st, robust on failure"
              ],
              [
                "Model Fusion",
                "fusion/*",
                "Multi-Model Ensemble + Judge",
                "Parallel execution with consensus synthesis",
                "Higher (multi-model + judge deliberation)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Discrete Decision Primitives",
                "Fast rubric & choice evaluation with calibrated probabilities",
                "Ultra-low / Instant"
              ]
            ]
          }
        }
      ],
      "badge": "Core Architecture",
      "highlights": [
        "4 Routing Engines: Direct, Priority Fallback (nested), Model Fusion (judge ensembles), and Jev System One Decisions",
        "OpenAI API (/v1/chat/completions) & Ollama (/api/tags, /api/show) drop-in compatibility",
        "Enterprise Key Security: AES-128-CBC Fernet encryption with ROUTER_MASTER_KEY",
        "Circuit Breaker fault isolation with automatic recovery & geo-proxy binding"
      ]
    },
    {
      "id": "quickstart",
      "title": "Quickstart Guide",
      "group": "intro",
      "description": "Connect any OpenAI-compatible library, cURL, or local Ollama client to MyAIrouter gateway in seconds.",
      "subsections": [
        {
          "title": "1. cURL Quickstart",
          "code": {
            "title": "cURL Chat Completion",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python Client (Streaming)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript OpenAI Client",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "2-Minute Setup"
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
              "Addressing Type / Тип",
              "Example Request / Пример",
              "Routing Behavior / Поведение"
            ],
            "rows": [
              [
                "Canonical Slug",
                "gemini-2.5-flash",
                "Resolves to highest priority provider with healthy credentials"
              ],
              [
                "Provider-Qualified",
                "openrouter/meta-llama/llama-3.3-70b",
                "Forces execution strictly via specified upstream provider"
              ],
              [
                "Route Profile",
                "route/coding-fallback",
                "Executes multi-tier priority fallback chain on 429/5xx errors"
              ],
              [
                "Fusion Profile",
                "fusion/code-jury",
                "Parallel multi-model execution synthesized by a Judge LLM"
              ]
            ]
          }
        },
        {
          "title": "Model Types: OpenAI Compatible vs ⚡ Jev (System One)",
          "description": "MyAIrouter allows configuring the execution mode for every model in the catalog: default OpenAI compatible or high-speed Jev System One decision engine.",
          "bullets": [
            "Default Model Type ('openai'): Standard conversational generation, reasoning tokens, and streaming across OpenAI, Gemini, Anthropic, Ollama, etc.",
            "Jev Mode ('jev'): Fast System One decision evaluation against discrete criteria (choice, score, noul) with calibrated probabilities.",
            "Native Execution vs Emulation: Native providers (drex.nace, experientiallabs) receive zero-overhead direct payloads; general LLMs (GPT, Claude, Gemini, Groq) run via automatic structured JSON emulation.",
            "Catalog Management: Filter models with quick chips ('All Types', 'OpenAI', '⚡ Jev'), edit single models, or use the batch modal ('Set Model Type') in the UI.",
            "API Exposure: The model_type field ('openai' | 'jev') is exposed in GET /v1/models and GET /v1/models/{id}."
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
          "title": "Ollama CLI Integration",
          "code": {
            "title": "Bash / Terminal",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Supported Ollama Endpoints",
          "table": {
            "headers": [
              "Endpoint / Эндпоинт",
              "Method / Метод",
              "Description / Описание"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Returns list of all active models and route profiles formatted as Ollama tags"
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
      ],
      "badge": "Drop-in Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Ratings & Benchmarks",
      "group": "models",
      "description": "Automated Artificial Analysis metrics: Quality Index (0-100), generation speed (tok/s), token pricing, and context limits.",
      "subsections": [
        {
          "title": "Benchmark Metrics",
          "table": {
            "headers": [
              "Metric / Показатель",
              "Range / Диапазон",
              "Description / Значение"
            ],
            "rows": [
              [
                "Quality Index",
                "0 — 100",
                "Composite intelligence index based on coding, math, reasoning, and instruction following"
              ],
              [
                "Output Speed",
                "10 — 300+ tok/s",
                "Median streaming completion velocity measured on real workloads"
              ],
              [
                "Context Window",
                "4K — 2M+ tokens",
                "Maximum active input context supported by the model architecture"
              ],
              [
                "Pricing (1M tokens)",
                "$0.05 — $60.00",
                "Estimated blended cost per million prompt and completion tokens"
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
              "Layer / Уровень",
              "Target / Объект",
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
      "description": "Universal reasoning_effort parameter with automatic cross-provider translation for OpenAI, Anthropic, Google Gemini, and Groq.",
      "subsections": [
        {
          "title": "Universal Reasoning Example",
          "code": {
            "title": "cURL Reasoning Request",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Provider Translation Matrix",
          "table": {
            "headers": [
              "Standard Parameter",
              "Anthropic Claude",
              "Google Gemini",
              "Groq / DeepSeek"
            ],
            "rows": [
              [
                "low",
                "thinking: { budget_tokens: 1024 }",
                "thinkingBudget: 1024",
                "reasoning_effort: low"
              ],
              [
                "medium",
                "thinking: { budget_tokens: 4096 }",
                "thinkingBudget: 4096",
                "reasoning_effort: medium"
              ],
              [
                "high",
                "thinking: { budget_tokens: 8192 }",
                "thinkingBudget: 8192",
                "reasoning_effort: high"
              ],
              [
                "none",
                "thinking: disabled",
                "thinkingBudget: 0",
                "reasoning_format: none"
              ]
            ]
          }
        }
      ],
      "badge": "Reasoning Effort"
    },
    {
      "id": "direct-routing",
      "title": "Direct Routing Engine",
      "group": "routing",
      "description": "Ultra-fast direct routing targeting a specific upstream model with round-robin key balancing and intra-provider failover.",
      "subsections": [
        {
          "title": "Addressing Code Sample",
          "code": {
            "title": "Direct Routing Requests",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Low Latency"
    },
    {
      "id": "priority-fallback",
      "title": "Priority & Fallback Chains",
      "group": "routing",
      "description": "Multi-tier fallback queues across models and providers on 429 quota exhaustion or 5xx server outages, with nested profiles and key groups.",
      "subsections": [
        {
          "title": "Fallback Mechanics",
          "table": {
            "headers": [
              "Feature / Возможность",
              "Configuration / Настройка",
              "Benefit / Преимущество"
            ],
            "rows": [
              [
                "Candidate Sequence",
                "Ordered list (Candidate 1 -> 2 -> 3)",
                "Ensures primary low-cost models are tried first before expensive fallbacks"
              ],
              [
                "Nested Profiles",
                "candidate_type: 'profile'",
                "Allows sharing base queues (e.g. embed route/standard inside route/premium)"
              ],
              [
                "Credential Groups",
                "credential_group: 'folder_name' or 'all'",
                "Restricts fallback candidate to team keys or enables full provider pool"
              ],
              [
                "Overrides",
                "temperature, context_length, reasoning",
                "Fine-tunes behavior per fallback step independently of request"
              ]
            ]
          }
        }
      ],
      "badge": "Nested Chains"
    },
    {
      "id": "fusion",
      "title": "Model Fusion (Ensembles)",
      "group": "routing",
      "description": "Execute multiple LLMs in parallel and synthesize the definitive response using a Judge model with real-time reasoning streaming.",
      "subsections": [
        {
          "title": "Streaming Deliberation Example",
          "code": {
            "title": "SSE Fusion Stream",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Judge Strategies",
          "table": {
            "headers": [
              "Strategy / Стратегия",
              "ID",
              "Operation / Принцип работы"
            ],
            "rows": [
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
      "description": "Ultra-fast System One decision engine for autonomous agents, classification, guardrails, and structured scoring against discrete rubrics with calibrated probability distributions.",
      "subsections": [
        {
          "title": "Decision Primitives & Rubrics",
          "table": {
            "headers": [
              "Primitive / Примитив",
              "Type / Тип",
              "Output Structure",
              "Description & Usage / Назначение"
            ],
            "rows": [
              [
                "choice",
                "Categorical / Категориальный",
                "probabilities: {option: float}, choice: string",
                "Calculates calibrated probability distribution across discrete options (e.g. intent routing, priority triage, sentiment)."
              ],
              [
                "score",
                "Quantitative / Числовой",
                "score: float, confidence: float",
                "Computes a numerical score within a defined rubric range (e.g. risk score 0.0-1.0, quality rating 1-5)."
              ],
              [
                "noul",
                "Binary / Булево",
                "value: bool, confidence: float",
                "Evaluates a strict boolean assertion or safety guardrail condition with associated confidence."
              ]
            ]
          }
        },
        {
          "title": "REST API Specification (POST /v1/systemone)",
          "code": {
            "title": "System One Decision Request",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Native Execution vs Intelligent Emulation",
          "bullets": [
            "Native Zero-Delay Routing: Providers specializing in System One decisions (such as drex.nace, experientiallabs, typesafe.ai) receive pass-through requests with minimal latency overhead.",
            "Universal LLM Structured Emulation: If a general conversational model (e.g. gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, or local ollama) has model_type='jev', MyAIrouter automatically converts the state and questions into a strict structured JSON schema prompt, validates probability constraints, and normalizes output into the compliant Jev envelope.",
            "Transparent Chat Compatibility: Standard POST /v1/chat/completions accepts Jev-style requests and automatically returns decision payloads, enabling drop-in integration with existing SDKs.",
            "Alias Support: Both POST /v1/systemone and POST /v1/decisions are public and serve identical functionality."
          ]
        },
        {
          "title": "Playground Studio & Visual Presets",
          "bullets": [
            "Dedicated Studio Mode: Access the '⚡ Jev (System One)' tab in the web console (/playground) to test discrete decision models interactively.",
            "State Context Editor: Provide rich context (user profiles, audit logs, code diffs, financial transactions, or policy documents) for the decision engine.",
            "Visual Question Builder: Add questions, configure primitive types (choice, score, noul), and specify discrete options with live validation or toggle to raw JSON.",
            "4 Built-in Presets: Instant one-click templates for Customer Support Escalation, Content Moderation Guardrails, PR Code Review, and Financial Fraud Risk.",
            "Live Analytics & Export: Real-time calibrated probability distribution bar charts, confidence gauges, and instant code export for cURL, Python SDK, and Node.js."
          ]
        }
      ],
      "badge": "⚡ System One Decisions",
      "highlights": [
        "System One Decision Engine: Sub-second rubric & classification evaluation with calibrated probabilities",
        "3 Decision Primitives: Choice (categorical distribution), Score (quantitative metric), and Noul (binary assertion)",
        "Dedicated Endpoints: POST /v1/systemone, POST /v1/decisions, and transparent POST /v1/chat/completions support",
        "Native Zero-Delay Routing for Jev providers + intelligent structured JSON emulation fallback for any LLM",
        "Interactive Playground Studio: State Context, Visual Builder, 4 Presets, probability charts, and multi-language code export"
      ]
    },
    {
      "id": "providers",
      "title": "Supported Providers & Keyless Mode",
      "group": "management",
      "description": "Native integration with 12+ cloud LLM providers and local inference runtimes, featuring Keyless Mode for self-hosted Ollama instances.",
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
                "gemini",
                "https://generativelanguage.googleapis.com",
                "No",
                "Yes (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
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
                "Ollama (Local)",
                "ollama",
                "http://localhost:11434",
                "Yes",
                "Yes (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "No",
                "Yes (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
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
          "title": "Configuring Local Ollama Keyless Mode",
          "code": {
            "title": "Add Ollama via API or UI",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Multi-Provider",
      "highlights": [
        "Full support for OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Keyless Mode: Connect local Ollama (http://localhost:11434) without requiring mock API keys",
        "Custom Base URL support for vLLM, LM Studio, and OpenAI-compatible corporate gateways",
        "Dedicated HTTP/SOCKS5 proxy binding per provider credential"
      ]
    },
    {
      "id": "credentials",
      "title": "Upstream Credentials & Key Vault",
      "group": "management",
      "description": "Bank-grade encrypted storage for upstream LLM provider API keys, featuring health checks, auto-disable, and group tagging.",
      "subsections": [
        {
          "title": "Triggering Health Verification",
          "code": {
            "title": "Health Check Endpoint",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Encrypted Vault",
      "highlights": [
        "AES-128-CBC Fernet symmetric encryption: keys are encrypted before SQLite insertion",
        "Key Masking: Raw secrets are never exposed in UI or logs (displays e.g. sk-ant...7a9f)",
        "Proactive Health Checks: Automatic ping testing against provider validation endpoints",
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
                "null (all models)",
                "Array of model slugs permitted for inference"
              ],
              [
                "expires_at",
                "ISO string",
                "null (never)",
                "UTC timestamp after which requests return HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Access Governance",
      "highlights": [
        "SHA-256 One-Way Hash: Secret keys are never stored in plaintext and cannot be extracted from database",
        "Rate Limiting: Granular limits on Requests Per Minute (RPM) and Tokens Per Minute (TPM)",
        "Model Whitelisting: Restrict specific keys to defined models (e.g. ['gpt-4o', 'fusion/code-jury'])",
        "Automatic Expiry: Set expiration dates for contract teams, interns, or temporary demo deployments"
      ]
    },
    {
      "id": "proxies",
      "title": "Proxy Management & Geo-Tagging",
      "group": "management",
      "description": "Route upstream traffic through authenticated HTTP and SOCKS5 proxies with automatic latency benchmarking and regional country tags.",
      "subsections": [
        {
          "title": "Proxy Format Examples",
          "code": {
            "title": "Supported Proxy URI Formats",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Egress & Geo",
      "highlights": [
        "Full Protocol Support: HTTP, HTTPS, and SOCKS5 (socks5://user:pass@host:port)",
        "Country / Geo Flags: Assign ISO codes (US, DE, SG, JP) to match provider regional requirements",
        "Latency Benchmarking: Real-time round-trip time (RTT) test on every proxy save and health check",
        "Per-Credential Isolation: Assign dedicated proxies to individual API keys or entire providers"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Encrypted Backup & Disaster Recovery",
      "group": "system",
      "description": "Export or import providers, upstream credentials and optional proxies as encrypted JSON.",
      "subsections": [
        {
          "title": "Export Backup via CLI",
          "code": {
            "title": "Encrypted Backup Endpoint",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Disaster Recovery",
      "highlights": [
        "Fernet encryption with a PBKDF2-HMAC-SHA256 key and a random 16-byte salt.",
        "The backup does not include routing profiles or router API keys.",
        "Preview the import before merging it into the target server.",
        "Zero Vendor Lock-in: Easily migrate routers across VPS nodes, Docker containers, or cloud regions"
      ]
    },
    {
      "id": "analytics",
      "title": "Analytics, Logs & Trace Inspector",
      "group": "system",
      "description": "End-to-end traffic telemetry with token accounting, live spend estimation, latency charts, and interactive Waterfall trace inspection.",
      "subsections": [
        {
          "title": "Log Entry Schema",
          "table": {
            "headers": [
              "Field",
              "Type",
              "Description"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Unique identifier for the inference request transaction"
              ],
              [
                "timestamp",
                "ISO 8601",
                "UTC start time when client request was received"
              ],
              [
                "client_key_id",
                "string",
                "ID of the authorizing client API key (or 'master' / 'anon')"
              ],
              [
                "model_requested",
                "string",
                "Raw model parameter received in the client payload"
              ],
              [
                "model_resolved",
                "string",
                "Canonical model slug and provider that fulfilled the request"
              ],
              [
                "status_code",
                "integer",
                "Final HTTP response status returned to client (e.g. 200, 429, 502)"
              ],
              [
                "latency_ms",
                "float",
                "Total end-to-end response duration in milliseconds"
              ],
              [
                "prompt_tokens",
                "integer",
                "Token count of input messages"
              ],
              [
                "completion_tokens",
                "integer",
                "Token count of generated response (including reasoning)"
              ],
              [
                "cost_usd",
                "float",
                "Calculated monetary cost based on upstream token tariffs"
              ]
            ]
          }
        }
      ],
      "badge": "Observability",
      "highlights": [
        "Three-Fold Token Accounting: Prompt tokens, completion tokens, and reasoning tokens tracked independently",
        "Waterfall Failover Inspector: Step-by-step visual breakdown of every hop, timeout, and retry attempt",
        "Financial Spend Meter: Real-time USD cost estimation based on provider input/output pricing",
        "Exportable Audit Trail: Filter and download request logs by status code, client key, model, or date range"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker & Fault Isolation",
      "group": "system",
      "description": "Finite-state machine that stops traffic to failing or overloaded upstream providers, protecting client applications and restoring service seamlessly.",
      "subsections": [
        {
          "title": "FSM State Lifecycle",
          "table": {
            "headers": [
              "Transition",
              "Condition",
              "Action Taken"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 consecutive failures (5xx / Timeout)",
                "Trip circuit breaker; mark credential unavailable; start 30s timer"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Cooldown timer (30s) expires",
                "Allow 1 probe request through to verify upstream availability"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Probe succeeds with HTTP 200",
                "Reset failure count to 0; restore credential to active rotation pool"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Probe fails or times out",
                "Restart 30s cooldown timer; keep credential isolated"
              ]
            ]
          }
        }
      ],
      "badge": "Resilience Engine",
      "highlights": [
        "3 Operational States: CLOSED (healthy, traffic flows), OPEN (broken, traffic diverted), HALF-OPEN (testing recovery)",
        "Error Trip Condition: Triggers automatically after 5 consecutive 5xx errors or network timeouts",
        "Cooling Down Period: Holds traffic away from broken endpoints for 30 seconds before sending a single probe",
        "Transparent Client Experience: Next candidate in Priority Fallback takes over immediately with zero client error"
      ]
    },
    {
      "id": "api-reference",
      "title": "Complete API Endpoint Reference",
      "group": "system",
      "description": "Comprehensive index of all public inference and administrative REST endpoints provided by the MyAIrouter server.",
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
                "Bearer sk-router-...",
                "OpenAI-compatible text & vision chat completion (streaming supported)"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Send model and input as JSON. Returns audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Upload model and file as multipart form data. Returns JSON by default."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One decision engine: evaluate state against discrete criteria (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Alias for /v1/systemone decision evaluation endpoint"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "List all active models, aliases, fallback routes, and fusion juries"
              ],
              [
                "GET",
                "/api/tags",
                "Optional / None",
                "Ollama protocol: enumerate locally installed and routed models"
              ],
              [
                "POST",
                "/api/show",
                "Optional / None",
                "Ollama protocol: inspect model architecture, parameters, and license"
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
              ]
            ]
          }
        },
        {
          "title": "Text to speech",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Audio transcription",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST Reference",
      "highlights": [
        "OpenAI Ingest: /v1/chat/completions, /v1/models (full drop-in client compatibility)",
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
      "description": "Detailed breakdown of HTTP status codes returned by the router, JSON error envelope specifications, and actionable troubleshooting steps.",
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
        "Standard OpenAI Error Schema: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Clear Distinction: Differentiates client misconfigurations (4xx) from upstream provider failures (502/504)",
        "Actionable Diagnostics: Specific error messages indicate whether failure was caused by quota, auth, or model resolution",
        "Rate Limit Backoff: 429 responses provide clear retry hints for RPM and TPM rate limit windows"
      ]
    },
    {
      "id": "env-config",
      "title": "Environment Variables & Deployment",
      "group": "system",
      "description": "Configuration options for hosting MyAIrouter in production with Docker, PostgreSQL, systemd, and custom security settings.",
      "subsections": [
        {
          "title": "Key Environment Variables",
          "table": {
            "headers": [
              "Variable",
              "Default",
              "Required",
              "Description"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(generated on first run)",
                "Recommended",
                "32-byte Base64 key for Fernet symmetric encryption of all API secrets"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "No",
                "Async SQLAlchemy connection string (e.g. postgresql+asyncpg://user:pass@host/db)"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "No",
                "Network interface IP to bind the HTTP server listener"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "No",
                "TCP port on which the router receives inference and admin traffic"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "No",
                "Logging verbosity: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "No",
                "Default timeout in seconds for upstream provider requests before fallback"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "No",
                "Allowed origins for Cross-Origin Resource Sharing headers"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "No",
                "Target host URL for discovering and routing to local Ollama models"
              ]
            ]
          }
        },
        {
          "title": "Production Docker Compose Example",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Deployment",
      "highlights": [
        "ROUTER_MASTER_KEY: Critical 32-byte base64 key used to encrypt all provider credentials at rest",
        "DATABASE_URL: Switch from default SQLite (sqlite+aiosqlite:///router.db) to high-concurrency PostgreSQL",
        "CORS_ORIGINS: Comma-separated list of allowed origins for secure frontend web client access",
        "OLLAMA_BASE_URL: Default discovery URL for local or remote Ollama daemon (defaults to http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Extended API & Admin Endpoints",
      "group": "models",
      "description": "New inference, accounting and administrative endpoints added by the Sub2API integration plan. Unsupported operations are rejected explicitly before reaching a provider.",
      "badge": "Updated",
      "highlights": [
        "New inference endpoints for embeddings, token counting, per-key usage and native Responses",
        "Explicit pre-flight validation and bounded periods",
        "Administrative capabilities probe and route preview",
        "Circuit-breaker quota persistence across restarts"
      ],
      "subsections": [
        {
          "title": "Inference endpoints and limits",
          "table": {
            "headers": [
              "Endpoint",
              "Auth",
              "Supported fields",
              "Errors / notes"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Router API key",
                "model, input, encoding_format='float', dimensions",
                "400 for unsupported model or invalid input; 502 on malformed batch; vectors are never logged"
              ],
              [
                "POST /v1/messages/count_tokens",
                "Router API key",
                "model, messages, system, tools",
                "Returns input_tokens and estimated=true; never calls a provider"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Only the authenticated key's totals; maximum period is 366 days"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "previous_response_id, conversation, background=true and store=true are rejected with HTTP 400"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Close code 4401 without valid key; disconnect never replays a generation"
              ]
            ]
          }
        },
        {
          "title": "Admin diagnostics, probes and route preview",
          "table": {
            "headers": [
              "Endpoint",
              "Purpose",
              "Side effects"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Run selected capability checks on one profile",
                "Consumes real profile quota; never changes model access"
              ],
              [
                "POST /api/admin/routes/preview",
                "Preview candidate order and skip reasons",
                "Read-only snapshot; zero upstream sends or reservations"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Passive provider health and TTFT statistics",
                "Reads stored logs only; never calls providers"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Read-only view of proxy failure cooldowns"
              ]
            ]
          }
        },
        {
          "title": "Routing policies and breaker persistence",
          "bullets": [
            "Profile checks clear INVALID authorization only; active rate limits survive.",
            "Active circuit breaker limits persist in SQLite and are restored on startup.",
            "Adaptive strategy picks the least busy profile within the same priority.",
            "Soft session affinity follows prompt_cache_key and never overrides availability.",
            "Admission queue is opt-in via MYAIROUTER_ADMISSION_QUEUE_SECONDS (default 0)."
          ]
        }
      ]
    }
  ]
};
