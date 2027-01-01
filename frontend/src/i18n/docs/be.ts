import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const be: DocContent = {
  "ui": {
    "searchPlaceholder": "Пошук па дакументацыі (напрыклад, Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Раздзелы дакументацыі не знойдзены.",
    "prevSection": "Папярэдні раздзел",
    "nextSection": "Наступны раздзел",
    "copied": "Скапіявана!",
    "copy": "Скапіяваць код",
    "endpoints": "Эндпоінты",
    "tocTitle": "Змест"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Агляд сістэмы",
      "group": "intro",
      "description": "Універсальны self-hosted ШІ-шлюз з 4 рухавікамі маршрутызацыі (Direct, Priority Fallback, Fusion, Jev System One), пулам ключоў і падтрымкай OpenAI і Ollama.",
      "subsections": [
        {
          "title": "Параўнанне рухавікоў маршрутызацыі",
          "table": {
            "headers": [
              "Рэжым",
              "Прэфікс ідэнтыфікатара",
              "Мэта",
              "Стратэгія",
              "Затрымка"
            ],
            "rows": [
              [
                "Прамая маршрутызацыя",
                "без прэфікса або provider/",
                "Мадэль аднаго правайдара",
                "Цыклічны перабор працоўных ключоў",
                "Мінімальная (адзін пераход)"
              ],
              [
                "Прыярытэтнае рэзерваванне",
                "route/*",
                "Упарадкаваны ланцужок мадэляў і профіляў",
                "Паслядоўна спрабуе наступнага кандыдата пры 429 / 5xx",
                "Хутка пры першым поспеху, устойліва пры збоях"
              ],
              [
                "Model Fusion",
                "fusion/*",
                "Ансамбль мадэляў і суддзя",
                "Паралельнае выкананне з узгодненым сінтэзам",
                "Павышаная (мадэлі і разважанні суддзі)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Дыскрэтныя прымітывы рашэнняў",
                "Хуткая ацэнка крытэрыяў і варыянтаў з калібраванымі імавернасцямі",
                "Звышнізкая / імгненна"
              ]
            ]
          }
        }
      ],
      "badge": "Базавая архітэктура",
      "highlights": [
        "4 рухавікі маршрутызацыі: Прамы, Прыярытэтны Fallback (укладзены), Ансамбль Model Fusion і Рашэнні Jev System One",
        "Поўная сумяшчальнасць з OpenAI API (/v1/chat/completions) і Ollama (/api/tags, /api/show)",
        "Надзейнае шыфраванне ключоў: AES-128-CBC Fernet пад кіраваннем ROUTER_MASTER_KEY",
        "Аўтаматычны Circuit Breaker з самааднаўленнем і прывязкай геа-проксі"
      ]
    },
    {
      "id": "quickstart",
      "title": "Хуткі старт",
      "group": "intro",
      "description": "Падключэнне любой бібліятэкі OpenAI SDK, cURL або Ollama-кліента да шлюза MyAIrouter за лічаныя секунды.",
      "subsections": [
        {
          "title": "1. Хуткі выклік праз cURL",
          "code": {
            "title": "Адказ чата праз cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python SDK (OpenAI)",
          "code": {
            "title": "Кліент Python (паток)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Кліент OpenAI на TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Наладка за 2 хвіліны"
    },
    {
      "id": "models",
      "title": "Адрасацыя і выбар мадэляў",
      "group": "models",
      "description": "Гнуткая шматузроўневая адрасацыя мадэляў: кананічныя slug-імёны, прамыя шляхі правайдэраў, ланцужкі fallback і ансамблі fusion.",
      "subsections": [
        {
          "title": "Іерархія адрасацыі мадэляў",
          "table": {
            "headers": [
              "Тып адрасацыі",
              "Прыклад запыту",
              "Паводзіны маршрутызацыі"
            ],
            "rows": [
              [
                "Кананічны ідэнтыфікатар",
                "gemini-2.5-flash",
                "Выбірае правайдара найвышэйшага прыярытэту з працоўнымі ключамі"
              ],
              [
                "З указаннем правайдара",
                "openrouter/meta-llama/llama-3.3-70b",
                "Накіроўвае запыт толькі ўказанаму правайдару"
              ],
              [
                "Профіль маршруту",
                "route/coding-fallback",
                "Пры памылках 429/5xx выконвае шматузроўневы рэзервовы ланцужок"
              ],
              [
                "Профіль ансамбля",
                "fusion/code-jury",
                "Паралельныя адказы некалькіх мадэляў аб’ядноўвае мадэль-суддзя"
              ]
            ]
          }
        },
        {
          "title": "Тыпы мадэляў: OpenAI-сумяшчальныя vs ⚡ Jev (System One)",
          "description": "MyAIrouter дазваляе наладжваць рэжым працы для кожнай мадэлі ў каталогу: стандартны OpenAI-сумяшчальны па змаўчанні або высакахуткасны рухавік рашэнняў Jev System One.",
          "bullets": [
            "Тып мадэлі па змаўчанні ('openai'): Стандартная генерацыя тэксту, развагі CoT і стрымінг (OpenAI, Gemini, Anthropic, Ollama і інш.).",
            "Рэжым Jev ('jev'): Хуткія рашэнні System One па дыскрэтных крытэрыях (choice, score, noul) з калібраванымі верагоднасцямі.",
            "Натыўны запуск vs Эмуляцыя: Натыўныя правайдэры (drex.nace, experientiallabs) атрымліваюць прамы запыт без затрымак; універсальныя LLM (GPT, Claude, Gemini, Groq) эмулююцца праз структураваны JSON.",
            "Кіраванне каталогам: Хуткія фільтры ('Усе тыпы', 'OpenAI', '⚡ Jev'), рэдагаванне мадэлі і масавае абнаўленне ('Set Model Type') у інтэрфейсе.",
            "Падтрымка API: Поле model_type ('openai' | 'jev') вяртаецца ў GET /v1/models і GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Адрасацыя"
    },
    {
      "id": "ollama",
      "title": "Сумяшчальнасць з Ollama API",
      "group": "models",
      "description": "Праглядайце спіс і звесткі пра мадэлі праз сумяшчальныя з Ollama эндпоінты. Для генерацыі выкарыстоўвайце OpenAI-сумяшчальны API.",
      "subsections": [
        {
          "title": "Выкарыстанне праз Ollama CLI",
          "code": {
            "title": "Bash / тэрмінал",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Падтрымліваемыя эндпоінты Ollama",
          "table": {
            "headers": [
              "Канцавы пункт",
              "Метад",
              "Апісанне"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Вяртае ўсе актыўныя мадэлі і профілі маршрутаў у фармаце тэгаў Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Вяртае падрабязныя параметры мадэлі, звесткі пра шаблон і даўжыню кантэксту"
              ],
              [
                "/api/version",
                "GET",
                "Вяртае звесткі пра версію сумяшчальнасці шлюза"
              ]
            ]
          }
        }
      ],
      "badge": "Прамая сумяшчальнасць з Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Рэйтынгі і бенчмаркі",
      "group": "models",
      "description": "Аўтаматычная інтэграцыя бенчмаркаў Artificial Analysis: індэкс якасці (0-100), хуткасць генерацыі (ток/с), кошт і кантэкст.",
      "subsections": [
        {
          "title": "Ключавыя паказчыкі мадэляў",
          "table": {
            "headers": [
              "Паказчык",
              "Дыяпазон",
              "Значэнне"
            ],
            "rows": [
              [
                "Індэкс якасці",
                "0 — 100",
                "Зводны індэкс інтэлекту паводле праграмавання, матэматыкі, разважанняў і выканання інструкцый"
              ],
              [
                "Хуткасць вываду",
                "10 — 300+ tok/s",
                "Медыянная хуткасць струменевай генерацыі на рэальных задачах"
              ],
              [
                "Акно кантэксту",
                "4K — 2M+ токенаў",
                "Максімальны ўваходны кантэкст, які падтрымлівае архітэктура мадэлі"
              ],
              [
                "Кошт за 1 млн токенаў",
                "$0.05 — $60.00",
                "Ацэнка сукупнага кошту мільёна ўваходных і выходных токенаў"
              ]
            ]
          }
        }
      ],
      "badge": "Тэсты прадукцыйнасці"
    },
    {
      "id": "model-limits",
      "title": "Ліміты API і квоты",
      "group": "models",
      "description": "Двухузроўневае абмежаванне хуткасці: абарона upstream-акаўнтаў (RPM/TPM па ключах) і кантроль квот кліентаў шлюза.",
      "subsections": [
        {
          "title": "Двухузроўневы кантроль лімітаў",
          "table": {
            "headers": [
              "Узровень",
              "Аб’ект",
              "Наладжвальныя параметры",
              "Дзеянне пры дасягненні ліміту"
            ],
            "rows": [
              [
                "Узровень правайдара",
                "Ключ правайдара",
                "Ліміт RPM, ліміт TPM, максімальная паралельнасць",
                "Прапускае заняты ключ і выбірае наступны даступны спраўны ключ"
              ],
              [
                "Узровень кліента маршрутызатара",
                "Ключ API маршрутызатара",
                "RPM, TPM, агульная квота запытаў, тэрмін дзеяння",
                "Вяртае кліенцкаму дадатку HTTP 429 — занадта шмат запытаў"
              ]
            ]
          }
        }
      ],
      "badge": "Квоты і RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Узроўні разваг (CoT)",
      "group": "routing",
      "description": "Універсальны параметр reasoning_effort з двухбаковай трансляцыяй фарматаў паміж OpenAI, Anthropic, Google Gemini і Groq.",
      "subsections": [
        {
          "title": "Прыклад запыту з reasoning_effort",
          "code": {
            "title": "Запыт разважання праз cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Матрыца трансляцыі параметраў",
          "table": {
            "headers": [
              "Стандартны параметр",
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
      "badge": "Узровень разважанняў"
    },
    {
      "id": "direct-routing",
      "title": "Прамая маршрутызацыя (Direct)",
      "group": "routing",
      "description": "Высокахуткасная прамая адпраўка запыту ў канкрэтную мадэль з балансаваннем Round-robin і імгненным пераключэннем ключоў.",
      "subsections": [
        {
          "title": "Прыклады прамога звароту",
          "code": {
            "title": "Запыты прамой маршрутызацыі",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Нізкая затрымка"
    },
    {
      "id": "priority-fallback",
      "title": "Прыярытэты і Fallback",
      "group": "routing",
      "description": "Шматузроўневыя чэргі пераключэння пры 429 лімітах або 5xx памылках, падтрымка ўкладзеных профіляў і груп ключоў.",
      "subsections": [
        {
          "title": "Прынцып працы ланцужка",
          "table": {
            "headers": [
              "Магчымасць",
              "Наладка",
              "Перавага"
            ],
            "rows": [
              [
                "Парадак кандыдатаў",
                "Упарадкаваны спіс (кандыдат 1 -> 2 -> 3)",
                "Спачатку спрабуе асноўныя танныя мадэлі, потым даражэйшыя рэзервовыя"
              ],
              [
                "Укладзеныя профілі",
                "candidate_type: 'profile'",
                "Дазваляе паўторна выкарыстоўваць базавыя чэргі, напрыклад route/standard у route/premium"
              ],
              [
                "Групы ключоў",
                "credential_group: 'folder_name' or 'all'",
                "Абмяжоўвае кандыдата ключамі каманды або выкарыстоўвае ўвесь пул правайдара"
              ],
              [
                "Перавызначэнні",
                "temperature, context_length, reasoning",
                "Наладжвае паводзіны кожнага рэзервовага кроку незалежна ад запыту"
              ]
            ]
          }
        }
      ],
      "badge": "Укладзеныя ланцужкі"
    },
    {
      "id": "fusion",
      "title": "Model Fusion (Ансамблі ШІ)",
      "group": "routing",
      "description": "Паралельнае выкананне некалькіх мадэляў і сінтэз эталоннага адказу мадэллю-суддзёй з струменевай перадачай ходу разваг.",
      "subsections": [
        {
          "title": "Струменевы вывад ходу абмеркавання",
          "code": {
            "title": "Паток ансамбля праз SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Стратэгіі працы суддзі",
          "table": {
            "headers": [
              "Стратэгія",
              "ID",
              "Прынцып працы"
            ],
            "rows": [
              [
                "Найлепшы з N",
                "best_of_n",
                "Параўноўвае ўсе чарнавікі і выбірае поўны адказ з найвышэйшай ацэнкай"
              ],
              [
                "Узгоднены адказ",
                "consensus",
                "Аб’ядноўвае найлепшыя ідэі і ліквідуе супярэчнасці ў адзіным адказе"
              ],
              [
                "Крытыка і перапрацоўка",
                "critique_and_rewrite",
                "Знаходзіць слабыя месцы кожнага чарнавіка і піша лепшы поўны адказ"
              ]
            ]
          }
        }
      ],
      "badge": "Ансамблі ШІ"
    },
    {
      "id": "jev-systemone",
      "title": "Рухавік хуткіх рашэнняў Jev (System One)",
      "group": "routing",
      "description": "Звышхуткі рухавік рашэнняў System One для аўтаномных агентаў, класіфікацыі, гардрэйлаў і ацэнкі па дыскрэтных рубрыках з калібраваным размеркаваннем верагоднасцяў.",
      "subsections": [
        {
          "title": "Прымітывы рашэнняў і рубрыкі",
          "table": {
            "headers": [
              "Прымітыў",
              "Тып",
              "Структура вываду",
              "Апісанне і прызначэнне"
            ],
            "rows": [
              [
                "choice",
                "Катэгарыяльны",
                "probabilities: {option: float}, choice: string",
                "Вылічвае калібраваныя імавернасці варыянтаў, напрыклад для намераў, прыярытэтаў і танальнасці."
              ],
              [
                "score",
                "Лікавы",
                "score: float, confidence: float",
                "Вылічвае лікавую ацэнку ў зададзеным дыяпазоне, напрыклад рызыку 0.0-1.0 або якасць 1-5."
              ],
              [
                "noul",
                "Булеў",
                "value: bool, confidence: float",
                "Правярае булева сцвярджэнне або ўмову бяспекі з ацэнкай упэўненасці."
              ]
            ]
          }
        },
        {
          "title": "Спецыфікацыя REST API (POST /v1/systemone)",
          "code": {
            "title": "Запыт рашэння System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Натыўнае выкананне vs Разумная эмуляцыя",
          "bullets": [
            "Натыўны роўтынг без затрымак: Спецыялізаваныя правайдэры (drex.nace, experientiallabs, typesafe.ai) атрымліваюць прамы запыт да System One з мінімальным часам водгуку.",
            "Універсальная структураваная JSON-эмуляцыя: Калі ў звычайнай мадэлі (напрыклад, gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku або лакальнай ollama) усталяваны model_type='jev', шлюз аўтаматычна генеруе строгі JSON-промпт, валідуе верагоднасці і нармалізуе адказ у фармат Jev.",
            "Празрыстая сумяшчальнасць з Chat API: Эндпоінт POST /v1/chat/completions празрыста апрацоўвае запыты рашэнняў, дазваляючы працаваць праз стандартныя OpenAI SDK.",
            "Падтрымка аліясаў: Эндпоінты POST /v1/systemone і POST /v1/decisions узаемазаменныя і маюць ідэнтычную функцыянальнасць."
          ]
        },
        {
          "title": "Студыя ў Playground і гатовыя прэсеты",
          "bullets": [
            "Вылучаны рэжым студыі: Укладка '⚡ Jev (System One)' у вэб-кансолі (/playground) для інтэрактыўнага тэсціравання мадэляў хуткіх рашэнняў.",
            "Рэдактар кантэксту State: Зручны ўвод кантэксту (профіль карыстальніка, лог аўдыту, дыфы коду, транзакцыі або тэкст палітык).",
            "Візуальны канструктар пытанняў: Даданне пытанняў, выбар прымітываў (choice, score, noul) і налада опцый з імгненнай валідацыяй або пераключэннем у JSON.",
            "4 убудаваныя прэсеты: Гатовыя сцэнарыі для эскалацыі падтрымкі, мадэрацыі кантэнту, рэвю коду ў PR і ацэнкі фінансавых рызык.",
            "Аналітыка і экспарт: Наглядныя гістаграмы размеркавання верагоднасцяў, датчыкі ўпэўненасці і экспарт гатовага коду для cURL, Python і Node.js."
          ]
        }
      ],
      "badge": "⚡ Рашэнні System One",
      "highlights": [
        "Рухавік рашэнняў System One: Імгненная класіфікацыя і ацэнка па рубрыках з калібраванымі верагоднасцямі",
        "3 прымітывы рашэнняў: Choice (катэгарыяльны выбар), Score (лікавы бал) і Noul (булева сцвярджэнне)",
        "Вылучаныя эндпоінты: POST /v1/systemone, POST /v1/decisions і празрыстая падтрымка POST /v1/chat/completions",
        "Натыўны роўтынг без затрымак для Jev-правайдэраў + структураваная JSON-эмуляцыя для любых LLM",
        "Інтэрактыўная студыя ў Playground: кантэкст State, Visual Builder, 4 прэсеты, графікі верагоднасцяў і экспарт коду"
      ]
    },
    {
      "id": "providers",
      "title": "Падтрымліваемыя правайдэры і Keyless-рэжым",
      "group": "management",
      "description": "Натыўная інтэграцыя з 12+ воблачнымі правайдэрамі і лакальнымі асяроддзямі, уключаючы Keyless-рэжым для ўласнага інстанса Ollama.",
      "subsections": [
        {
          "title": "Матрыца магчымасцей правайдэраў",
          "table": {
            "headers": [
              "Правайдар",
              "ID",
              "Прадвызначаны базавы URL",
              "Без ключа",
              "Струменевая перадача"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Не",
                "Так (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "Ollama (лакальна)",
                "ollama",
                "http://localhost:11434",
                "Так",
                "Так (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Не",
                "Так (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Не",
                "Так (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Не",
                "Так (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Налада Keyless-рэжыму для Ollama",
          "code": {
            "title": "Даданне Ollama праз API або інтэрфейс",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Некалькі правайдараў",
      "highlights": [
        "Падтрымка OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Keyless-рэжым: падключэнне лакальнай Ollama (http://localhost:11434) без фіктыўных ключоў",
        "Уласны Base URL для vLLM, LM Studio і карпаратыўных OpenAI-сумяшчальных шлюзаў",
        "Прывязка вылучаных HTTP/SOCKS5 проксі да ўліковых запісаў правайдэраў"
      ]
    },
    {
      "id": "credentials",
      "title": "Кіраванне ключамі правайдэраў (Vault)",
      "group": "management",
      "description": "Сховішча API-ключаў з банкаўскім шыфраваннем, аўтаматычнай праверкай працаздольнасці і групаваннем па папках.",
      "subsections": [
        {
          "title": "Ручны запуск праверкі ключа",
          "code": {
            "title": "Пункт праверкі стану",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Зашыфраванае сховішча",
      "highlights": [
        "Сіметрычнае шыфраванне AES-128-CBC Fernet: ключы шыфруюцца перад запісам у SQLite",
        "Маскіраванне ключоў: сакрэты ніколі не перадаюцца ў інтэрфейс (напрыклад, sk-ant...7a9f)",
        "Аўтаматычныя Health-чэкі: рэгулярная праверка валіднасці ключоў і квот правайдэра",
        "Групы ўліковых запісаў: падзел ключоў па папках (Production, Staging, Backup, Team)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Кліенцкія API-ключы і правы доступу",
      "group": "management",
      "description": "Выпуск, маніторынг і адкліканне кліенцкіх токенаў доступу (sk-router-...) з індывідуальнымі лімітамі RPM/TPM і белымі спісамі мадэляў.",
      "subsections": [
        {
          "title": "Параметры кліенцкага ключа",
          "table": {
            "headers": [
              "Поле",
              "Тып",
              "Прадвызначана",
              "Апісанне"
            ],
            "rows": [
              [
                "name",
                "string",
                "Абавязкова",
                "Зразумелая чалавеку назва кліента або дадатка"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (без ліміту)",
                "Максімальная колькасць HTTP-запытаў за 60 секунд"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (без ліміту)",
                "Максімальная агульная колькасць токенаў за 60 секунд"
              ],
              [
                "allowed_models",
                "string[]",
                "null (усе мадэлі)",
                "Масіў ідэнтыфікатараў мадэляў, дазволеных для генерацыі"
              ],
              [
                "expires_at",
                "Радок ISO",
                "null (бестэрмінова)",
                "Адметка часу UTC, пасля якой запыты вяртаюць HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Кіраванне доступам",
      "highlights": [
        "Незваротнае хэшаванне SHA-256: сакрэтныя ключы не захоўваюцца ў адкрытым выглядзе ў БД",
        "Квоты і ліміты: асобны кантроль запытаў у хвіліну (RPM) і токенаў у хвіліну (TPM)",
        "Белыя спісы мадэляў: абмежаванне доступу толькі да дазволеных мадэляў і профіляў",
        "Тэрмін дзеяння (TTL): аўтаматычнае адключэнне ключоў пасля заканчэння пазначанай даты"
      ]
    },
    {
      "id": "proxies",
      "title": "Проксі-серверы і геа-маршрутызацыя",
      "group": "management",
      "description": "Маршрутызацыя запытаў да правайдэраў праз HTTP і SOCKS5 проксі з вымярэннем затрымкі і абыходам блакаванняў.",
      "subsections": [
        {
          "title": "Фарматы URI проксі-сервераў",
          "code": {
            "title": "Падтрыманыя фарматы URI проксі",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Выходны трафік і геаграфія",
      "highlights": [
        "Падтрымка пратаколаў: HTTP, HTTPS і SOCKS5 (socks5://user:pass@host:port)",
        "Геа-меткі краін: прывязка ISO-кодаў (US, DE, SG, JP) для абыходу абмежаванняў правайдэраў",
        "Замер пінгу і затрымкі: аўтаматычны тэст RTT пры даданні і планавай праверцы",
        "Ізаляцыя на ўзроўні ключа: прывязка вылучанага проксі да канкрэтнага ключа ці правайдэра"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Рэзервовае капіраванне і аднаўленне",
      "group": "system",
      "description": "Экспарт і імпарт правайдараў, іх уліковых даных і, пры патрэбе, проксі ў зашыфраваным JSON.",
      "subsections": [
        {
          "title": "Экспарт рэзервовай копіі праз API",
          "code": {
            "title": "Пункт зашыфраванай копіі",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Аварыйнае аднаўленне",
      "highlights": [
        "Шыфраванне Fernet з ключом PBKDF2-HMAC-SHA256 і выпадковай 16-байтавай соллю.",
        "Профілі маршрутызацыі і ключы API маршрутызатара не ўваходзяць у рэзервовую копію.",
        "Праглядзіце змены перад імпартам на мэтавы сервер.",
        "Адсутнасць прывязкі: імгненны перанос паміж серверамі, VPS і Docker-кантэйнерамі"
      ]
    },
    {
      "id": "analytics",
      "title": "Аналітыка, логі і Waterfall-трасіроўка",
      "group": "system",
      "description": "Скразная тэлеметрыя трафіка з улікам токенаў, разлікам выдаткаў, графікамі затрымак і інтэрактыўнай Waterfall-трасіроўкай.",
      "subsections": [
        {
          "title": "Схема запісу лога",
          "table": {
            "headers": [
              "Поле",
              "Тып",
              "Апісанне"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Унікальны ідэнтыфікатар аперацыі запыту генерацыі"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Час атрымання запыту кліента ў UTC"
              ],
              [
                "client_key_id",
                "string",
                "ID ключа API кліента, які даў доступ, або 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Зыходны параметр model з запыту кліента"
              ],
              [
                "model_resolved",
                "string",
                "Кананічны ідэнтыфікатар мадэлі і правайдар, які выканаў запыт"
              ],
              [
                "status_code",
                "integer",
                "Выніковы HTTP-статус адказу кліенту, напрыклад 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Поўны час адказу ў мілісекундах"
              ],
              [
                "prompt_tokens",
                "integer",
                "Колькасць токенаў уваходных паведамленняў"
              ],
              [
                "completion_tokens",
                "integer",
                "Колькасць токенаў адказу, уключаючы разважанні"
              ],
              [
                "cost_usd",
                "float",
                "Вылічаны кошт паводле тарыфаў правайдара на токены"
              ]
            ]
          }
        }
      ],
      "badge": "Назіральнасць",
      "highlights": [
        "Трохмерны ўлік токенаў: асобны падлік prompt-, completion- і reasoning-токенаў",
        "Waterfall-трасіроўка: пакрокавая візуалізацыя кожнай спробы, таймаўта і пераключэння на fallback",
        "Фінансавы ўлік: разлік ацэначнага кошту ў USD на аснове тарыфаў правайдэраў",
        "Экспарт аўдыту: фільтрацыя і выгрузка логаў па статусах адказаў, кліентах, мадэлях і датах"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker і ізаляцыя збояў",
      "group": "system",
      "description": "Аўтамат станаў, які ізалюе нестабільных або перагружаных правайдэраў, абараняючы кліенцкія праграмы ад каскадных таймаўтаў.",
      "subsections": [
        {
          "title": "Жыццёвы цыкл станаў аўтамата",
          "table": {
            "headers": [
              "Пераход",
              "Умова",
              "Дзеянне"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 збояў запар (5xx / тайм-аўт)",
                "Адкрыць аўтамат абароны; пазначыць ключ недаступным; запусціць таймер на 30 с"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Скончыўся перыяд чакання (30 с)",
                "Дазволіць адзін пробны запыт для праверкі правайдара"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Праверка паспяховая з HTTP 200",
                "Абнуліць лічыльнік збояў; вярнуць ключ у актыўны пул"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Праверка завяршылася збоем або тайм-аўтам",
                "Перазапусціць чаканне 30 с; пакінуць ключ ізаляваным"
              ]
            ]
          }
        }
      ],
      "badge": "Механізм адмоваўстойлівасці",
      "highlights": [
        "3 працоўныя станы: CLOSED (норма, трафік ідзе), OPEN (ізаляваны, перанакіраванне), HALF-OPEN (праверка)",
        "Парог спрацоўвання: аўтаматычнае размыканне пасля 5 запар памылак 5xx або таймаўтаў",
        "Перыяд астуджэння: 30 секунд утрымання перад адпраўкай спробнага запыту для праверкі даступнасці",
        "Незаўважна для кліентаў: наступны кандыдат у профілі Fallback імгненна апрацоўвае запыт без памылак"
      ]
    },
    {
      "id": "api-reference",
      "title": "Поўны даведнік REST API",
      "group": "system",
      "description": "Поўны каталог усіх публічных эндпоінтаў інферэнсу і адміністрацыйных інтэрфейсаў кіравання шлюзам MyAIrouter.",
      "subsections": [
        {
          "title": "Табліца публічных і адміністрацыйных эндпоінтаў",
          "table": {
            "headers": [
              "Метад",
              "Шлях",
              "Схема аўтарызацыі",
              "Прызначэнне"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Тэкставыя і візуальныя адказы чата, сумяшчальныя з OpenAI, з падтрымкай патоку"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Перадайце model і input у JSON. Адказ змяшчае аўдыя."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Перадайце model і file у multipart-форме. Прадвызначаны фармат адказу — JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Рухавік рашэнняў Jev System One: ацэнка стану паводле дыскрэтных крытэрыяў (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Псеўданім пункта ацэнкі рашэнняў /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Спіс усіх актыўных мадэляў, псеўданімаў, рэзервовых маршрутаў і ансамбляў"
              ],
              [
                "GET",
                "/api/tags",
                "Неабавязкова / няма",
                "Пратакол Ollama: спіс лакальных і маршрутызаваных мадэляў"
              ],
              [
                "POST",
                "/api/show",
                "Неабавязкова / няма",
                "Пратакол Ollama: прагляд архітэктуры, параметраў і ліцэнзіі мадэлі"
              ],
              [
                "GET",
                "/api/version",
                "Няма",
                "Пратакол Ollama: вяртае тэг версіі сумяшчальнасці"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Сесія адміністратара / токен",
                "Спіс зашыфраваных ключоў правайдараў з метрыкамі стану"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Сесія адміністратара / токен",
                "Стварэнне маршруту Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Сесія адміністратара / токен",
                "Стварэнне профілю Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Сесія адміністратара / токен",
                "Атрыманне аб’ёмаў токенаў, размеркаванняў затрымак і кошту ў рэальным часе"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Сесія адміністратара / токен",
                "Стварэнне зашыфраванага JSON-архіва рэзервовай копіі з паролем"
              ]
            ]
          }
        },
        {
          "title": "Сінтэз маўлення",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Распазнаванне маўлення",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Даведнік REST",
      "highlights": [
        "Сумяшчальнасць з OpenAI: /v1/chat/completions, /v1/models (прамая замена ў любых SDK)",
        "Рашэнні Jev System One: /v1/systemone, /v1/decisions (хуткая дыскрэтная класіфікацыя)",
        "Пратакол Ollama: /api/tags, /api/show, /api/version",
        "Кіраванне канфігурацыяй: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Сістэма і маніторынг: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Коды памылак HTTP і дыягностыка",
      "group": "system",
      "description": "Падрабязны разбор кодаў стану HTTP, якія вяртаюцца шлюзам, спецыфікацыя фармату памылак JSON і інструкцыі па іх выпраўленні.",
      "subsections": [
        {
          "title": "Каталог кодаў стану HTTP",
          "table": {
            "headers": [
              "Статус",
              "Назва памылкі",
              "Імаверная прычына",
              "Рашэнне"
            ],
            "rows": [
              [
                "400",
                "Некарэктны запыт",
                "Некарэктнае цела JSON або недапушчальны тып параметра",
                "Праверце сінтаксіс JSON і тыпы даных паводле спецыфікацыі API"
              ],
              [
                "401",
                "Не аўтарызаваны",
                "Адсутнічае або несапраўдны ключ API Bearer sk-router-...",
                "Стварыце сапраўдны кліенцкі ключ API ў панэлі адміністратара і перадайце ў загалоўку Authorization"
              ],
              [
                "403",
                "Доступ забаронены",
                "Ключ кліента існуе, але запытаная мадэль не дазволена",
                "Дадайце запытаную мадэль у allowed_models у наладах ключа кліента"
              ],
              [
                "404",
                "Не знойдзена",
                "Ідэнтыфікатар запытанай мадэлі адсутнічае ў базе маршрутызатара",
                "Праверце /v1/models або стварыце супастаўленне мадэлі ці рэзервовы маршрут"
              ],
              [
                "422",
                "Немагчыма апрацаваць даныя",
                "Палі запыту не прайшлі праверку Pydantic",
                "Праглядзіце падрабязнасці памылкі, каб знайсці некарэктнае поле і неадпаведнасць тыпаў"
              ],
              [
                "429",
                "Перавышаны ліміт запытаў",
                "Кліент перавысіў квоту RPM ці TPM або правайдар вярнуў 429",
                "Паменшыце паралельнасць запытаў або павялічце ліміты RPM/TPM у наладах ключа"
              ],
              [
                "502",
                "Памылка шлюза",
                "Усе кандыдаты правайдараў завяршыліся няўдала або вярнулі памылкі",
                "Праверце ключы API правайдараў, сетку і налады проксі маршрутызатара"
              ],
              [
                "504",
                "Скончыўся час чакання шлюза",
                "Правайдар не адказаў да заканчэння часу чакання",
                "Павялічце час чакання мадэлі або наладзьце рэзервовы маршрут да хутчэйшага правайдара (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Ліквідацыя няспраўнасцей",
      "highlights": [
        "Стандартная схема памылак OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Выразнае раздзяленне: размежаванне памылак кліента (4xx) і збояў правайдэраў (502/504)",
        "Інфарматыўныя апісанні: паведамленні паказваюць канкрэтную прычыну (няслушны ключ, вычарпаны ліміт або мадэль не знойдзена)",
        "Апрацоўка Rate Limit: адказы 429 змяшчаюць інфармацыю аб перавышэнні лімітаў RPM або TPM"
      ]
    },
    {
      "id": "env-config",
      "title": "Пераменныя асяроддзя і дэплой",
      "group": "system",
      "description": "Поўны пералік параметраў канфігурацыі для прамысловага разгортвання MyAIrouter з Docker, PostgreSQL і systemd.",
      "subsections": [
        {
          "title": "Асноўныя пераменныя асяроддзя",
          "table": {
            "headers": [
              "Зменная",
              "Прадвызначана",
              "Абавязкова",
              "Апісанне"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(ствараецца пры першым запуску)",
                "Рэкамендуецца",
                "32-байтавы ключ Base64 для сіметрычнага шыфравання Fernet усіх сакрэтаў API"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Не",
                "Асінхронны радок падключэння SQLAlchemy, напрыклад postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Не",
                "IP сеткавага інтэрфейсу для прывязкі HTTP-сервера"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Не",
                "TCP-порт запытаў генерацыі і адміністрацыйнага трафіку"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Не",
                "Падрабязнасць журналаў: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Не",
                "Час чакання правайдара ў секундах перад рэзервовым пераходам"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Не",
                "Дазволеныя крыніцы для загалоўкаў CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Не",
                "URL хоста для пошуку лакальных мадэляў Ollama і маршрутызацыі да іх"
              ]
            ]
          }
        },
        {
          "title": "Прыклад Docker Compose для продакшана",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Разгортванне",
      "highlights": [
        "ROUTER_MASTER_KEY: крытычна важны 32-байтны base64 ключ для шыфравання ўсіх сакрэтаў у БД",
        "DATABASE_URL: пераключэнне са стандартнай SQLite на высоканагружаную PostgreSQL",
        "CORS_ORIGINS: падзелены коскамі спіс дазволеных даменаў для бяспечнага доступу вэб-інтэрфейсу",
        "OLLAMA_BASE_URL: базавы адрас дэмана Ollama для аўтаматычнага выяўлення мадэляў (па змаўч. http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Пашыраныя API і адмін-эндпоінты",
      "group": "models",
      "description": "Новыя эндпоінты генерацыі, уліку і адміністравання з плана інтэграцыі Sub2API. Непадтрыманыя аперацыі адхіляюцца відавочна да звяртання да пастаўшчыка.",
      "badge": "Пашыраныя API і адмін-эндпоінты",
      "highlights": [
        "Новыя эндпоінты генерацыі, уліку і адміністравання з плана інтэграцыі Sub2API. Непадтрыманыя аперацыі адхіляюцца відавочна да звяртання да пастаўшчыка.",
        "Пашыраныя API і адмін-эндпоінты (1)",
        "Пашыраныя API і адмін-эндпоінты (2)",
        "Пашыраныя API і адмін-эндпоінты (3)"
      ],
      "subsections": [
        {
          "title": "Пашыраныя API і адмін-эндпоінты",
          "table": {
            "headers": [
              "Эндпоінт",
              "Доступ",
              "Падтрымліваемыя палі",
              "Памылкі / заўвагі"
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
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ]
            ]
          }
        },
        {
          "title": "Пашыраныя API і адмін-эндпоінты",
          "table": {
            "headers": [
              "Эндпоінт",
              "Падтрымліваемыя палі",
              "Памылкі / заўвагі"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "POST /api/admin/routes/preview",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў"
              ]
            ]
          }
        },
        {
          "title": "Пашыраныя API і адмін-эндпоінты",
          "bullets": [
            "Новыя эндпоінты генерацыі, уліку і адміністравання з плана інтэграцыі Sub2API. Непадтрыманыя аперацыі адхіляюцца відавочна да звяртання да пастаўшчыка.",
            "Пашыраныя API і адмін-эндпоінты — Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў (1).",
            "Пашыраныя API і адмін-эндпоінты — Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў (2).",
            "Пашыраныя API і адмін-эндпоінты — Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў (3).",
            "Пашыраныя API і адмін-эндпоінты — Падрабязнае лакалізаванае апісанне ўмоваў адказу і абмежаванняў (4)."
          ]
        }
      ]
    }
  ]
};
