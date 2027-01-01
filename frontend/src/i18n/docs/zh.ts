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
      "description": "自托管通用大模型网关，内置直连、优先级回退、模型融合与 Jev 快决策四大引擎，支持多提供商密钥池和 Ollama 协议兼容。",
      "subsections": [
        {
          "title": "路由模式特性对比",
          "table": {
            "headers": [
              "模式",
              "标识符前缀",
              "目标",
              "策略",
              "延迟"
            ],
            "rows": [
              [
                "直接路由",
                "无前缀或 provider/",
                "单一提供商模型",
                "在正常凭据间轮询",
                "最低（单跳）"
              ],
              [
                "优先回退",
                "route/*",
                "有序模型／配置链",
                "出现 429／5xx 错误时依次尝试下一候选",
                "首次成功时快速，失败时可靠"
              ],
              [
                "模型融合 (Fusion)",
                "fusion/*",
                "多模型集成＋评审",
                "并行执行并综合共识",
                "较高（多模型＋评审推理）"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "离散决策原语",
                "快速评估标准和选项，并提供校准概率",
                "极低／即时"
              ]
            ]
          }
        }
      ],
      "badge": "核心架构",
      "highlights": [
        "四大路由引擎：直连路由、优先级回退（支持嵌套）、模型融合评审团与 Jev 快决策 (System One)",
        "完美兼容 OpenAI API (/v1/chat/completions) 与 Ollama (/api/tags, /api/show)",
        "企业级安全：基于 ROUTER_MASTER_KEY 的 AES-128-CBC Fernet 密钥加密存储",
        "断路器自动隔离故障节点，支持健康检测自愈与独立代理绑定"
      ]
    },
    {
      "id": "quickstart",
      "title": "快速上手指南",
      "group": "intro",
      "description": "使用任何兼容 OpenAI 的客户端库或 cURL 连接 MyAIrouter 网关，也可通过 Ollama 客户端查看模型。",
      "subsections": [
        {
          "title": "1. cURL 命令行调用",
          "code": {
            "title": "cURL 聊天生成",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI 官方库",
          "code": {
            "title": "Python 客户端（流式）",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript OpenAI 客户端",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "2 分钟设置"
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
                "规范标识符",
                "gemini-2.5-flash",
                "选择具有正常凭据的最高优先级提供商"
              ],
              [
                "限定提供商",
                "openrouter/meta-llama/llama-3.3-70b",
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
              ]
            ]
          }
        },
        {
          "title": "模型执行类型：OpenAI 兼容模式 vs ⚡ Jev 快决策",
          "description": "MyAIrouter 支持为模型目录中的每一款模型独立配置执行模式：默认的 OpenAI 兼容模式或高并发 Jev System One 快速决策引擎。",
          "bullets": [
            "默认模型类型 ('openai')：支持标准的多轮对话、思维链推理与流式响应（涵盖 OpenAI、Gemini、Anthropic、Ollama 等）。",
            "Jev 决策模式 ('jev')：专用于 System One 快速离散评估（choice 选项、score 评分、noul 判定）并输出校准概率分布。",
            "原生执行与智能模拟：原生 Jev 服务商（drex.nace、experientiallabs）享受零延迟直传；通用大模型（GPT、Claude、Gemini、Groq）自动通过结构化 JSON 提示词无缝模拟。",
            "目录快捷管理：支持筛选标签（'All Types'、'OpenAI'、'⚡ Jev'）、单模型弹窗编辑与批量批量切换（'Set Model Type'）。",
            "API 字段支持：GET /v1/models 与 GET /v1/models/{id} 接口均完整返回 model_type 属性。"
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
          "title": "使用 Ollama CLI 访问网关",
          "code": {
            "title": "Bash／终端",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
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
      ],
      "badge": "即插即用 Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "模型评测与基准数据",
      "group": "models",
      "description": "自动集成 Artificial Analysis 基准数据：综合质量评分 (0-100)、生成速度 (token/s)、百万 Token 价格与上下文窗口。",
      "subsections": [
        {
          "title": "评测指标解析",
          "table": {
            "headers": [
              "指标",
              "范围",
              "含义"
            ],
            "rows": [
              [
                "质量指数",
                "0 — 100",
                "综合编程、数学、推理和指令遵循能力的智能指数"
              ],
              [
                "输出速度",
                "10 — 300+ tok/s",
                "在真实工作负载上测得的流式生成速度中位数"
              ],
              [
                "上下文窗口",
                "4K — 2M+ 令牌",
                "模型架构支持的最大活动输入上下文"
              ],
              [
                "每百万令牌价格",
                "$0.05 — $60.00",
                "每百万输入和输出令牌的估算综合费用"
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
      "description": "通用的 reasoning_effort 推理参数，自动在 OpenAI、Anthropic Claude、Google Gemini 和 Groq 间进行双向协议翻译。",
      "subsections": [
        {
          "title": "推理参数请求示例",
          "code": {
            "title": "cURL 推理请求",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "各厂商参数映射矩阵",
          "table": {
            "headers": [
              "标准参数",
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
      "badge": "推理强度"
    },
    {
      "id": "direct-routing",
      "title": "直连路由引擎 (Direct)",
      "group": "routing",
      "description": "高性能直连调用指定模型，支持多密钥轮询负载均衡以及上游遭遇 429 时的同提供商内自动重试切换。",
      "subsections": [
        {
          "title": "直连模式调用示例",
          "code": {
            "title": "直接路由请求",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "低延迟"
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
                "有序列表（候选 1 -> 2 -> 3）",
                "先尝试低成本主模型，再使用昂贵的回退模型"
              ],
              [
                "嵌套配置",
                "candidate_type: 'profile'",
                "允许共享基础队列，例如将 route/standard 嵌入 route/premium"
              ],
              [
                "凭据分组",
                "credential_group: 'folder_name' or 'all'",
                "将回退候选限制为团队密钥，或启用提供商的全部密钥池"
              ],
              [
                "覆盖设置",
                "temperature, context_length, reasoning",
                "独立于请求，微调各回退步骤的行为"
              ]
            ]
          }
        }
      ],
      "badge": "嵌套链"
    },
    {
      "id": "fusion",
      "title": "模型融合机制 (Model Fusion)",
      "group": "routing",
      "description": "多模型并发并行执行，由指定的评审模型 (Judge) 对候选草稿进行评优、共识提炼或批判重写，并实时流式传输评审思考链。",
      "subsections": [
        {
          "title": "流式评审过程示例",
          "code": {
            "title": "SSE 融合流",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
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
      "description": "超高速 System One 快速决策引擎，面向自主智能体、意图分类、安全护栏与结构化规则评分，输出精确校准的概率分布。",
      "subsections": [
        {
          "title": "决策原语与评估规则",
          "table": {
            "headers": [
              "原语",
              "类型",
              "输出结构",
              "说明与用途"
            ],
            "rows": [
              [
                "choice",
                "类别型",
                "probabilities: {option: float}, choice: string",
                "计算离散选项的校准概率分布，例如意图路由、优先级分类和情感分析。"
              ],
              [
                "score",
                "数值型",
                "score: float, confidence: float",
                "按指定评分标准计算数值，例如风险评分 0.0-1.0、质量评分 1-5。"
              ],
              [
                "noul",
                "布尔型",
                "value: bool, confidence: float",
                "评估严格的布尔断言或安全防护条件，并给出置信度。"
              ]
            ]
          }
        },
        {
          "title": "REST 接口规范 (POST /v1/systemone)",
          "code": {
            "title": "System One 决策请求",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "原生执行与智能模拟回退机制",
          "bullets": [
            "原生零延迟直通：针对原生支持 System One 决策架构的服务商（如 drex.nace、experientiallabs、typesafe.ai），网关直接透传专属协议，确保极致响应速度。",
            "通用大模型结构化模拟：当将普通模型（如 gemini-2.5-flash、gpt-4o-mini、claude-3-5-haiku 或本地 ollama）标记为 model_type='jev' 时，网关自动注入严密的结构化 JSON Prompt，校准概率分布并封装为标准决策对象。",
            "兼容 OpenAI Chat 端点：标准 POST /v1/chat/completions 接口可无缝接收 Jev 负载并自动按决策格式返回，现有 SDK 无需任何修改即可平滑接入。",
            "双路由别名支持：POST /v1/systemone 与 POST /v1/decisions 完全等价，均可作为决策接口的主入口。"
          ]
        },
        {
          "title": "Playground 可视化决策工作室与场景预设",
          "bullets": [
            "专属工作室模式：在 Web 控制台的 /playground 页面直接切换至 '⚡ Jev (System One)' 模式进行离散决策交互调试。",
            "State 上下文编辑器：输入待评估的完整上下文信息（如客户会话、审计日志、代码审查 Diff、支付交易详情或合规准则）。",
            "可视化原语构建器：轻松增删评估项，一键切换 choice、score、noul 原语类型并配置离散标签，支持无缝切换至底层 Raw JSON 编辑。",
            "内置4大场景预设：提供客服工单流转、内容安全审核、PR 代码合规审查、金融交易欺诈拦截等开箱即用的工业级预设。",
            "实时概率图表与多语言代码导出：提供校准概率条形图、置信度指标盘与 cURL、Python、Node.js 快速接入代码生成。"
          ]
        }
      ],
      "badge": "⚡ System One 决策",
      "highlights": [
        "System One 极速决策引擎：面向分类、安全与合规审计的高并发评估，输出高精度校准概率",
        "三大决策原语：Choice（多选类别概率分布）、Score（量化规则评分）与 Noul（布尔断言决策）",
        "专用 REST 接口：POST /v1/systemone、POST /v1/decisions，并无缝兼容标准 POST /v1/chat/completions",
        "原生直连零延迟：原生 Jev 平台直通透传，通用 LLM 自动激活高质量结构化 JSON 提示词模拟回退",
        "Playground 可视化决策工作室：支持 State 上下文编辑、可视化问题构建器、4大场景预设及多语言代码导出"
      ]
    },
    {
      "id": "providers",
      "title": "支持的提供商与免密本地模式",
      "group": "management",
      "description": "原生支持 12+ 主流云端大模型服务商与本地推理引擎，特设免密模式无缝接入自建 Ollama 实例。",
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
                "gemini",
                "https://generativelanguage.googleapis.com",
                "否",
                "是 (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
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
                "Ollama（本地）",
                "ollama",
                "http://localhost:11434",
                "是",
                "是 (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "否",
                "是 (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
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
          "title": "配置本地 Ollama 免密直连",
          "code": {
            "title": "通过 API 或界面添加 Ollama",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "多提供商",
      "highlights": [
        "全面支持 OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter 等主流平台",
        "免密模式 (Keyless)：连接本地 Ollama (http://localhost:11434) 无需填写伪造 API Key",
        "自定义 Base URL：支持自建 vLLM, LM Studio, LocalAI 以及各类企业内网兼容网关",
        "代理通道绑定：可为每个提供商凭证独立配置专用的 HTTP/SOCKS5 代理"
      ]
    },
    {
      "id": "credentials",
      "title": "上游服务凭证与加密保险库",
      "group": "management",
      "description": "银行级加密存储各类大模型上游 API Key，具备自动健康巡检、故障自动下线以及分组管理功能。",
      "subsections": [
        {
          "title": "手动触发凭证健康检查",
          "code": {
            "title": "健康检查端点",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "加密保险库",
      "highlights": [
        "AES-128-CBC Fernet 对称加密：入库前自动全密文存储，内存按需解密",
        "安全密钥脱敏：前端及日志永久脱敏展示（例如 sk-ant...7a9f），严防泄露",
        "主动健康巡检：一键与定时探活验证 API Key 有效性与可用配额",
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
                "null（所有模型）",
                "允许用于推理的模型标识符数组"
              ],
              [
                "expires_at",
                "ISO 字符串",
                "null（永不过期）",
                "此 UTC 时间之后的请求将返回 HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "访问管理",
      "highlights": [
        "SHA-256 单向哈希：数据库仅持久化密钥散列值，明文仅在创建瞬间展示一次",
        "严格速率配额：精细限制每分钟请求数 (RPM) 与每分钟 Token 吞吐量 (TPM)",
        "模型访问白名单：限定该密钥仅能调用指定模型或路由画像，防止未授权消耗",
        "有效期自动过期：支持为外包团队、临时测试或演示环境设置自动过期时间戳"
      ]
    },
    {
      "id": "proxies",
      "title": "代理池管理与地域标签路由",
      "group": "management",
      "description": "通过支持身份认证的 HTTP/SOCKS5 代理调度上游流量，内置实时延迟探测与国家区域标签，轻松突破地域限制。",
      "subsections": [
        {
          "title": "代理连接字符串格式示例",
          "code": {
            "title": "支持的代理 URI 格式",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "出口与地理位置",
      "highlights": [
        "全协议支持：完美兼容 HTTP, HTTPS 以及 SOCKS5 (socks5://user:pass@host:port)",
        "国家与地理标签：支持分配 ISO 国家代码（如 US, DE, SG, JP 等），满足合规与跨境访问",
        "实时延迟基准测试：添加与巡检时自动测试握手 RTT 往返耗时，直观标注优劣",
        "按凭证独立绑定：可为特定的 API Key 单独绑定代理，实现多账号多出口 IP 隔离"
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
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "灾难恢复",
      "highlights": [
        "使用 Fernet 加密，密钥由 PBKDF2-HMAC-SHA256 和随机 16 字节盐派生。",
        "备份不包含路由配置和路由器 API 密钥。",
        "将备份合并到目标服务器之前，先预览导入内容。",
        "无云端依赖：纯自托管离线迁移，秒级实现跨机房、跨 VPS 或 Docker 容器的高可用平滑迁移"
      ]
    },
    {
      "id": "analytics",
      "title": "实时指标、日志与链路追踪",
      "group": "system",
      "description": "端到端流量监控与遥测体系：实时 Token 精准核算、费用预估、各层延迟时序图，以及直观的瀑布流重试追踪。",
      "subsections": [
        {
          "title": "请求日志字段规范",
          "table": {
            "headers": [
              "字段",
              "类型",
              "描述"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "推理请求事务的唯一标识符"
              ],
              [
                "timestamp",
                "ISO 8601",
                "收到客户端请求时的 UTC 时间"
              ],
              [
                "client_key_id",
                "string",
                "授权客户端 API 密钥的 ID，或 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "客户端请求中的原始 model 参数"
              ],
              [
                "model_resolved",
                "string",
                "实际处理请求的规范模型标识符和提供商"
              ],
              [
                "status_code",
                "integer",
                "返回客户端的最终 HTTP 状态，例如 200、429、502"
              ],
              [
                "latency_ms",
                "float",
                "端到端响应总时长（毫秒）"
              ],
              [
                "prompt_tokens",
                "integer",
                "输入消息的令牌数"
              ],
              [
                "completion_tokens",
                "integer",
                "生成回答的令牌数（含推理）"
              ],
              [
                "cost_usd",
                "float",
                "根据上游令牌价格计算的费用"
              ]
            ]
          }
        }
      ],
      "badge": "可观测性",
      "highlights": [
        "三维 Token 精准记账：提示词 (Prompt)、补全词 (Completion) 与思考链 (Reasoning) 分离核算",
        "瀑布流链路追踪 (Waterfall)：毫秒级呈现每一次重试跳点、错误状态码及备选路由切换路径",
        "实时成本估算：基于模型最新官方定价矩阵，秒级折算美元财务消耗与账单分布",
        "合规审计日志导出：支持按 HTTP 状态码、客户端 Key、模型名称及起止时间筛选并下载"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "断路器自愈与故障隔离机制",
      "group": "system",
      "description": "基于有限状态机 (FSM) 的自动容灾熔断引擎，主动切断向异常或宕机上游的无效请求，杜绝级联超时并平滑自愈。",
      "subsections": [
        {
          "title": "状态机跃迁逻辑",
          "table": {
            "headers": [
              "状态转移",
              "条件",
              "执行的操作"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "连续 5 次失败（5xx／超时）",
                "触发熔断，将凭据标记为不可用，并启动 30 秒计时器"
              ],
              [
                "OPEN -> HALF-OPEN",
                "冷却计时器（30 秒）到期",
                "允许一个探测请求以检查上游可用性"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "探测成功并返回 HTTP 200",
                "将失败计数重置为 0，并将凭据恢复到活动轮换池"
              ],
              [
                "HALF-OPEN -> OPEN",
                "探测失败或超时",
                "重启 30 秒冷却计时器，继续隔离凭据"
              ]
            ]
          }
        }
      ],
      "badge": "弹性引擎",
      "highlights": [
        "三态状态机：CLOSED（健康，全量放行）、OPEN（熔断，流量旁路切走）、HALF-OPEN（半开，发送探针探测自愈）",
        "熔断触发条件：连续检测到 5 次 5xx 服务端错误或网络超时即自动跳闸",
        "冷却等待周期：熔断后静默 30 秒，随后仅允许单笔微量流量进行健康探活",
        "对客户端完全透明：Fallback 链路中的备用模型立即接管，客户端无感知、零报错"
      ]
    },
    {
      "id": "api-reference",
      "title": "完整 REST API 接口清单",
      "group": "system",
      "description": "汇总 MyAIrouter 提供的全部标准推理端点与管理员 REST 控制面接口规范。",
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
                "Bearer sk-router-...",
                "兼容 OpenAI 的文本和视觉聊天生成（支持流式输出）"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "以 JSON 发送 model 和 input，返回音频。"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "以 multipart 表单上传 model 和 file，默认返回 JSON。"
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One 决策引擎：按离散标准评估状态（choice、score、noul）"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "决策评估端点 /v1/systemone 的别名"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "列出所有活动模型、别名、回退路由和融合评审组"
              ],
              [
                "GET",
                "/api/tags",
                "可选／无",
                "Ollama 协议：列出本地安装和路由模型"
              ],
              [
                "POST",
                "/api/show",
                "可选／无",
                "Ollama 协议：查看模型架构、参数和许可证"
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
              ]
            ]
          }
        },
        {
          "title": "文本转语音",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "音频转录",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST 参考",
      "highlights": [
        "OpenAI 标准推理接口：/v1/chat/completions, /v1/models（主流客户端无缝无感替换）",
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
        "标准 OpenAI 错误协议：输出格式严格遵循 {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "责任边界清晰：严格区分客户端调用错误（4xx）与上游大模型服务商异常（502/504）",
        "精准诊断指引：明确标明报错是由于凭据无效、额度耗尽、超时还是路由无可用候选节点",
        "速率超限友好回退：返回 HTTP 429 时附带精准的原因说明（RPM 或 TPM 阈值超出）"
      ]
    },
    {
      "id": "env-config",
      "title": "环境变量配置与生产部署",
      "group": "system",
      "description": "MyAIrouter 生产级部署核心环境变量参考，支持 Docker Compose、PostgreSQL 数据库及生产安全加固。",
      "subsections": [
        {
          "title": "核心环境变量参考表",
          "table": {
            "headers": [
              "变量",
              "默认",
              "必填",
              "描述"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "（首次运行时生成）",
                "建议",
                "用于以 Fernet 对称加密所有 API 密钥的 32 字节 Base64 密钥"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "否",
                "异步 SQLAlchemy 连接字符串，例如 postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "否",
                "HTTP 服务器监听器绑定的网络接口 IP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "否",
                "路由器接收推理和管理流量的 TCP 端口"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "否",
                "日志详细级别：DEBUG、INFO、WARNING、ERROR、CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "否",
                "回退前等待上游提供商的默认超时秒数"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "否",
                "跨源资源共享（CORS）标头允许的来源"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "否",
                "用于发现和路由到本地 Ollama 模型的主机 URL"
              ]
            ]
          }
        },
        {
          "title": "生产级 Docker Compose 编排范式",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "部署",
      "highlights": [
        "ROUTER_MASTER_KEY：用于底层加密所有上游 API 凭证的 32 字节 Base64 主密钥，生产环境严禁泄露",
        "DATABASE_URL：数据库连接串，支持从默认 SQLite 瞬间无缝切换至高并发生产级 PostgreSQL",
        "CORS_ORIGINS：跨域允许来源白名单，以逗号分隔，保障生产 Web UI 的安全隔离调用",
        "OLLAMA_BASE_URL：本地或局域网 Ollama 守护进程探测基地址（默认 http://localhost:11434）"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "扩展 API 与管理端点",
      "group": "models",
      "description": "Sub2API 集成计划新增的推理、计量与管理端点。不支持的操作会在请求到达提供商之前被明确拒绝。",
      "badge": "扩展 API 与管理端点",
      "highlights": [
        "Sub2API 集成计划新增的推理、计量与管理端点。不支持的操作会在请求到达提供商之前被明确拒绝。",
        "扩展 API 与管理端点 (1)",
        "扩展 API 与管理端点 (2)",
        "扩展 API 与管理端点 (3)"
      ],
      "subsections": [
        {
          "title": "扩展 API 与管理端点",
          "table": {
            "headers": [
              "端点",
              "访问权限",
              "支持的字段",
              "错误或说明"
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
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "响应条件与适用范围限制的本地化详细说明"
              ]
            ]
          }
        },
        {
          "title": "扩展 API 与管理端点",
          "table": {
            "headers": [
              "端点",
              "支持的字段",
              "错误或说明"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "响应条件与适用范围限制的本地化详细说明",
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "POST /api/admin/routes/preview",
                "响应条件与适用范围限制的本地化详细说明",
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "响应条件与适用范围限制的本地化详细说明",
                "响应条件与适用范围限制的本地化详细说明"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "响应条件与适用范围限制的本地化详细说明"
              ]
            ]
          }
        },
        {
          "title": "扩展 API 与管理端点",
          "bullets": [
            "Sub2API 集成计划新增的推理、计量与管理端点。不支持的操作会在请求到达提供商之前被明确拒绝。",
            "扩展 API 与管理端点 — 响应条件与适用范围限制的本地化详细说明 (1).",
            "扩展 API 与管理端点 — 响应条件与适用范围限制的本地化详细说明 (2).",
            "扩展 API 与管理端点 — 响应条件与适用范围限制的本地化详细说明 (3).",
            "扩展 API 与管理端点 — 响应条件与适用范围限制的本地化详细说明 (4)."
          ]
        }
      ]
    }
  ]
};
