import { examples } from "./examples";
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
      "description": "اختر نموذجًا أو ملف توجيه. يعتمد التوفر على المزوّدين وأذونات مفتاح API.",
      "subsections": [
        {
          "title": "مقارنة أوضاع التوجيه",
          "table": {
            "headers": [
              "الوضع",
              "model / API",
              "الهدف"
            ],
            "rows": [
              [
                "التوجيه المباشر",
                "provider/model",
                "نموذج مزوّد واحد"
              ],
              [
                "تحويل احتياطي بالأولوية",
                "route/*",
                "سلسلة مرتبة من النماذج والملفات"
              ],
              [
                "دمج النماذج (Fusion)",
                "fusion/*",
                "مجموعة نماذج ومُقيّم"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "أساسيات قرارات منفصلة"
              ],
              [
                "موجّه التقييم",
                "judge/*",
                "يختار نموذج التحكيم مرشحًا قبل التوليد."
              ],
              [
                "تعليمات محفوظة",
                "prompt/*",
                "يطبّق تعليمات محفوظة على الوجهة المحددة."
              ]
            ]
          }
        }
      ],
      "badge": "البنية الأساسية",
      "highlights": [
        "تشفير عالي الأمان: AES-128-CBC Fernet محمي بمفتاح ROUTER_MASTER_KEY"
      ]
    },
    {
      "id": "quickstart",
      "title": "دليل البدء السريع",
      "group": "intro",
      "description": "أنشئ مفتاح API للموجّه. استبدل <ROUTER_API_KEY> بالمفتاح و<MODEL_ID> بمعرّف من GET /v1/models. قد يستهلك الطلب جزءًا من حصة المزوّد.",
      "subsections": [
        {
          "title": "1. البدء السريع عبر cURL",
          "code": {
            "title": "إكمال محادثة عبر cURL",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. مكتبة Python OpenAI",
          "code": {
            "title": "عميل Python (بث)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "عميل OpenAI بلغة TypeScript",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "معرّف النموذج",
                "openai/gpt-oss-20b",
                "استخدم المعرّف الكامل من /v1/models لاختيار مزوّد محدد. قد يتطابق معرّف النموذج المختصر مع عدة مزوّدين."
              ],
              [
                "محدد بالمزوّد",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "موجّه التقييم",
                "judge/<slug>",
                "يختار نموذج التحكيم مرشحًا قبل التوليد."
              ],
              [
                "تعليمات محفوظة",
                "prompt/<slug>",
                "يطبّق تعليمات محفوظة على الوجهة المحددة."
              ]
            ]
          }
        },
        {
          "title": "أنواع النماذج",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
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
          "title": "cURL · مفتاح الموجّه أو جلسة المسؤول",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "التقييمات والمعايير القياسية",
      "group": "models",
      "description": "تعتمد التقييمات والأسعار على البيانات المتاحة. القيمة المفقودة لا تعني صفرًا.",
      "subsections": [
        {
          "title": "معايير القياس",
          "table": {
            "headers": [
              "المقياس",
              "الحقل",
              "المعنى"
            ],
            "rows": [
              [
                "مؤشر الجودة",
                "intelligence_index",
                "مؤشر ذكاء مركب يستند إلى البرمجة والرياضيات والاستدلال واتباع التعليمات"
              ],
              [
                "سرعة الإخراج",
                "speed_tokens_per_sec",
                "وسيط سرعة التوليد المتدفق المقاسة على أحمال فعلية"
              ],
              [
                "نافذة السياق",
                "context_length",
                "أقصى سياق إدخال نشط تدعمه بنية النموذج"
              ],
              [
                "السعر لكل مليون رمز",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "عند حاجة المحوّل إلى ميزانية رموز، يحسبها الموجّه من reasoning_effort. يختلف الدعم حسب النموذج.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "طلب استدلال عبر cURL",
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
      "badge": "جهد الاستدلال"
    },
    {
      "id": "direct-routing",
      "title": "محرك التوجيه المباشر (Direct)",
      "group": "routing",
      "description": "استخدم المعرّف الكامل من /v1/models لاختيار مزوّد محدد. قد يتطابق معرّف النموذج المختصر مع عدة مزوّدين.",
      "subsections": [
        {
          "title": "أمثلة الاستدعاء المباشر",
          "code": {
            "title": "طلبات التوجيه المباشر",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "يختار Adaptive الملف الأقل انشغالاً ضمن الأولوية نفسها."
              ],
              [
                "ملفات متداخلة",
                "candidate_type=\"profile\", target_profile_id",
                "يسمح بمشاركة قوائم أساسية، مثل إدراج route/standard داخل route/premium"
              ],
              [
                "مجموعات بيانات الاعتماد",
                "credential_group=\"team\"",
                "يقصر المرشح الاحتياطي على مفاتيح الفريق أو يتيح كامل مجموعة المزوّد"
              ],
              [
                "التجاوزات",
                "temperature, thinking_effort",
                "يضبط سلوك كل خطوة احتياطية بصورة مستقلة عن الطلب"
              ]
            ]
          },
          "description": "استراتيجيات التوجيه (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "سلاسل متداخلة"
    },
    {
      "id": "fusion",
      "title": "دمج النماذج (Model Fusion)",
      "group": "routing",
      "description": "يدمج نموذج التحكيم المسودات أو يختار إحداها. قد يؤدي طلب واحد إلى عدة استدعاءات للمزوّدين.",
      "subsections": [
        {
          "title": "مثال على بث خطوات التفكير",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "دمج النماذج (Fusion)",
                "synthesize",
                "يدمج نموذج التحكيم المسودات أو يختار إحداها. قد يؤدي طلب واحد إلى عدة استدعاءات للمزوّدين."
              ],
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
      "description": "أرسل state وكائن questions باستخدام معرّفات الأسئلة كمفاتيح. اقرأ النتائج بالمعرّفات نفسها في answers. قد يكون التنفيذ أصليًا أو بالمحاكاة.",
      "subsections": [
        {
          "title": "أوليات القرار والمعايير",
          "table": {
            "headers": [
              "العنصر الأساسي",
              "النوع",
              "بنية الإخراج"
            ],
            "rows": [
              [
                "choice",
                "فئوي",
                "choice, probabilities"
              ],
              [
                "score",
                "عددي",
                "score, probabilities"
              ],
              [
                "noul",
                "منطقي",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "مواصفات واجهة REST API (POST /v1/systemone)",
          "code": {
            "title": "طلب قرار System One",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "استوديو Playground والقوالب المرئية الجاهزة",
          "bullets": [
            "محرر سياق الحالة State: إدخال السياق المطلوب تقييمه (سجلات الأمان، محادثات العملاء، الفروقات البرمجية، أو المعاملات المالية).",
            "منشئ الأسئلة المرئي: إضافة الأسئلة واختيار نوع الأولية (choice, score, noul) وضبط الخيارات مع إمكانية التبديل إلى JSON الخام."
          ]
        }
      ],
      "badge": "⚡ قرارات System One",
      "highlights": [
        "3 أوليات للقرار: الاختيار Choice (توزيع فئوي)، والدرجة Score (مقياس كمي)، والإثبات Noul (قرار ثنائي/منطقي)"
      ]
    },
    {
      "id": "providers",
      "title": "المزودون المدعومون والوضع بدون مفتاح",
      "group": "management",
      "description": "دعم العناوين الأساسية المخصصة (Base URL) لـ vLLM وLM Studio والبوابات المؤسسية المتوافقة",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "لا",
                "نعم (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "المزودون",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "عدة مزوّدين",
      "highlights": [
        "الوضع بدون مفتاح: ربط Ollama المحلي (http://localhost:11434) دون الحاجة لمفاتيح وهمية",
        "ربط بروكسي HTTP/SOCKS5 مخصص لكل مزود ومفتاح اعتماد"
      ]
    },
    {
      "id": "credentials",
      "title": "بيانات اعتماد المزودين وخزنة المفاتيح المشفرة",
      "group": "management",
      "description": "تُشفّر بيانات الاعتماد باستخدام ROUTER_MASTER_KEY. قد يتصل اختبار الملف بالمزوّد.",
      "subsections": [
        {
          "title": "بيانات الاعتماد",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "فحص الملف يمسح INVALID فقط؛ تبقى حدود المعدل فعالة."
          ]
        }
      ],
      "badge": "خزنة مشفرة",
      "highlights": [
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
                "[\"*\"]",
                "مصفوفة معرّفات النماذج المسموح بها للاستدلال"
              ],
              [
                "expiration_date",
                "سلسلة ISO",
                "null (أبدًا)",
                "الوقت بتوقيت UTC الذي تعيد الطلبات بعده HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "تحويل احتياطي بالأولوية"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "دمج النماذج (Fusion)"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "موجّه التقييم"
              ]
            ]
          }
        }
      ],
      "badge": "إدارة الوصول",
      "highlights": [
        "تحديد معدل الاستخدام: ضبط دقيق لعدد الطلبات في الدقيقة (RPM) والرموز في الدقيقة (TPM)",
        "انتهاء الصلاحية التلقائي: تحديد تاريخ ووقت انتهاء الصلاحية للمفاتيح المؤقتة"
      ]
    },
    {
      "id": "proxies",
      "title": "إدارة البروكسي والتوجيه الجغرافي",
      "group": "management",
      "description": "ربط بروكسي HTTP/SOCKS5 مخصص لكل مزود ومفتاح اعتماد",
      "subsections": [
        {
          "title": "أمثلة على صيغ البروكسي",
          "code": {
            "title": "تنسيقات URI للوكيل المدعومة",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "الخروج والموقع الجغرافي",
      "highlights": [
        "دعم كامل للبروتوكولات: HTTP وHTTPS وSOCKS5 (بالمصادقة الكاملة)",
        "أعلام ورموز الدول: تعيين رموز ISO (مثل US وDE وSG وJP) لتخطي القيود الإقليمية للمزودين"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "التعافي من الكوارث",
      "highlights": [
        "تشفير Fernet بمفتاح مشتق باستخدام PBKDF2-HMAC-SHA256 وملح عشوائي من 16 بايت.",
        "لا تتضمن النسخة الاحتياطية ملفات تعريف التوجيه ولا مفاتيح API للموجّه.",
        "عاين محتوى الاستيراد قبل دمجه على الخادم المستهدف."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "التحليلات",
      "description": "في التحليلات، اختر المزوّد والنموذج ووضع البث، ثم افتح السجلات المصفّاة لمراجعة كل محاولة.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "راجع الأخطاء والاستخدام في وحدة التحكم. التقديرات ليست فواتير؛ تسجيل المحتوى معطل افتراضيًا.",
          "table": {
            "headers": [
              "الحقل",
              "المعنى"
            ],
            "rows": [
              [
                "request_id",
                "معرّف الطلب"
              ],
              [
                "requested_model",
                "النموذج المطلوب"
              ],
              [
                "status",
                "حالة النتيجة"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "زمن الاستجابة بالمللي ثانية"
              ],
              [
                "input_tokens + output_tokens",
                "إجمالي الرموز"
              ],
              [
                "estimated_cost_usd",
                "التكلفة التقديرية بالدولار"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "قاطع الدائرة",
      "description": "يعتمد التوفر على حدود بيانات الاعتماد والنموذج والمشروع والوكيل.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "يمكن إعادة المحاولة بعد الانتظار؛ يعيد النجاح الحالة السليمة. الافتراضي: 3 أخطاء قابلة للإعادة وانتظار 60 ثانية.",
          "table": {
            "headers": [
              "الحالة",
              "المعنى"
            ],
            "rows": [
              [
                "HEALTHY",
                "متاح بعد نجاح الطلبات"
              ],
              [
                "DEGRADED",
                "تم اكتشاف أخطاء"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "انتظار مؤقت أو حد للمعدل"
              ],
              [
                "INVALID",
                "فشلت المصادقة؛ أصلح بيانات الاعتماد"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "مرجع API",
      "group": "system",
      "description": "افتح ‎/openapi.json على هذا الخادم لعرض مخطط HTTP الكامل.",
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
                "مفتاح الموجّه أو جلسة المسؤول",
                "إكمال محادثات نصية ومرئية متوافق مع OpenAI مع دعم البث"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "مفتاح الموجّه أو جلسة المسؤول",
                "أرسل model وinput بصيغة JSON. يحتوي الرد على بيانات صوتية."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "مفتاح الموجّه أو جلسة المسؤول",
                "ارفع model وfile في نموذج متعدد الأجزاء. صيغة الرد الافتراضية هي JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "مفتاح الموجّه أو جلسة المسؤول",
                "محرك قرارات Jev System One: تقييم الحالة بمعايير منفصلة (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "مفتاح الموجّه أو جلسة المسؤول",
                "اسم بديل لنقطة تقييم القرارات /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "مفتاح الموجّه أو جلسة المسؤول",
                "سرد النماذج النشطة والأسماء البديلة والمسارات الاحتياطية ومجموعات الدمج"
              ],
              [
                "POST",
                "/v1/messages",
                "مفتاح الموجّه أو جلسة المسؤول",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "مفتاح الموجّه أو جلسة المسؤول",
                "الإدخال غير الصالح أو النموذج غير المدعوم يعيد 400؛ لا تُسجّل المتجهات."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "مفتاح الموجّه أو جلسة المسؤول",
                "يعيد تقديراً لـ input_tokens دون استدعاء المزود."
              ],
              [
                "GET",
                "/v1/usage",
                "مفتاح الموجّه مطلوب",
                "إجماليات هذا المفتاح فقط؛ المنطقة الزمنية مطلوبة والحد 366 يوماً."
              ],
              [
                "POST",
                "/v1/responses",
                "مفتاح الموجّه أو جلسة المسؤول",
                "تُرفض خيارات حفظ الحالة؛ أعد إرسال الإدخال كاملاً."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "مفتاح Bearer للموجّه مطلوب",
                "يُغلق الاتصال بالرمز 4401 للمفتاح غير الصالح؛ لا يُعاد التوليد عند الانقطاع."
              ],
              [
                "GET / POST",
                "/api/tags",
                "مفتاح الموجّه أو جلسة المسؤول",
                "يعيد جميع النماذج النشطة وملفات التوجيه بتنسيق وسوم Ollama"
              ],
              [
                "POST",
                "/api/show",
                "مفتاح الموجّه أو جلسة المسؤول",
                "يعيد معلمات النموذج التفصيلية ومعلومات القالب وطول السياق"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "لا يوجد",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "تحويل النص إلى كلام",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "تفريغ الصوت",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "مرجع REST",
      "highlights": [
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
                "503",
                "الخدمة غير متاحة",
                "لا يوجد مرشح متاح",
                "تحقق من توفر الملفات وأعد المحاولة بعد انتهاء فترة الانتظار."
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
        "تشخيصات واضحة وقابلة للتنفيذ: توضيح دقيق لسبب العطل سواء كان نفاد الرصيد أو خطأ بالمفتاح أو عدم توفر النموذج"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "البيئة",
      "description": "اضبط ملف .env في جذر المشروع واحمِ الأسرار.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "المتغير",
              "الغرض"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "مفتاح التشفير؛ احتفظ بنسخة احتياطية"
              ],
              [
                "ADMIN_PASSWORD",
                "كلمة مرور المسؤول (12 محرفًا على الأقل)"
              ],
              [
                "JWT_SECRET",
                "سر JWT (32 محرفًا على الأقل)"
              ],
              [
                "FINGERPRINT_SALT",
                "ملح بصمة فريد (16 محرفًا على الأقل)"
              ],
              [
                "DATABASE_URL",
                "عنوان قاعدة البيانات؛ يعتمد مسار SQLite النسبي على دليل عمل العملية"
              ],
              [
                "COOKIE_SECURE",
                "ملفات ارتباط آمنة؛ false لاتصال HTTP المحلي فقط"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "نقاط النهاية الموسعة",
      "group": "system",
      "description": "الاستدلال والاستخدام وتشخيص الإدارة.",
      "subsections": [
        {
          "title": "الاستدلال",
          "table": {
            "headers": [
              "نقطة النهاية",
              "المصادقة",
              "الحقول",
              "ملاحظات"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "مفتاح الموجّه أو جلسة المسؤول",
                "model, input, encoding_format=float, dimensions, user",
                "الإدخال غير الصالح أو النموذج غير المدعوم يعيد 400؛ لا تُسجّل المتجهات."
              ],
              [
                "POST /v1/messages/count_tokens",
                "مفتاح الموجّه أو جلسة المسؤول",
                "model, max_tokens, messages, system, tools",
                "يعيد تقديراً لـ input_tokens دون استدعاء المزود."
              ],
              [
                "GET /v1/usage",
                "مفتاح الموجّه مطلوب",
                "start, end (ISO-8601)",
                "إجماليات هذا المفتاح فقط؛ المنطقة الزمنية مطلوبة والحد 366 يوماً."
              ],
              [
                "POST /v1/responses",
                "مفتاح الموجّه أو جلسة المسؤول",
                "model, input, tools, store=false, stream",
                "تُرفض خيارات حفظ الحالة؛ أعد إرسال الإدخال كاملاً."
              ],
              [
                "WebSocket /v1/responses",
                "مفتاح Bearer للموجّه مطلوب",
                "ResponsesRequest, response.cancel",
                "يُغلق الاتصال بالرمز 4401 للمفتاح غير الصالح؛ لا يُعاد التوليد عند الانقطاع."
              ]
            ]
          }
        },
        {
          "title": "تشخيص الإدارة",
          "table": {
            "headers": [
              "نقطة النهاية",
              "الغرض",
              "الأثر"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "فحص قدرات ملف تعريف واحد",
                "يستهلك حصة المزود؛ لا يغيّر الوصول إلى النموذج"
              ],
              [
                "POST /api/admin/routes/preview",
                "معاينة المرشحين وأسباب التخطي",
                "لقطة للقراءة فقط؛ دون استدعاءات أو حجوزات"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "حالة المزودين وTTFT",
                "يقرأ السجلات المحفوظة فقط"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "فترات تهدئة الوكيل",
                "عرض للقراءة فقط"
              ]
            ]
          }
        },
        {
          "title": "التوجيه",
          "bullets": [
            "فحص الملف يمسح INVALID فقط؛ تبقى حدود المعدل فعالة.",
            "تستمر حدود circuit breaker الفعالة بعد إعادة التشغيل.",
            "يختار Adaptive الملف الأقل انشغالاً ضمن الأولوية نفسها.",
            "لا تتجاوز الألفة عبر prompt_cache_key حالة التوفر.",
            "طابور القبول اختياري؛ القيمة الافتراضية لـ MYAIROUTER_ADMISSION_QUEUE_SECONDS هي 0."
          ]
        }
      ]
    }
  ]
};
