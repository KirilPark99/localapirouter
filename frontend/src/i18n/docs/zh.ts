import { examples } from "./examples";
import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const zh: DocContent = {
  "ui": {
    "searchPlaceholder": "搜索文档（例如 Ollama、Fallback、Fusion、API 密钥）...",
    "noSectionsFound": "未找到匹配的文档小节。",
    "prevSection": "上一小节",
    "nextSection": "下一小节",
    "copied": "已复制！",
    "copy": "复制代码",
    "endpoints": "接口列表",
    "tocTitle": "文档目录"
  },
  "sections": [
    {
      "id": "overview",
      "title": "系统架构概述",
      "group": "intro",
      "description": "选择模型或路由配置。可用性取决于提供商和 API 密钥权限。",
      "subsections": [
        {
          "title": "路由模式特性对比",
          "table": {
            "headers": [
              "模式",
              "model / API",
              "目标"
            ],
            "rows": [
              [
                "直接路由",
                "provider/model",
                "单一提供商模型"
              ],
              [
                "优先回退",
                "route/*",
                "有序模型／配置链"
              ],
              [
                "模型融合 (Fusion)",
                "fusion/*",
                "多模型集成＋评审"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "离散决策原语"
              ],
              [
                "评审路由器",
                "judge/*",
                "评审模型在生成前选择候选模型。"
              ],
              [
                "已保存的提示词",
                "prompt/*",
                "将已保存的提示词应用于配置的目标。"
              ]
            ]
          }
        }
      ],
      "badge": "核心架构",
      "highlights": [
        "企业级安全：基于 ROUTER_MASTER_KEY 的 AES-128-CBC Fernet 密钥加密存储"
      ]
    },
    {
      "id": "quickstart",
      "title": "快速上手指南",
      "group": "intro",
      "description": "创建路由器 API 密钥，用它替换 <ROUTER_API_KEY>，并将 <MODEL_ID> 替换为 GET /v1/models 返回的模型 ID。请求可能消耗提供商的配额。",
      "subsections": [
        {
          "title": "1. cURL 命令行调用",
          "code": {
            "title": "cURL 聊天生成",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI 官方库",
          "code": {
            "title": "Python 客户端（流式）",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript OpenAI 客户端",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
    },
    {
      "id": "models",
      "title": "模型寻址与解析机制",
      "group": "models",
      "description": "多层次模型寻址方案：标准规范名、指定提供商前缀、回退路由别名与融合评审团标识。",
      "subsections": [
        {
          "title": "寻址层级规范",
          "table": {
            "headers": [
              "寻址类型",
              "请求示例",
              "路由行为"
            ],
            "rows": [
              [
                "模型 ID",
                "openai/gpt-oss-20b",
                "使用 /v1/models 返回的完整 ID 指定提供商。原始模型 ID 可能对应多个提供商。"
              ],
              [
                "限定提供商",
                "groq/openai/gpt-oss-20b",
                "强制仅通过指定上游提供商执行"
              ],
              [
                "路由配置",
                "route/coding-fallback",
                "遇到 429/5xx 错误时执行多级优先回退链"
              ],
              [
                "融合配置",
                "fusion/code-jury",
                "并行执行多个模型，由评审模型综合结果"
              ],
              [
                "评审路由器",
                "judge/<slug>",
                "评审模型在生成前选择候选模型。"
              ],
              [
                "已保存的提示词",
                "prompt/<slug>",
                "将已保存的提示词应用于配置的目标。"
              ]
            ]
          }
        },
        {
          "title": "模型类型",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
          ]
        }
      ],
      "badge": "寻址"
    },
    {
      "id": "ollama",
      "title": "Ollama 协议兼容接口",
      "group": "models",
      "description": "使用兼容 Ollama 的接口列出和查看模型。生成内容请使用 OpenAI 兼容 API。",
      "subsections": [
        {
          "title": "cURL · 路由器密钥或管理员会话",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
          }
        },
        {
          "title": "支持的 Ollama 接口列表",
          "table": {
            "headers": [
              "端点",
              "方法",
              "说明"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "以 Ollama 标签格式返回所有活动模型和路由配置"
              ],
              [
                "/api/show",
                "POST",
                "返回模型详细参数、模板信息和上下文长度"
              ],
              [
                "/api/version",
                "GET",
                "返回网关兼容版本信息"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "模型评测与基准数据",
      "group": "models",
      "description": "评分和价格取决于可用数据。缺失值不代表零。",
      "subsections": [
        {
          "title": "评测指标解析",
          "table": {
            "headers": [
              "指标",
              "字段",
              "含义"
            ],
            "rows": [
              [
                "质量指数",
                "intelligence_index",
                "综合编程、数学、推理和指令遵循能力的智能指数"
              ],
              [
                "输出速度",
                "speed_tokens_per_sec",
                "在真实工作负载上测得的流式生成速度中位数"
              ],
              [
                "上下文窗口",
                "context_length",
                "模型架构支持的最大活动输入上下文"
              ],
              [
                "每百万令牌价格",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
              ]
            ]
          }
        }
      ],
      "badge": "基准测试"
    },
    {
      "id": "model-limits",
      "title": "API 速率限制与配额",
      "group": "models",
      "description": "双层速率控制机制：为每个上游凭据设置独立 RPM/TPM 保护账号，同时对下游客户端密钥进行配额与并发监管。",
      "subsections": [
        {
          "title": "双层限流控制逻辑",
          "table": {
            "headers": [
              "层级",
              "对象",
              "可配置参数",
              "达到限额时的行为"
            ],
            "rows": [
              [
                "上游层",
                "提供商凭据",
                "RPM 限额、TPM 限额、最大并发数",
                "跳过忙碌的密钥，转向下一个可用且正常的密钥"
              ],
              [
                "客户端路由层",
                "路由器 API 密钥",
                "RPM、TPM、请求总配额、有效期",
                "向客户端应用返回 HTTP 429（请求过多）"
              ]
            ]
          }
        }
      ],
      "badge": "配额与 RPM"
    },
    {
      "id": "thinking-cot",
      "title": "思维链推理强度 (CoT)",
      "group": "routing",
      "description": "适配器需要令牌预算时，路由器会将 reasoning_effort 转换为预算。支持情况因模型而异。",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "cURL 推理请求",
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
      "badge": "推理强度"
    },
    {
      "id": "direct-routing",
      "title": "直连路由引擎 (Direct)",
      "group": "routing",
      "description": "使用 /v1/models 返回的完整 ID 指定提供商。原始模型 ID 可能对应多个提供商。",
      "subsections": [
        {
          "title": "直连模式调用示例",
          "code": {
            "title": "直接路由请求",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
    },
    {
      "id": "priority-fallback",
      "title": "优先级与回退链路 (Fallback)",
      "group": "routing",
      "description": "当遇到上游 429 限流或 5xx 故障时自动切换的多级回退队列，支持嵌套路由配置、密钥分组与参数覆盖。",
      "subsections": [
        {
          "title": "回退链路工作机制",
          "table": {
            "headers": [
              "功能",
              "配置",
              "优势"
            ],
            "rows": [
              [
                "候选顺序",
                "priority_order",
                "Adaptive 在相同优先级中选择最空闲的配置。"
              ],
              [
                "嵌套配置",
                "candidate_type=\"profile\", target_profile_id",
                "允许共享基础队列，例如将 route/standard 嵌入 route/premium"
              ],
              [
                "凭据分组",
                "credential_group=\"team\"",
                "将回退候选限制为团队密钥，或启用提供商的全部密钥池"
              ],
              [
                "覆盖设置",
                "temperature, thinking_effort",
                "独立于请求，微调各回退步骤的行为"
              ]
            ]
          },
          "description": "路由策略 (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "嵌套链"
    },
    {
      "id": "fusion",
      "title": "模型融合机制 (Model Fusion)",
      "group": "routing",
      "description": "评审模型合并或筛选草稿。一次请求可能触发多次提供商调用。",
      "subsections": [
        {
          "title": "流式评审过程示例",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
          }
        },
        {
          "title": "评审团工作策略",
          "table": {
            "headers": [
              "策略",
              "ID",
              "工作原理"
            ],
            "rows": [
              [
                "模型融合 (Fusion)",
                "synthesize",
                "评审模型合并或筛选草稿。一次请求可能触发多次提供商调用。"
              ],
              [
                "N 选优",
                "best_of_n",
                "比较所有候选草稿，选择评分最高的完整回答"
              ],
              [
                "共识",
                "consensus",
                "整合最佳观点并消除分歧，形成统一回答"
              ],
              [
                "评析与重写",
                "critique_and_rewrite",
                "评析每份草稿的不足，写出更完善的综合回答"
              ]
            ]
          }
        }
      ],
      "badge": "AI 集成"
    },
    {
      "id": "jev-systemone",
      "title": "Jev 快决策 (System One) 引擎",
      "group": "routing",
      "description": "提交 state 和以问题 ID 为键的 questions 对象。在 answers 中按相同 ID 读取结果。提供商可使用原生执行或结构化模拟。",
      "subsections": [
        {
          "title": "决策原语与评估规则",
          "table": {
            "headers": [
              "原语",
              "类型",
              "输出结构"
            ],
            "rows": [
              [
                "choice",
                "类别型",
                "choice, probabilities"
              ],
              [
                "score",
                "数值型",
                "score, probabilities"
              ],
              [
                "noul",
                "布尔型",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "REST 接口规范 (POST /v1/systemone)",
          "code": {
            "title": "System One 决策请求",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Playground 可视化决策工作室与场景预设",
          "bullets": [
            "State 上下文编辑器：输入待评估的完整上下文信息（如客户会话、审计日志、代码审查 Diff、支付交易详情或合规准则）。",
            "可视化原语构建器：轻松增删评估项，一键切换 choice、score、noul 原语类型并配置离散标签，支持无缝切换至底层 Raw JSON 编辑。"
          ]
        }
      ],
      "badge": "⚡ System One 决策",
      "highlights": [
        "三大决策原语：Choice（多选类别概率分布）、Score（量化规则评分）与 Noul（布尔断言决策）"
      ]
    },
    {
      "id": "providers",
      "title": "支持的提供商与免密本地模式",
      "group": "management",
      "description": "自定义 Base URL：支持自建 vLLM, LM Studio, LocalAI 以及各类企业内网兼容网关",
      "subsections": [
        {
          "title": "服务商特性与协议矩阵",
          "table": {
            "headers": [
              "提供商",
              "ID",
              "默认基础 URL",
              "无需密钥",
              "流式输出"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "否",
                "是 (SSE)"
              ],
              [
                "Google Gemini",
                "google",
                "https://generativelanguage.googleapis.com",
                "否",
                "是 (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
                "否",
                "是 (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "否",
                "是 (SSE)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "否",
                "是 (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "否",
                "是 (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "否",
                "是 (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "否",
                "是 (SSE)"
              ]
            ]
          }
        },
        {
          "title": "提供商",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "多提供商",
      "highlights": [
        "免密模式 (Keyless)：连接本地 Ollama (http://localhost:11434) 无需填写伪造 API Key",
        "代理通道绑定：可为每个提供商凭证独立配置专用的 HTTP/SOCKS5 代理"
      ]
    },
    {
      "id": "credentials",
      "title": "上游服务凭证与加密保险库",
      "group": "management",
      "description": "提供商凭据使用 ROUTER_MASTER_KEY 加密。测试配置可能会向提供商发送请求。",
      "subsections": [
        {
          "title": "凭据密钥",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "配置检查只清除 INVALID；速率限制仍然有效。"
          ]
        }
      ],
      "badge": "加密保险库",
      "highlights": [
        "凭证逻辑分组：支持自定义文件夹分组（生产组、预发组、备用池、各业务线）"
      ]
    },
    {
      "id": "api-keys",
      "title": "客户端 API 密钥与访问授权",
      "group": "management",
      "description": "签发、监管并吊销客户端访问令牌 (sk-router-...)，精细配置单密钥速率配额 (RPM/TPM) 及允许调用的模型白名单。",
      "subsections": [
        {
          "title": "客户端密钥参数规范",
          "table": {
            "headers": [
              "字段",
              "类型",
              "默认",
              "描述"
            ],
            "rows": [
              [
                "name",
                "string",
                "必填",
                "便于阅读的客户端或应用名称"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null（不限）",
                "每 60 秒允许的最大 HTTP 请求数"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null（不限）",
                "每 60 秒允许的令牌总数上限"
              ],
              [
                "allowed_models",
                "string[]",
                "[\"*\"]",
                "允许用于推理的模型标识符数组"
              ],
              [
                "expiration_date",
                "ISO 字符串",
                "null（永不过期）",
                "此 UTC 时间之后的请求将返回 HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "优先回退"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "模型融合 (Fusion)"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "评审路由器"
              ]
            ]
          }
        }
      ],
      "badge": "访问管理",
      "highlights": [
        "严格速率配额：精细限制每分钟请求数 (RPM) 与每分钟 Token 吞吐量 (TPM)",
        "有效期自动过期：支持为外包团队、临时测试或演示环境设置自动过期时间戳"
      ]
    },
    {
      "id": "proxies",
      "title": "代理池管理与地域标签路由",
      "group": "management",
      "description": "代理通道绑定：可为每个提供商凭证独立配置专用的 HTTP/SOCKS5 代理",
      "subsections": [
        {
          "title": "代理连接字符串格式示例",
          "code": {
            "title": "支持的代理 URI 格式",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "出口与地理位置",
      "highlights": [
        "全协议支持：完美兼容 HTTP, HTTPS 以及 SOCKS5 (socks5://user:pass@host:port)",
        "国家与地理标签：支持分配 ISO 国家代码（如 US, DE, SG, JP 等），满足合规与跨境访问"
      ]
    },
    {
      "id": "backup-restore",
      "title": "加密备份与全量灾难恢复",
      "group": "system",
      "description": "以加密 JSON 导出或导入提供商、上游凭据和可选的代理。",
      "subsections": [
        {
          "title": "通过 API 导出加密备份包",
          "code": {
            "title": "加密备份端点",
            "lang": "bash",
            "content": examples.backup
          }
        }
      ],
      "badge": "灾难恢复",
      "highlights": [
        "使用 Fernet 加密，密钥由 PBKDF2-HMAC-SHA256 和随机 16 字节盐派生。",
        "备份不包含路由配置和路由器 API 密钥。",
        "将备份合并到目标服务器之前，先预览导入内容。"
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "分析",
      "description": "在分析页面按提供商、模型和流式传输模式筛选，然后打开筛选后的日志查看每次尝试。",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "在控制台查看错误和用量。估算费用不是账单；默认不记录内容。",
          "table": {
            "headers": [
              "字段",
              "含义"
            ],
            "rows": [
              [
                "request_id",
                "请求 ID"
              ],
              [
                "requested_model",
                "请求的模型"
              ],
              [
                "status",
                "结果状态"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "延迟（毫秒）"
              ],
              [
                "input_tokens + output_tokens",
                "令牌总数"
              ],
              [
                "estimated_cost_usd",
                "估算费用（美元）"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "熔断器",
      "description": "可用性取决于凭据、模型、项目和代理的限制。",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "冷却结束后可重试；成功后恢复健康状态。默认可重试错误阈值为 3，冷却时间为 60 秒。",
          "table": {
            "headers": [
              "状态",
              "含义"
            ],
            "rows": [
              [
                "HEALTHY",
                "请求成功后可用"
              ],
              [
                "DEGRADED",
                "检测到错误"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "暂时冷却或限速"
              ],
              [
                "INVALID",
                "身份验证失败；请修复凭据"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "API 参考",
      "group": "system",
      "description": "在此服务器上打开 /openapi.json 查看完整的 HTTP 接口定义。",
      "subsections": [
        {
          "title": "端点路由与鉴权要求清单",
          "table": {
            "headers": [
              "方法",
              "路径",
              "身份验证方案",
              "用途"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "路由器密钥或管理员会话",
                "兼容 OpenAI 的文本和视觉聊天生成（支持流式输出）"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "路由器密钥或管理员会话",
                "以 JSON 发送 model 和 input，返回音频。"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "路由器密钥或管理员会话",
                "以 multipart 表单上传 model 和 file，默认返回 JSON。"
              ],
              [
                "POST",
                "/v1/systemone",
                "路由器密钥或管理员会话",
                "Jev System One 决策引擎：按离散标准评估状态（choice、score、noul）"
              ],
              [
                "POST",
                "/v1/decisions",
                "路由器密钥或管理员会话",
                "决策评估端点 /v1/systemone 的别名"
              ],
              [
                "GET",
                "/v1/models",
                "路由器密钥或管理员会话",
                "列出所有活动模型、别名、回退路由和融合评审组"
              ],
              [
                "POST",
                "/v1/messages",
                "路由器密钥或管理员会话",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "路由器密钥或管理员会话",
                "输入无效或模型不受支持时返回 400；不记录向量。"
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "路由器密钥或管理员会话",
                "返回估算的 input_tokens，不调用提供商。"
              ],
              [
                "GET",
                "/v1/usage",
                "必须使用路由器密钥",
                "仅统计此密钥；须指定时区，最长 366 天。"
              ],
              [
                "POST",
                "/v1/responses",
                "路由器密钥或管理员会话",
                "拒绝有状态选项；请重新发送完整输入。"
              ],
              [
                "WebSocket",
                "/v1/responses",
                "必须使用 Bearer 路由器密钥",
                "密钥无效时以 4401 关闭；断线不会重放生成。"
              ],
              [
                "GET / POST",
                "/api/tags",
                "路由器密钥或管理员会话",
                "以 Ollama 标签格式返回所有活动模型和路由配置"
              ],
              [
                "POST",
                "/api/show",
                "路由器密钥或管理员会话",
                "返回模型详细参数、模板信息和上下文长度"
              ],
              [
                "GET",
                "/api/version",
                "无",
                "Ollama 协议：返回兼容版本标签"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "管理员会话／令牌",
                "列出加密的上游凭据及健康指标"
              ],
              [
                "POST",
                "/api/admin/routes",
                "管理员会话／令牌",
                "创建 Priority Fallback 路由"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "管理员会话／令牌",
                "创建 Model Fusion 配置"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "管理员会话／令牌",
                "实时获取令牌用量、延迟分布和费用"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "管理员会话／令牌",
                "生成以口令保护的加密 JSON 备份归档"
              ],
              [
                "GET",
                "/api/health/ready",
                "无",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "文本转语音",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "音频转录",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "REST 参考",
      "highlights": [
        "Jev System One 决策端点：/v1/systemone, /v1/decisions（离散评估与校准概率）",
        "Ollama 原生协议接口：/api/tags, /api/show, /api/version（兼容各类本地工具）",
        "核心配置控制面：/api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "系统运维与探针：/api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "HTTP 状态码规范与排障指南",
      "group": "system",
      "description": "全面解析网关返回的标准 HTTP 状态码规范、OpenAI 兼容的错误响应体 JSON 结构及常见故障排查诊断指南。",
      "subsections": [
        {
          "title": "常见 HTTP 状态码速查表",
          "table": {
            "headers": [
              "状态",
              "错误名称",
              "可能原因",
              "解决方法"
            ],
            "rows": [
              [
                "400",
                "错误请求",
                "JSON 请求体格式错误或参数类型无效",
                "根据 API 规范检查 JSON 语法和数据类型"
              ],
              [
                "401",
                "未授权",
                "缺少或无效的 Bearer sk-router-... API 密钥",
                "在管理界面生成有效的客户端 API 密钥，并通过 Authorization 请求头传递"
              ],
              [
                "403",
                "禁止访问",
                "客户端密钥存在，但请求的模型不在允许列表中",
                "在客户端密钥设置的 allowed_models 中添加该模型"
              ],
              [
                "404",
                "未找到",
                "路由器数据库中不存在请求的模型标识符",
                "检查 /v1/models，或创建模型映射／回退路由"
              ],
              [
                "422",
                "无法处理的数据",
                "请求字段未通过 Pydantic 验证",
                "查看错误响应详情，找出问题字段及类型不匹配之处"
              ],
              [
                "429",
                "超出速率限制",
                "客户端超过 RPM 或 TPM 配额，或上游返回 429",
                "减少并发请求，或在客户端密钥设置中提高 RPM/TPM 阈值"
              ],
              [
                "502",
                "网关错误",
                "所有上游候选提供商均失败或返回错误",
                "检查上游 API 密钥、网络连接和路由器代理设置"
              ],
              [
                "503",
                "服务不可用",
                "无可用候选项",
                "检查配置是否可用并在冷却期结束后重试。"
              ],
              [
                "504",
                "网关超时",
                "上游提供商响应超过超时阈值",
                "增加模型超时限制，或配置到更快提供商（Groq/Cerebras）的回退路由"
              ]
            ]
          }
        }
      ],
      "badge": "故障排除",
      "highlights": [
        "精准诊断指引：明确标明报错是由于凭据无效、额度耗尽、超时还是路由无可用候选节点"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "环境配置",
      "description": "在项目根目录配置 .env，并妥善保管密钥。",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "变量",
              "用途"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "加密密钥；请保存备份"
              ],
              [
                "ADMIN_PASSWORD",
                "管理员密码（至少 12 个字符）"
              ],
              [
                "JWT_SECRET",
                "JWT 密钥（至少 32 个字符）"
              ],
              [
                "FINGERPRINT_SALT",
                "唯一指纹盐（至少 16 个字符）"
              ],
              [
                "DATABASE_URL",
                "数据库 URL；SQLite 相对路径取决于进程工作目录"
              ],
              [
                "COOKIE_SECURE",
                "安全 Cookie；仅本地 HTTP 可设为 false"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "扩展端点",
      "group": "system",
      "description": "推理、用量与管理诊断。",
      "subsections": [
        {
          "title": "推理",
          "table": {
            "headers": [
              "端点",
              "身份验证",
              "字段",
              "说明"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "路由器密钥或管理员会话",
                "model, input, encoding_format=float, dimensions, user",
                "输入无效或模型不受支持时返回 400；不记录向量。"
              ],
              [
                "POST /v1/messages/count_tokens",
                "路由器密钥或管理员会话",
                "model, max_tokens, messages, system, tools",
                "返回估算的 input_tokens，不调用提供商。"
              ],
              [
                "GET /v1/usage",
                "必须使用路由器密钥",
                "start, end (ISO-8601)",
                "仅统计此密钥；须指定时区，最长 366 天。"
              ],
              [
                "POST /v1/responses",
                "路由器密钥或管理员会话",
                "model, input, tools, store=false, stream",
                "拒绝有状态选项；请重新发送完整输入。"
              ],
              [
                "WebSocket /v1/responses",
                "必须使用 Bearer 路由器密钥",
                "ResponsesRequest, response.cancel",
                "密钥无效时以 4401 关闭；断线不会重放生成。"
              ]
            ]
          }
        },
        {
          "title": "管理诊断",
          "table": {
            "headers": [
              "端点",
              "用途",
              "影响"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "检查一个配置的能力",
                "消耗提供商配额；不改变模型访问权限"
              ],
              [
                "POST /api/admin/routes/preview",
                "预览候选项和跳过原因",
                "只读快照；不调用提供商或预留配额"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "提供商健康状况和 TTFT",
                "仅读取已存日志"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "代理冷却",
                "只读视图"
              ]
            ]
          }
        },
        {
          "title": "路由",
          "bullets": [
            "配置检查只清除 INVALID；速率限制仍然有效。",
            "有效的 circuit breaker 限制在重启后保留。",
            "Adaptive 在相同优先级中选择最空闲的配置。",
            "基于 prompt_cache_key 的亲和性不会覆盖可用性。",
            "准入队列需主动启用；MYAIROUTER_ADMISSION_QUEUE_SECONDS 默认为 0。"
          ]
        }
      ]
    }
  ]
};
