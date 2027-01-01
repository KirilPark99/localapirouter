import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const ar: DocContent = {
  "ui": {
    "searchPlaceholder": "بحث في التوثيق (مثل Ollama, Fallback, Fusion, مفاتيح API)...",
    "noSectionsFound": "لم يتم العثور على أقسام مطابقة.",
    "prevSection": "القسم السابق",
    "nextSection": "القسم التالي",
    "copied": "تم النسخ!",
    "copy": "نسخ الكود",
    "endpoints": "نقاط النهاية",
    "tocTitle": "فهرس التوثيق"
  },
  "sections": [
    {
      "id": "overview",
      "title": "نظرة عامة على النظام",
      "group": "intro",
      "description": "بوابة نماذج لغوية ذاتية الاستضافة مع 4 محركات توجيه (المباشر، الاحتياطي، الدمج، وقرارات Jev System One)، وتجمع المفاتيح وتوافق Ollama.",
      "subsections": [
        {
          "title": "مقارنة أوضاع التوجيه",
          "table": {
            "headers": [
              "الوضع",
              "بادئة المعرّف",
              "الهدف",
              "الاستراتيجية",
              "زمن الاستجابة"
            ],
            "rows": [
              [
                "التوجيه المباشر",
                "دون بادئة أو provider/",
                "نموذج مزوّد واحد",
                "توزيع دوري بين بيانات الاعتماد السليمة",
                "الأدنى (قفزة واحدة)"
              ],
              [
                "تحويل احتياطي بالأولوية",
                "route/*",
                "سلسلة مرتبة من النماذج والملفات",
                "يجرب المرشح التالي بالتتابع عند خطأ 429 / 5xx",
                "سريع عند نجاح المحاولة الأولى ومتين عند الإخفاق"
              ],
              [
                "دمج النماذج (Fusion)",
                "fusion/*",
                "مجموعة نماذج ومُقيّم",
                "تنفيذ متوازٍ مع تركيب توافقي",
                "أعلى (عدة نماذج ومداولة المُقيّم)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "أساسيات قرارات منفصلة",
                "تقييم سريع للمعايير والخيارات باحتمالات معايرة",
                "منخفض جدًا / فوري"
              ]
            ]
          }
        }
      ],
      "badge": "البنية الأساسية",
      "highlights": [
        "4 محركات توجيه: المباشر، والاحتياطي ذو الأولوية (المتداخل)، ودمج النماذج، وقرارات Jev System One السريعة",
        "توافق فوري مع واجهات OpenAI (/v1/chat/completions) وOllama (/api/tags)",
        "تشفير عالي الأمان: AES-128-CBC Fernet محمي بمفتاح ROUTER_MASTER_KEY",
        "قاطع الدائرة الكهربائية (Circuit Breaker) لعزل الأعطال مع دعم البروكسي الجغرافي"
      ]
    },
    {
      "id": "quickstart",
      "title": "دليل البدء السريع",
      "group": "intro",
      "description": "اربط أي مكتبة متوافقة مع OpenAI أو cURL أو عميل Ollama ببوابة MyAIrouter في ثوانٍ.",
      "subsections": [
        {
          "title": "1. البدء السريع عبر cURL",
          "code": {
            "title": "إكمال محادثة عبر cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. مكتبة Python OpenAI",
          "code": {
            "title": "عميل Python (بث)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "عميل OpenAI بلغة TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "إعداد خلال دقيقتين"
    },
    {
      "id": "models",
      "title": "عنونة النماذج والتحليل",
      "group": "models",
      "description": "عنونة مرنة متعددة الأنماط: المعرفات القياسية، وتحديد المزود، ومسارات الاحتياط، ولجان التحكيم المندمجة.",
      "subsections": [
        {
          "title": "تسلسل العنونة",
          "table": {
            "headers": [
              "نوع العنونة",
              "مثال طلب",
              "سلوك التوجيه"
            ],
            "rows": [
              [
                "المعرّف الأساسي",
                "gemini-2.5-flash",
                "يختار المزوّد الأعلى أولوية الذي يملك بيانات اعتماد سليمة"
              ],
              [
                "محدد بالمزوّد",
                "openrouter/meta-llama/llama-3.3-70b",
                "يفرض التنفيذ عبر المزوّد المحدد فقط"
              ],
              [
                "ملف توجيه",
                "route/coding-fallback",
                "ينفّذ سلسلة احتياطية متعددة المستويات عند أخطاء 429/5xx"
              ],
              [
                "ملف دمج",
                "fusion/code-jury",
                "تنفيذ متوازٍ لعدة نماذج يجمع نتائجه نموذج مُقيّم"
              ]
            ]
          }
        },
        {
          "title": "أنواع النماذج: متوافقة مع OpenAI مقابل ⚡ Jev (System One)",
          "description": "يتيح MyAIrouter تحديد وضع التشغيل لكل نموذج في الدليل: الوضع الافتراضي المتوافق مع OpenAI أو محرك اتخاذ القرارات السريع Jev System One.",
          "bullets": [
            "نوع النموذج الافتراضي ('openai'): التوليد النصي التحاوري القياسي، وتفكير CoT، والبث المباشر (OpenAI, Gemini, Anthropic, Ollama وغيرها).",
            "وضع Jev ('jev'): تقييم سريع للقرارات (System One) بناءً على معايير محددة (choice, score, noul) مع احتمالات معايرة دقيقة.",
            "التنفيذ الأصلي مقابل المحاكاة: المزودون الأصليون (drex.nace, experientiallabs) يتلقون الحمولات مباشرة دون تأخير؛ النماذج العامة (GPT, Claude, Gemini, Groq) تُحاكى تلقائياً عبر JSON المنظم.",
            "إدارة الدليل: تصفية سريعة بالوسوم ('All Types', 'OpenAI', '⚡ Jev')، وتعديل فردي، وتحديث جماعي ('Set Model Type') في واجهة الويب.",
            "واجهة API: يُرجع حقل model_type ('openai' | 'jev') في طلبات GET /v1/models وGET /v1/models/{id}."
          ]
        }
      ],
      "badge": "العنونة"
    },
    {
      "id": "ollama",
      "title": "توافق واجهة برمجة تطبيقات Ollama",
      "group": "models",
      "description": "اعرض النماذج وتفاصيلها عبر نقاط نهاية متوافقة مع Ollama. للاستدلال، استخدم واجهة API المتوافقة مع OpenAI.",
      "subsections": [
        {
          "title": "التكامل مع أداة سطر أوامر Ollama",
          "code": {
            "title": "Bash / الطرفية",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "نقاط نهاية Ollama المدعومة",
          "table": {
            "headers": [
              "نقطة النهاية",
              "الطريقة",
              "الوصف"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "يعيد جميع النماذج النشطة وملفات التوجيه بتنسيق وسوم Ollama"
              ],
              [
                "/api/show",
                "POST",
                "يعيد معلمات النموذج التفصيلية ومعلومات القالب وطول السياق"
              ],
              [
                "/api/version",
                "GET",
                "يعيد معلومات إصدار توافق البوابة"
              ]
            ]
          }
        }
      ],
      "badge": "توافق مباشر مع Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "التقييمات والمعايير القياسية",
      "group": "models",
      "description": "مقاييس Artificial Analysis الآلية: مؤشر الجودة (0-100)، سرعة التوليد (رمز/ثانية)، التسعير، وحدود السياق.",
      "subsections": [
        {
          "title": "معايير القياس",
          "table": {
            "headers": [
              "المقياس",
              "النطاق",
              "المعنى"
            ],
            "rows": [
              [
                "مؤشر الجودة",
                "0 — 100",
                "مؤشر ذكاء مركب يستند إلى البرمجة والرياضيات والاستدلال واتباع التعليمات"
              ],
              [
                "سرعة الإخراج",
                "10 — 300+ tok/s",
                "وسيط سرعة التوليد المتدفق المقاسة على أحمال فعلية"
              ],
              [
                "نافذة السياق",
                "4K — 2M+ رمز",
                "أقصى سياق إدخال نشط تدعمه بنية النموذج"
              ],
              [
                "السعر لكل مليون رمز",
                "$0.05 — $60.00",
                "التكلفة المجمعة المقدرة لكل مليون رمز إدخال وإخراج"
              ]
            ]
          }
        }
      ],
      "badge": "اختبارات الأداء"
    },
    {
      "id": "model-limits",
      "title": "حدود واجهة برمجة التطبيقات والحصص",
      "group": "models",
      "description": "تحديد المعدل على مستويين: حماية حسابات المزودين بحدود RPM/TPM لكل مفتاح، مع تنظيم استخدام عملاء البوابة.",
      "subsections": [
        {
          "title": "آلية تطبيق الحدود المزدوجة",
          "table": {
            "headers": [
              "الطبقة",
              "الهدف",
              "المعلمات القابلة للضبط",
              "السلوك عند بلوغ الحد"
            ],
            "rows": [
              [
                "طبقة المزوّد",
                "بيانات اعتماد المزوّد",
                "حد RPM وحد TPM وأقصى تزامن",
                "يتخطى المفتاح المشغول ويوجّه إلى المفتاح السليم المتاح التالي"
              ],
              [
                "طبقة عميل الموجّه",
                "مفتاح API للموجّه",
                "RPM وTPM وحصة إجمالي الطلبات وانتهاء الصلاحية",
                "يعيد HTTP 429 (طلبات كثيرة جدًا) إلى تطبيق العميل"
              ]
            ]
          }
        }
      ],
      "badge": "الحصص وRPM"
    },
    {
      "id": "thinking-cot",
      "title": "مستويات التفكير والمنطق (CoT)",
      "group": "routing",
      "description": "معلمة reasoning_effort الموحدة مع ترجمة تلقائية متوافقة عبر OpenAI وAnthropic وGoogle Gemini وGroq.",
      "subsections": [
        {
          "title": "مثال على معلمة التفكير",
          "code": {
            "title": "طلب استدلال عبر cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "مصفوفة ترجمة بروتوكولات المزودين",
          "table": {
            "headers": [
              "المعلمة القياسية",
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
      "badge": "جهد الاستدلال"
    },
    {
      "id": "direct-routing",
      "title": "محرك التوجيه المباشر (Direct)",
      "group": "routing",
      "description": "توجيه فائق السرعة نحو نموذج محدد مباشرة مع موازنة المفاتيح بنظام Round-robin والتبديل التلقائي عند الخطأ.",
      "subsections": [
        {
          "title": "أمثلة الاستدعاء المباشر",
          "code": {
            "title": "طلبات التوجيه المباشر",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "زمن استجابة منخفض"
    },
    {
      "id": "priority-fallback",
      "title": "سلاسل الأولوية والاحتياط (Fallback)",
      "group": "routing",
      "description": "قوائم تبديل متعددة المستويات عند استنفاد الحصص 429 أو أخطاء الخوادم 5xx، مع دعم المسارات المتداخلة ومجموعات المفاتيح.",
      "subsections": [
        {
          "title": "آلية عمل السلسلة الاحتياطية",
          "table": {
            "headers": [
              "الميزة",
              "الإعداد",
              "الفائدة"
            ],
            "rows": [
              [
                "ترتيب المرشحين",
                "قائمة مرتبة (المرشح 1 -> 2 -> 3)",
                "يجرب النماذج الأساسية منخفضة التكلفة قبل البدائل المكلفة"
              ],
              [
                "ملفات متداخلة",
                "candidate_type: 'profile'",
                "يسمح بمشاركة قوائم أساسية، مثل إدراج route/standard داخل route/premium"
              ],
              [
                "مجموعات بيانات الاعتماد",
                "credential_group: 'folder_name' or 'all'",
                "يقصر المرشح الاحتياطي على مفاتيح الفريق أو يتيح كامل مجموعة المزوّد"
              ],
              [
                "التجاوزات",
                "temperature, context_length, reasoning",
                "يضبط سلوك كل خطوة احتياطية بصورة مستقلة عن الطلب"
              ]
            ]
          }
        }
      ],
      "badge": "سلاسل متداخلة"
    },
    {
      "id": "fusion",
      "title": "دمج النماذج (Model Fusion)",
      "group": "routing",
      "description": "تشغيل نماذج لغوية متعددة بالتوازي وتوليف إجابة موحدة عبر نموذج الحكم مع بث خطوات التفكير المباشرة.",
      "subsections": [
        {
          "title": "مثال على بث خطوات التفكير",
          "code": {
            "title": "بث الدمج عبر SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "استراتيجيات التحكيم",
          "table": {
            "headers": [
              "الاستراتيجية",
              "ID",
              "آلية العمل"
            ],
            "rows": [
              [
                "الأفضل من N",
                "best_of_n",
                "يقارن المسودات ويختار الإجابة الكاملة الأعلى تقييمًا"
              ],
              [
                "توافق",
                "consensus",
                "يصوغ إجابة موحدة تجمع أفضل النقاط وتحل الاختلافات"
              ],
              [
                "نقد وإعادة كتابة",
                "critique_and_rewrite",
                "ينتقد نقاط ضعف كل مسودة ويكتب إجابة شاملة أفضل"
              ]
            ]
          }
        }
      ],
      "badge": "مجموعات الذكاء الاصطناعي"
    },
    {
      "id": "jev-systemone",
      "title": "محرك اتخاذ القرار السريع Jev (System One)",
      "group": "routing",
      "description": "محرك قرارات فائق السرعة (System One) للوكلاء المستقلين والتصنيف وحواجز الأمان والتقييم المعياري مع توزيعات احتمالية معايرة.",
      "subsections": [
        {
          "title": "أوليات القرار والمعايير",
          "table": {
            "headers": [
              "العنصر الأساسي",
              "النوع",
              "بنية الإخراج",
              "الوصف والاستخدام"
            ],
            "rows": [
              [
                "choice",
                "فئوي",
                "probabilities: {option: float}, choice: string",
                "يحسب توزيع احتمالات معايرة للخيارات المنفصلة، مثل توجيه النوايا وفرز الأولويات والمشاعر."
              ],
              [
                "score",
                "عددي",
                "score: float, confidence: float",
                "يحسب درجة عددية ضمن نطاق محدد، مثل المخاطر 0.0-1.0 أو الجودة 1-5."
              ],
              [
                "noul",
                "منطقي",
                "value: bool, confidence: float",
                "يقيّم تأكيدًا منطقيًا صارمًا أو شرط أمان مع مستوى الثقة المرتبط به."
              ]
            ]
          }
        },
        {
          "title": "مواصفات واجهة REST API (POST /v1/systemone)",
          "code": {
            "title": "طلب قرار System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "التنفيذ الأصلي مقابل المحاكاة الذكية",
          "bullets": [
            "توجيه أصلي بدون تأخير: يتلقى المزودون المتخصصون (مثل drex.nace وexperientiallabs وtypesafe.ai) الطلبات مباشرة إلى محرك System One بأدنى زمن استجابة ممكن.",
            "محاكاة JSON المنظمة لجميع النماذج: عند ضبط model_type='jev' لأي نموذج محادثة عام (مثل gemini-2.5-flash أو gpt-4o-mini أو claude-3-5-haiku أو ollama)، يقوم النظام تلقائياً بإنشاء موجه JSON صارم ومعايرة الاحتمالات.",
            "توافق شفاف مع Chat API: تقبل نقطة النهاية القياسية POST /v1/chat/completions حمولات Jev وتعيد استجابة القرارات المعتمدة.",
            "دعم الأسماء المستعارة: كل من POST /v1/systemone وPOST /v1/decisions يقدمان نفس الوظيفة تماماً."
          ]
        },
        {
          "title": "استوديو Playground والقوالب المرئية الجاهزة",
          "bullets": [
            "وضع استوديو مخصص: تبويب '⚡ Jev (System One)' في واجهة الويب (/playground) لاختبار نماذج اتخاذ القرارات السريعة بشكل تفاعلي.",
            "محرر سياق الحالة State: إدخال السياق المطلوب تقييمه (سجلات الأمان، محادثات العملاء، الفروقات البرمجية، أو المعاملات المالية).",
            "منشئ الأسئلة المرئي: إضافة الأسئلة واختيار نوع الأولية (choice, score, noul) وضبط الخيارات مع إمكانية التبديل إلى JSON الخام.",
            "4 قوالب مدمجة: سيناريوهات جاهزة لتصعيد دعم العملاء، وإشراف المحتوى، ومراجعة الأكواد البرمجية، ومخاطر الاحتيال المالي.",
            "مخططات احتمالية وتصدير الكود: رسوم بيانية للتوزيع الاحتمالي ومؤشرات الثقة مع تصدير الأكواد بضغطة زر لـ cURL وPython وNode.js."
          ]
        }
      ],
      "badge": "⚡ قرارات System One",
      "highlights": [
        "محرك قرارات System One: تقييم فائق السرعة للمعايير والتصنيف مع توزيعات احتمالية معايرة بدقة",
        "3 أوليات للقرار: الاختيار Choice (توزيع فئوي)، والدرجة Score (مقياس كمي)، والإثبات Noul (قرار ثنائي/منطقي)",
        "نقاط نهاية مخصصة: POST /v1/systemone وPOST /v1/decisions، مع توافق شفاف مع POST /v1/chat/completions",
        "توجيه أصلي بدون تأخير لمزودي Jev + محاكاة ذكية بـ JSON المنظم لأي نموذج LLM عام",
        "استوديو Playground التفاعلي: سياق الحالة State، ومنشئ بصري، و4 قوالب جاهزة، ورسوم بيانية للاحتمالات، وتصدير الأكواد"
      ]
    },
    {
      "id": "providers",
      "title": "المزودون المدعومون والوضع بدون مفتاح",
      "group": "management",
      "description": "تكامل أصلي مع أكثر من 12 مزوداً سحابياً للنماذج اللغوية ومحركات التشغيل المحلية، مع دعم الوضع بدون مفتاح لمثيلات Ollama.",
      "subsections": [
        {
          "title": "مصفوفة إمكانيات المزودين",
          "table": {
            "headers": [
              "المزود",
              "ID",
              "عنوان URL الأساسي الافتراضي",
              "دون مفتاح",
              "البث"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Ollama (محلي)",
                "ollama",
                "http://localhost:11434",
                "نعم",
                "نعم (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "لا",
                "نعم (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "لا",
                "نعم (SSE)"
              ]
            ]
          }
        },
        {
          "title": "إعداد الوضع بدون مفتاح لـ Ollama المحلي",
          "code": {
            "title": "إضافة Ollama عبر API أو الواجهة",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "عدة مزوّدين",
      "highlights": [
        "دعم شامل لـ OpenAI وAnthropic وGemini وGroq وDeepSeek وCerebras وMistral وxAI وOpenRouter",
        "الوضع بدون مفتاح: ربط Ollama المحلي (http://localhost:11434) دون الحاجة لمفاتيح وهمية",
        "دعم العناوين الأساسية المخصصة (Base URL) لـ vLLM وLM Studio والبوابات المؤسسية المتوافقة",
        "ربط بروكسي HTTP/SOCKS5 مخصص لكل مزود ومفتاح اعتماد"
      ]
    },
    {
      "id": "credentials",
      "title": "بيانات اعتماد المزودين وخزنة المفاتيح المشفرة",
      "group": "management",
      "description": "تخزين مشفر بمعايير بنكية لمفاتيح مزودي الخدمة مع فحوصات دورية للسلامة والتعطيل التلقائي وإدارة المجموعات.",
      "subsections": [
        {
          "title": "تشغيل فحص السلامة يدوياً",
          "code": {
            "title": "نقطة فحص السلامة",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "خزنة مشفرة",
      "highlights": [
        "تشفير متماثل AES-128-CBC Fernet: تشفير المفاتيح بالكامل قبل حفظها في قاعدة البيانات",
        "إخفاء الأسرار: عدم عرض المفاتيح الأصلية في الواجهة أو السجلات (مثل sk-ant...7a9f)",
        "فحوصات سلامة استباقية: اختبار آلي لصلاحية المفتاح ورصيد الحساب لدى المزود",
        "مجموعات الاعتماد: تنظيم المفاتيح في مجلدات منطقية (إنتاج، تجارب، احتياط)"
      ]
    },
    {
      "id": "api-keys",
      "title": "مفاتيح API للعملاء وصلاحيات الوصول",
      "group": "management",
      "description": "إصدار ومراقبة وإلغاء رموز وصول العملاء (sk-router-...) مع تحديد حدود الطلبات وحصص النماذج المصرح بها.",
      "subsections": [
        {
          "title": "مرجع معلمات مفتاح العميل",
          "table": {
            "headers": [
              "الحقل",
              "النوع",
              "افتراضي",
              "الوصف"
            ],
            "rows": [
              [
                "name",
                "string",
                "مطلوب",
                "تسمية مقروءة للعميل أو التطبيق"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (غير محدود)",
                "أقصى عدد من طلبات HTTP خلال 60 ثانية"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (غير محدود)",
                "أقصى إجمالي للرموز خلال 60 ثانية"
              ],
              [
                "allowed_models",
                "string[]",
                "null (كل النماذج)",
                "مصفوفة معرّفات النماذج المسموح بها للاستدلال"
              ],
              [
                "expires_at",
                "سلسلة ISO",
                "null (أبدًا)",
                "الوقت بتوقيت UTC الذي تعيد الطلبات بعده HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "إدارة الوصول",
      "highlights": [
        "تشفير أحادي الاتجاه SHA-256: لا يتم تخزين المفاتيح كنصوص صريحة نهائياً في قاعدة البيانات",
        "تحديد معدل الاستخدام: ضبط دقيق لعدد الطلبات في الدقيقة (RPM) والرموز في الدقيقة (TPM)",
        "القوائم البيضاء للنماذج: قصر صلاحية المفتاح على نماذج معينة دون غيرها لمنع الاستنزاف",
        "انتهاء الصلاحية التلقائي: تحديد تاريخ ووقت انتهاء الصلاحية للمفاتيح المؤقتة"
      ]
    },
    {
      "id": "proxies",
      "title": "إدارة البروكسي والتوجيه الجغرافي",
      "group": "management",
      "description": "توجيه حركة المرور عبر بروكسيات HTTP وSOCKS5 مصادق عليها مع قياس زمن الاستجابة وتصنيف الدول لتجاوز الحجب الجغرافي.",
      "subsections": [
        {
          "title": "أمثلة على صيغ البروكسي",
          "code": {
            "title": "تنسيقات URI للوكيل المدعومة",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "الخروج والموقع الجغرافي",
      "highlights": [
        "دعم كامل للبروتوكولات: HTTP وHTTPS وSOCKS5 (بالمصادقة الكاملة)",
        "أعلام ورموز الدول: تعيين رموز ISO (مثل US وDE وSG وJP) لتخطي القيود الإقليمية للمزودين",
        "قياس زمن الاستجابة: فحص مباشر لزمن انتقال البيانات ذهاباً وإياباً (RTT) عند كل اختبار",
        "عزل لكل اعتماد: تخصيص بروكسي مستقل لكل مفتاح API أو لكل مزود خدمة"
      ]
    },
    {
      "id": "backup-restore",
      "title": "النسخ الاحتياطي المشفر والتعافي من الكوارث",
      "group": "system",
      "description": "صدّر أو استورد المزوّدين وبيانات اعتمادهم والخوادم الوكيلة الاختيارية بصيغة JSON مشفّرة.",
      "subsections": [
        {
          "title": "تصدير النسخة الاحتياطية عبر واجهة API",
          "code": {
            "title": "نقطة النسخ الاحتياطي المشفر",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "التعافي من الكوارث",
      "highlights": [
        "تشفير Fernet بمفتاح مشتق باستخدام PBKDF2-HMAC-SHA256 وملح عشوائي من 16 بايت.",
        "لا تتضمن النسخة الاحتياطية ملفات تعريف التوجيه ولا مفاتيح API للموجّه.",
        "عاين محتوى الاستيراد قبل دمجه على الخادم المستهدف.",
        "استقلالية تامة: نقل سلس بين خوادم VPS وحاويات Docker في ثوانٍ معدودة"
      ]
    },
    {
      "id": "analytics",
      "title": "التحليلات والسجلات ومفتش مسارات التتبع",
      "group": "system",
      "description": "تتبع شامل للبيانات مع رصد دقيق للرموز، وتقدير فوري للتكلفة المالية، ورسوم بيانية لأزمنة الاستجابة ومسارات الفشل والتعافي.",
      "subsections": [
        {
          "title": "مخطط حقول سجل الطلبات",
          "table": {
            "headers": [
              "الحقل",
              "النوع",
              "الوصف"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "المعرّف الفريد لعملية طلب الاستدلال"
              ],
              [
                "timestamp",
                "ISO 8601",
                "وقت استلام طلب العميل بتوقيت UTC"
              ],
              [
                "client_key_id",
                "string",
                "معرّف مفتاح API المصرّح، أو 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "معلمة model الأصلية المستلمة من العميل"
              ],
              [
                "model_resolved",
                "string",
                "المعرّف الأساسي للنموذج والمزوّد الذي نفّذ الطلب"
              ],
              [
                "status_code",
                "integer",
                "حالة HTTP النهائية المعادة للعميل، مثل 200 و429 و502"
              ],
              [
                "latency_ms",
                "float",
                "مدة الاستجابة الكلية بالمللي ثانية"
              ],
              [
                "prompt_tokens",
                "integer",
                "عدد رموز رسائل الإدخال"
              ],
              [
                "completion_tokens",
                "integer",
                "عدد رموز الإجابة المُولّدة، بما فيها الاستدلال"
              ],
              [
                "cost_usd",
                "float",
                "التكلفة المحسوبة بناءً على أسعار رموز المزوّد"
              ]
            ]
          }
        }
      ],
      "badge": "قابلية الرصد",
      "highlights": [
        "محاسبة ثلاثية للرموز: تتبع مستقل لرموز الإدخال (Prompt) والإكمال (Completion) والتفكير (Reasoning)",
        "مفتش المسار الشلالي (Waterfall): تفصيل مرئي خطوة بخطوة لكل محاولة فاشلة وزمن انتظار وإعادة توجيه",
        "حاسبة التكاليف المباشرة: تقدير التكلفة بالدولار الأمريكي وفق تسعيرة المزودين المعتمدة لكل رمز",
        "تصدير سجلات التدقيق: تصفية وتنزيل السجلات حسب رمز الحالة أو مفتاح العميل أو النموذج أو التاريخ"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "قاطع الدائرة الكهربائية وعزل الأعطال",
      "group": "system",
      "description": "آلية آلية ذات حالات محددة لعزل المزودين المتعطلين أو المرهقين، وحماية تطبيقات العملاء من التوقف التراكمي وتسهيل التعافي.",
      "subsections": [
        {
          "title": "دورة حياة حالات الآلة",
          "table": {
            "headers": [
              "الانتقال",
              "الشرط",
              "الإجراء المتخذ"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 إخفاقات متتالية (5xx / انتهاء المهلة)",
                "افتح قاطع الدائرة وعطّل بيانات الاعتماد وابدأ مؤقت 30 ثانية"
              ],
              [
                "OPEN -> HALF-OPEN",
                "انتهاء فترة التهدئة (30 ثانية)",
                "السماح بطلب اختبار واحد للتحقق من توافر المزوّد"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "نجاح الاختبار مع HTTP 200",
                "تصفير عداد الإخفاقات وإعادة بيانات الاعتماد إلى المجموعة النشطة"
              ],
              [
                "HALF-OPEN -> OPEN",
                "فشل الاختبار أو انتهاء مهلته",
                "إعادة مؤقت التهدئة 30 ثانية مع إبقاء بيانات الاعتماد معزولة"
              ]
            ]
          }
        }
      ],
      "badge": "محرك المرونة",
      "highlights": [
        "3 حالات تشغيلية: CLOSED (سليم وطبيعي)، OPEN (معطول ومحول)، HALF-OPEN (اختبار التعافي)",
        "شرط الفصل: ينفصل القاطع تلقائياً بعد 5 أخطاء متتالية من نوع 5xx أو انتهاء زمن الانتظار",
        "فترة التبريد: تحويل الحركة لمدة 30 ثانية قبل إرسال طلب تجريبي واحد للتحقق من العودة",
        "تجربة عميل سلسة: يتولى النموذج التالي في مسار Fallback تنفيذ الطلب دون أي خطأ ظاهر للعميل"
      ]
    },
    {
      "id": "api-reference",
      "title": "المرجع الكامل لواجهات برمجة التطبيقات (API)",
      "group": "system",
      "description": "فهرس شامل لجميع نقاط النهاية العامة للاستدلال وإدارة النظام التي يوفرها خادم MyAIrouter.",
      "subsections": [
        {
          "title": "جدول نقاط النهاية العامة والإدارية",
          "table": {
            "headers": [
              "الطريقة",
              "المسار",
              "نظام المصادقة",
              "الغرض"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "إكمال محادثات نصية ومرئية متوافق مع OpenAI مع دعم البث"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "أرسل model وinput بصيغة JSON. يحتوي الرد على بيانات صوتية."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "ارفع model وfile في نموذج متعدد الأجزاء. صيغة الرد الافتراضية هي JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "محرك قرارات Jev System One: تقييم الحالة بمعايير منفصلة (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "اسم بديل لنقطة تقييم القرارات /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "سرد النماذج النشطة والأسماء البديلة والمسارات الاحتياطية ومجموعات الدمج"
              ],
              [
                "GET",
                "/api/tags",
                "اختياري / لا شيء",
                "بروتوكول Ollama: سرد النماذج المحلية والموجّهة"
              ],
              [
                "POST",
                "/api/show",
                "اختياري / لا شيء",
                "بروتوكول Ollama: فحص بنية النموذج ومعلماته وترخيصه"
              ],
              [
                "GET",
                "/api/version",
                "لا يوجد",
                "بروتوكول Ollama: إرجاع وسم إصدار التوافق"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "جلسة المسؤول / رمز",
                "سرد بيانات اعتماد المزوّدين المشفرة مع مقاييس سلامتها"
              ],
              [
                "POST",
                "/api/admin/routes",
                "جلسة المسؤول / رمز",
                "إنشاء مسار Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "جلسة المسؤول / رمز",
                "إنشاء ملف تعريف Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "جلسة المسؤول / رمز",
                "جلب حجم الرموز وتوزيع زمن الاستجابة والتكلفة آنيًا"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "جلسة المسؤول / رمز",
                "إنشاء أرشيف نسخ احتياطي JSON مشفر ومحمي بعبارة مرور"
              ]
            ]
          }
        },
        {
          "title": "تحويل النص إلى كلام",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "تفريغ الصوت",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "مرجع REST",
      "highlights": [
        "واجهة OpenAI المتوافقة: /v1/chat/completions و/v1/models (إحلال مباشر لجميع التطبيقات)",
        "قرارات Jev System One: /v1/systemone و/v1/decisions (تقييم المعايير المنفصلة والاحتمالات المعايرة)",
        "بروتوكول Ollama: /api/tags و/api/show و/api/version",
        "الإدارة المركزية: /api/admin/credentials و/api/admin/models و/api/admin/routes و/api/admin/fusion",
        "النظام والسلامة: /api/health/ready و/api/admin/backup/export و/api/admin/backup/preview, /api/admin/backup/import و/api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "رموز أخطاء HTTP واستكشاف الأعطال وإصلاحها",
      "group": "system",
      "description": "تحليل شامل لرموز استجابة HTTP التي يرجعها النظام، ومواصفات كائن الخطأ بصيغة JSON، وخطوات عملية لحل المشكلات.",
      "subsections": [
        {
          "title": "دليل رموز استجابة HTTP",
          "table": {
            "headers": [
              "الحالة",
              "اسم الخطأ",
              "السبب المحتمل",
              "الحل"
            ],
            "rows": [
              [
                "400",
                "طلب غير صالح",
                "محتوى JSON غير صحيح أو نوع معلمة غير صالح",
                "تحقق من صياغة JSON وأنواع البيانات وفق مواصفات API"
              ],
              [
                "401",
                "غير مصادق عليه",
                "مفتاح API ‏Bearer sk-router-... مفقود أو غير صالح",
                "أنشئ مفتاح API صالحًا للعميل في لوحة الإدارة وأرسله في ترويسة Authorization"
              ],
              [
                "403",
                "ممنوع",
                "مفتاح العميل موجود لكن النموذج المطلوب غير مسموح به",
                "أضف النموذج المطلوب إلى allowed_models في إعدادات مفتاح العميل"
              ],
              [
                "404",
                "غير موجود",
                "معرّف النموذج المطلوب غير موجود في قاعدة بيانات الموجّه",
                "تحقق من /v1/models أو أنشئ ربط نموذج أو مسارًا احتياطيًا"
              ],
              [
                "422",
                "بيانات غير قابلة للمعالجة",
                "فشل تحقق Pydantic من حقول الطلب",
                "افحص تفاصيل الخطأ لتحديد الحقل المخالف وعدم تطابق النوع"
              ],
              [
                "429",
                "تجاوز حد الطلبات",
                "تجاوز العميل حصة RPM أو TPM، أو أعاد المزوّد 429",
                "قلّل الطلبات المتزامنة أو ارفع حدود RPM/TPM في إعدادات المفتاح"
              ],
              [
                "502",
                "خطأ البوابة",
                "فشلت جميع المزوّدات المرشحة أو أعادت أخطاء",
                "تحقق من مفاتيح API للمزوّدين واتصال الشبكة وإعدادات الوكيل"
              ],
              [
                "504",
                "انتهاء مهلة البوابة",
                "تجاوز المزوّد مهلة الانتظار",
                "ارفع مهلة النموذج أو اضبط مسارًا احتياطيًا لمزوّد أسرع (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "استكشاف الأخطاء",
      "highlights": [
        "مخطط خطأ قياسي متوافق مع OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "تمييز دقيق للمسؤولية: تفريق واضح بين أخطاء العميل (4xx) وأعطال مزودي الخدمة الخارجيين (502/504)",
        "تشخيصات واضحة وقابلة للتنفيذ: توضيح دقيق لسبب العطل سواء كان نفاد الرصيد أو خطأ بالمفتاح أو عدم توفر النموذج",
        "إرشادات تجاوز معدل الاستخدام: استجابات 429 توفر إرشادات واضحة حول فترات الانتظار لتجاوز حدود RPM وTPM"
      ]
    },
    {
      "id": "env-config",
      "title": "متغيرات البيئة والنشر الإنتاجي",
      "group": "system",
      "description": "خيارات التهيئة لاستضافة MyAIrouter في بيئة الإنتاج باستخدام Docker وPostgreSQL وإعدادات الأمان المتقدمة.",
      "subsections": [
        {
          "title": "متغيرات البيئة الأساسية",
          "table": {
            "headers": [
              "المتغير",
              "افتراضي",
              "مطلوب",
              "الوصف"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(يُولّد عند التشغيل الأول)",
                "موصى به",
                "مفتاح Base64 بطول 32 بايت لتشفير أسرار API تماثليًا باستخدام Fernet"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "لا",
                "سلسلة اتصال SQLAlchemy غير متزامنة، مثل postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "لا",
                "عنوان IP لواجهة الشبكة التي يستمع عليها خادم HTTP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "لا",
                "منفذ TCP لاستقبال طلبات الاستدلال والإدارة"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "لا",
                "مستوى التسجيل: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "لا",
                "المهلة الافتراضية بالثواني لطلبات المزوّد قبل التحويل الاحتياطي"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "لا",
                "الأصول المسموح بها لترويسات CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "لا",
                "عنوان URL للمضيف لاكتشاف نماذج Ollama المحلية وتوجيه الطلبات إليها"
              ]
            ]
          }
        },
        {
          "title": "مثال Docker Compose للإنتاج",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "النشر",
      "highlights": [
        "ROUTER_MASTER_KEY: مفتاح رئيسي مشفر بحجم 32 بايت بصيغة base64 لتشفير كافة اعتمادات المزودين في قاعدة البيانات",
        "DATABASE_URL: التبديل من SQLite الافتراضية إلى خادم PostgreSQL المخصص للأحمال العالية",
        "CORS_ORIGINS: قائمة النطاقات المسموح بها للتواصل الآمن مع واجهة الويب الأمامية",
        "OLLAMA_BASE_URL: عنوان اكتشاف خدمة Ollama المحلية أو البعيدة (الافتراضي: http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "نقاط نهاية API والإدارة الموسعة",
      "group": "models",
      "description": "نقاط نهاية جديدة للاستدلال والمحاسبة والإدارة من خطة دمج Sub2API. يتم رفض العمليات غير المدعومة صراحةً قبل وصولها إلى المزود.",
      "badge": "نقاط نهاية API والإدارة الموسعة",
      "highlights": [
        "نقاط نهاية جديدة للاستدلال والمحاسبة والإدارة من خطة دمج Sub2API. يتم رفض العمليات غير المدعومة صراحةً قبل وصولها إلى المزود.",
        "نقاط نهاية API والإدارة الموسعة (1)",
        "نقاط نهاية API والإدارة الموسعة (2)",
        "نقاط نهاية API والإدارة الموسعة (3)"
      ],
      "subsections": [
        {
          "title": "نقاط نهاية API والإدارة الموسعة",
          "table": {
            "headers": [
              "نقطة النهاية",
              "الوصول",
              "الحقول المدعومة",
              "الأخطاء / ملاحظات"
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
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ]
            ]
          }
        },
        {
          "title": "نقاط نهاية API والإدارة الموسعة",
          "table": {
            "headers": [
              "نقطة النهاية",
              "الحقول المدعومة",
              "الأخطاء / ملاحظات"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "POST /api/admin/routes/preview",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "وصف محلي مفصل لشروط الاستجابة والحدود المطبقة"
              ]
            ]
          }
        },
        {
          "title": "نقاط نهاية API والإدارة الموسعة",
          "bullets": [
            "نقاط نهاية جديدة للاستدلال والمحاسبة والإدارة من خطة دمج Sub2API. يتم رفض العمليات غير المدعومة صراحةً قبل وصولها إلى المزود.",
            "نقاط نهاية API والإدارة الموسعة — وصف محلي مفصل لشروط الاستجابة والحدود المطبقة (1).",
            "نقاط نهاية API والإدارة الموسعة — وصف محلي مفصل لشروط الاستجابة والحدود المطبقة (2).",
            "نقاط نهاية API والإدارة الموسعة — وصف محلي مفصل لشروط الاستجابة والحدود المطبقة (3).",
            "نقاط نهاية API والإدارة الموسعة — وصف محلي مفصل لشروط الاستجابة والحدود المطبقة (4)."
          ]
        }
      ]
    }
  ]
};
