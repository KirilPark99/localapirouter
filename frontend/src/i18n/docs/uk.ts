import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const uk: DocContent = {
  "ui": {
    "searchPlaceholder": "Пошук по документації (наприклад, Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Розділи документації не знайдені.",
    "prevSection": "Попередній розділ",
    "nextSection": "Наступний розділ",
    "copied": "Скопійовано!",
    "copy": "Скопіювати код",
    "endpoints": "Ендпоінти",
    "tocTitle": "Зміст"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Огляд системи",
      "group": "intro",
      "description": "Універсальний self-hosted ШІ-шлюз із 4 механізмами маршрутизації (Direct, Priority Fallback, Fusion, Jev System One), пулом ключів та підтримкою протоколів OpenAI й Ollama.",
      "subsections": [
        {
          "title": "Порівняння рушіїв маршрутизації",
          "table": {
            "headers": [
              "Режим",
              "Префікс ідентифікатора",
              "Ціль",
              "Стратегія",
              "Затримка"
            ],
            "rows": [
              [
                "Пряма маршрутизація",
                "без префікса або provider/",
                "Модель одного провайдера",
                "Циклічний перебір робочих ключів",
                "Мінімальна (один перехід)"
              ],
              [
                "Пріоритетне резервування",
                "route/*",
                "Упорядкований ланцюжок моделей і профілів",
                "Послідовно пробує наступного кандидата при 429 / 5xx",
                "Швидко при першому успіху, стійко при збоях"
              ],
              [
                "Model Fusion",
                "fusion/*",
                "Ансамбль моделей і суддя",
                "Паралельне виконання з узгодженим синтезом",
                "Підвищена (моделі й міркування судді)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Дискретні примітиви рішень",
                "Швидка оцінка критеріїв і варіантів із каліброваними ймовірностями",
                "Наднизька / миттєво"
              ]
            ]
          }
        }
      ],
      "badge": "Базова архітектура",
      "highlights": [
        "4 рушії маршрутизації: Прямий, Пріоритетний Fallback (вкладений), Ансамбль Model Fusion та Рішення Jev System One",
        "Повна сумісність з OpenAI API (/v1/chat/completions) та Ollama (/api/tags, /api/show)",
        "Надійне шифрування ключів: AES-128-CBC Fernet під контролем ROUTER_MASTER_KEY",
        "Автоматичний Circuit Breaker із самовідновленням та прив'язкою гео-проксі"
      ]
    },
    {
      "id": "quickstart",
      "title": "Швидкий старт",
      "group": "intro",
      "description": "Підключення будь-якої бібліотеки OpenAI SDK, cURL або Ollama-клієнта до шлюзу MyAIrouter за лічені секунди.",
      "subsections": [
        {
          "title": "1. Швидкий виклик через cURL",
          "code": {
            "title": "Відповідь чату через cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python SDK (OpenAI)",
          "code": {
            "title": "Клієнт Python (потік)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Клієнт OpenAI на TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Налаштування за 2 хвилини"
    },
    {
      "id": "models",
      "title": "Адресація та вибір моделей",
      "group": "models",
      "description": "Гнучка багаторівнева адресація моделей: канонічні slug-імена, прямі провайдерні шляхи, ланцюжки fallback та ансамблі fusion.",
      "subsections": [
        {
          "title": "Ієрархія адресації моделей",
          "table": {
            "headers": [
              "Тип адресації",
              "Приклад запиту",
              "Поведінка маршрутизації"
            ],
            "rows": [
              [
                "Канонічний ідентифікатор",
                "gemini-2.5-flash",
                "Вибирає провайдера найвищого пріоритету з робочими ключами"
              ],
              [
                "Із зазначенням провайдера",
                "openrouter/meta-llama/llama-3.3-70b",
                "Спрямовує запит лише вказаному провайдеру"
              ],
              [
                "Профіль маршруту",
                "route/coding-fallback",
                "При помилках 429/5xx виконує багаторівневий резервний ланцюжок"
              ],
              [
                "Профіль ансамблю",
                "fusion/code-jury",
                "Паралельні відповіді кількох моделей об’єднує модель-суддя"
              ]
            ]
          }
        },
        {
          "title": "Типи моделей: OpenAI-сумісні vs ⚡ Jev (System One)",
          "description": "MyAIrouter дозволяє налаштовувати режим роботи для кожної моделі в каталозі: стандартний OpenAI-сумісний за замовчуванням або високошвидкісний рушій рішень Jev System One.",
          "bullets": [
            "Тип моделі за замовчуванням ('openai'): Стандартна генерація тексту, міркування CoT та стрімінг (OpenAI, Gemini, Anthropic, Ollama тощо).",
            "Режим Jev ('jev'): Швидкі рішення System One за дискретними критеріями (choice, score, noul) із каліброваними ймовірностями.",
            "Нативний запуск vs Емуляція: Нативні провайдери (drex.nace, experientiallabs) отримують прямий запит без затримок; універсальні LLM (GPT, Claude, Gemini, Groq) емулюються через структурований JSON.",
            "Керування каталогом: Швидкі фільтри ('Всі типи', 'OpenAI', '⚡ Jev'), редагування моделі та масове оновлення ('Set Model Type') в інтерфейсі.",
            "Підтримка API: Поле model_type ('openai' | 'jev') повертається в GET /v1/models та GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Адресація"
    },
    {
      "id": "ollama",
      "title": "Сумісність з Ollama API",
      "group": "models",
      "description": "Переглядайте список і відомості про моделі через сумісні з Ollama ендпоінти. Для генерації використовуйте OpenAI-сумісний API.",
      "subsections": [
        {
          "title": "Використання через Ollama CLI",
          "code": {
            "title": "Bash / термінал",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Підтримувані ендпоінти Ollama",
          "table": {
            "headers": [
              "Ендпоінт",
              "Метод",
              "Опис"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Повертає всі активні моделі та профілі маршрутів у форматі тегів Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Повертає докладні параметри моделі, відомості про шаблон і довжину контексту"
              ],
              [
                "/api/version",
                "GET",
                "Повертає відомості про версію сумісності шлюзу"
              ]
            ]
          }
        }
      ],
      "badge": "Пряма сумісність з Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Рейтинги та бенчмарки",
      "group": "models",
      "description": "Автоматична інтеграція бенчмарків Artificial Analysis: індекс якості (0-100), швидкість генерації (ток/с), вартість та контекст.",
      "subsections": [
        {
          "title": "Ключові показники моделей",
          "table": {
            "headers": [
              "Показник",
              "Діапазон",
              "Значення"
            ],
            "rows": [
              [
                "Індекс якості",
                "0 — 100",
                "Зведений індекс інтелекту за програмуванням, математикою, міркуваннями та виконанням інструкцій"
              ],
              [
                "Швидкість виводу",
                "10 — 300+ tok/s",
                "Медіанна швидкість потокової генерації на реальних завданнях"
              ],
              [
                "Вікно контексту",
                "4K — 2M+ токенів",
                "Максимальний вхідний контекст, підтримуваний архітектурою моделі"
              ],
              [
                "Ціна за 1 млн токенів",
                "$0.05 — $60.00",
                "Оцінка сукупної вартості мільйона вхідних і вихідних токенів"
              ]
            ]
          }
        }
      ],
      "badge": "Тести продуктивності"
    },
    {
      "id": "model-limits",
      "title": "Ліміти API та квоти",
      "group": "models",
      "description": "Дворівневе обмеження швидкості: захист upstream-акаунтів (RPM/TPM за ключами) та контроль квот клієнтів шлюзу.",
      "subsections": [
        {
          "title": "Дворівневий контроль лімітів",
          "table": {
            "headers": [
              "Рівень",
              "Об’єкт",
              "Налаштовувані параметри",
              "Дія при досягненні ліміту"
            ],
            "rows": [
              [
                "Рівень провайдера",
                "Ключ провайдера",
                "Ліміт RPM, ліміт TPM, максимальна паралельність",
                "Пропускає зайнятий ключ і вибирає наступний доступний справний ключ"
              ],
              [
                "Рівень клієнта маршрутизатора",
                "Ключ API маршрутизатора",
                "RPM, TPM, загальна квота запитів, строк дії",
                "Повертає клієнтському застосунку HTTP 429 — забагато запитів"
              ]
            ]
          }
        }
      ],
      "badge": "Квоти й RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Рівні міркувань (CoT)",
      "group": "routing",
      "description": "Універсальний параметр reasoning_effort із двосторонньою трансляцією форматів між OpenAI, Anthropic, Google Gemini та Groq.",
      "subsections": [
        {
          "title": "Приклад запиту з reasoning_effort",
          "code": {
            "title": "Запит міркування через cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Матриця трансляції параметрів",
          "table": {
            "headers": [
              "Стандартний параметр",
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
      "badge": "Рівень міркувань"
    },
    {
      "id": "direct-routing",
      "title": "Пряма маршрутизація (Direct)",
      "group": "routing",
      "description": "Високошвидкісна пряма відправка запиту в конкретну модель із балансуванням Round-robin та миттєвим перемиканням ключів.",
      "subsections": [
        {
          "title": "Приклади прямого звернення",
          "code": {
            "title": "Запити прямої маршрутизації",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Низька затримка"
    },
    {
      "id": "priority-fallback",
      "title": "Пріоритети та Fallback",
      "group": "routing",
      "description": "Багаторівневі черги перемикання при 429 лімітах або 5xx помилках, підтримка вкладених профілів та груп ключів.",
      "subsections": [
        {
          "title": "Принцип роботи ланцюжка",
          "table": {
            "headers": [
              "Можливість",
              "Налаштування",
              "Перевага"
            ],
            "rows": [
              [
                "Порядок кандидатів",
                "Упорядкований список (кандидат 1 -> 2 -> 3)",
                "Спочатку пробує основні дешевші моделі, потім дорожчі резервні"
              ],
              [
                "Вкладені профілі",
                "candidate_type: 'profile'",
                "Дозволяє повторно використовувати базові черги, наприклад route/standard у route/premium"
              ],
              [
                "Групи ключів",
                "credential_group: 'folder_name' or 'all'",
                "Обмежує кандидата ключами команди або використовує весь пул провайдера"
              ],
              [
                "Перевизначення",
                "temperature, context_length, reasoning",
                "Налаштовує поведінку кожного резервного кроку незалежно від запиту"
              ]
            ]
          }
        }
      ],
      "badge": "Вкладені ланцюжки"
    },
    {
      "id": "fusion",
      "title": "Model Fusion (Ансамблі ШІ)",
      "group": "routing",
      "description": "Паралельне виконання кількох моделей та синтез еталонної відповіді моделлю-суддею з потоковою передачею ходу міркувань.",
      "subsections": [
        {
          "title": "Потокове виведення обговорення",
          "code": {
            "title": "Потік ансамблю через SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Стратегії роботи судді",
          "table": {
            "headers": [
              "Стратегія",
              "ID",
              "Принцип роботи"
            ],
            "rows": [
              [
                "Найкращий із N",
                "best_of_n",
                "Порівнює всі чернетки й вибирає повну відповідь із найвищою оцінкою"
              ],
              [
                "Узгоджена відповідь",
                "consensus",
                "Об’єднує найкращі ідеї та усуває суперечності в єдиній відповіді"
              ],
              [
                "Критика й переробка",
                "critique_and_rewrite",
                "Знаходить слабкі місця кожної чернетки й пише кращу повну відповідь"
              ]
            ]
          }
        }
      ],
      "badge": "Ансамблі ШІ"
    },
    {
      "id": "jev-systemone",
      "title": "Рушій швидких рішень Jev (System One)",
      "group": "routing",
      "description": "Надшвидкий рушій рішень System One для автономних агентів, класифікації, гардрейлів та оцінювання за дискретними рубриками з каліброваним розподілом ймовірностей.",
      "subsections": [
        {
          "title": "Примітиви рішень та рубрики",
          "table": {
            "headers": [
              "Примітив",
              "Тип",
              "Структура виводу",
              "Опис і призначення"
            ],
            "rows": [
              [
                "choice",
                "Категоріальний",
                "probabilities: {option: float}, choice: string",
                "Обчислює калібровані ймовірності варіантів, наприклад для намірів, пріоритетів і тональності."
              ],
              [
                "score",
                "Числовий",
                "score: float, confidence: float",
                "Обчислює числову оцінку в заданому діапазоні, наприклад ризик 0.0-1.0 або якість 1-5."
              ],
              [
                "noul",
                "Булевий",
                "value: bool, confidence: float",
                "Перевіряє булеве твердження або умову безпеки з оцінкою впевненості."
              ]
            ]
          }
        },
        {
          "title": "Специфікація REST API (POST /v1/systemone)",
          "code": {
            "title": "Запит рішення System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Нативне виконання vs Розумна емуляція",
          "bullets": [
            "Нативний роутинг без затримок: Спеціалізовані провайдери (drex.nace, experientiallabs, typesafe.ai) отримують прямий запит до System One із мінімальним часом відгуку.",
            "Універсальна структурована JSON-емуляція: Якщо у звичайної моделі (наприклад, gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku або локальної ollama) встановлено model_type='jev', шлюз автоматично генерує суворий JSON-промпт, валідує ймовірності та нормалізує відповідь у формат Jev.",
            "Прозора сумісність із Chat API: Ендпоінт POST /v1/chat/completions прозоро обробляє запити рішень, дозволяючи працювати через стандартні OpenAI SDK.",
            "Підтримка аліасів: Ендпоінти POST /v1/systemone та POST /v1/decisions взаємозамінні та мають ідентичну функціональність."
          ]
        },
        {
          "title": "Студія в Playground та готові пресети",
          "bullets": [
            "Виділений режим студії: Вкладка '⚡ Jev (System One)' у веб-консолі (/playground) для інтерактивного тестування моделей швидких рішень.",
            "Редактор контексту State: Зручне введення контексту (профіль користувача, лог аудиту, дифи коду, транзакції або текст політик).",
            "Візуальний конструктор питань: Додавання питань, вибір примітивів (choice, score, noul) та налаштування опцій із миттєвою валідацією або перемиканням у JSON.",
            "4 вбудовані пресети: Готові сценарії для ескалації підтримки, модерації контенту, рев'ю коду в PR та оцінки фінансових ризиків.",
            "Аналітика та експорт: Наочні гістограми розподілу ймовірностей, датчики впевненості та експорт готового коду для cURL, Python і Node.js."
          ]
        }
      ],
      "badge": "⚡ Рішення System One",
      "highlights": [
        "Рушій рішень System One: Миттєва класифікація та оцінювання за рубриками з каліброваними ймовірностями",
        "3 примітиви рішень: Choice (категоріальний вибір), Score (числовий бал) та Noul (булеве твердження)",
        "Виділені ендпоінти: POST /v1/systemone, POST /v1/decisions та прозора підтримка POST /v1/chat/completions",
        "Нативний роутинг без затримок для Jev-провайдерів + структурована JSON-емуляція для будь-яких LLM",
        "Інтерактивна студія в Playground: контекст State, Visual Builder, 4 пресети, графіки ймовірностей та експорт коду"
      ]
    },
    {
      "id": "providers",
      "title": "Підтримувані провайдери та Keyless-режим",
      "group": "management",
      "description": "Нативна інтеграція з 12+ хмарними провайдерами та локальними середовищами виконання, включаючи Keyless-режим для власного інстансу Ollama.",
      "subsections": [
        {
          "title": "Матриця можливостей провайдерів",
          "table": {
            "headers": [
              "Провайдер",
              "ID",
              "Типовий базовий URL",
              "Без ключа",
              "Потокова передача"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Ollama (локально)",
                "ollama",
                "http://localhost:11434",
                "Так",
                "Так (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Ні",
                "Так (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Ні",
                "Так (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Налаштування Keyless-режиму для Ollama",
          "code": {
            "title": "Додавання Ollama через API або інтерфейс",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Кілька провайдерів",
      "highlights": [
        "Підтримка OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Keyless-режим: підключення локальної Ollama (http://localhost:11434) без фіктивних ключів",
        "Власний Base URL для vLLM, LM Studio та корпоративних OpenAI-сумісних шлюзів",
        "Прив'язка виділених HTTP/SOCKS5 проксі до облікових записів провайдерів"
      ]
    },
    {
      "id": "credentials",
      "title": "Керування ключами провайдерів (Vault)",
      "group": "management",
      "description": "Сховище API-ключів із банківським шифруванням, автоматичною перевіркою працездатності та групуванням за папками.",
      "subsections": [
        {
          "title": "Ручний запуск перевірки ключа",
          "code": {
            "title": "Ендпоінт перевірки стану",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Зашифроване сховище",
      "highlights": [
        "Симетричне шифрування AES-128-CBC Fernet: ключі шифруються перед записом у SQLite",
        "Маскування ключів: секрети ніколи не потрапляють в інтерфейс чи логи (наприклад, sk-ant...7a9f)",
        "Автоматичні Health-чеки: регулярна перевірка валідності ключів та квот провайдера",
        "Групи облікових записів: розділення ключів по папках (Production, Staging, Backup, Team)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Клієнтські API-ключі та права доступу",
      "group": "management",
      "description": "Випуск, моніторинг та відкликання клієнтських токенів доступу (sk-router-...) з індивідуальними лімітами RPM/TPM та білими списками моделей.",
      "subsections": [
        {
          "title": "Параметри клієнтського ключа",
          "table": {
            "headers": [
              "Поле",
              "Тип",
              "Типово",
              "Опис"
            ],
            "rows": [
              [
                "name",
                "string",
                "Обов’язково",
                "Зрозуміла людині мітка клієнта чи застосунку"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (без ліміту)",
                "Максимальна кількість HTTP-запитів за 60 секунд"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (без ліміту)",
                "Максимальна загальна кількість токенів за 60 секунд"
              ],
              [
                "allowed_models",
                "string[]",
                "null (усі моделі)",
                "Масив ідентифікаторів моделей, дозволених для генерації"
              ],
              [
                "expires_at",
                "Рядок ISO",
                "null (безстроково)",
                "Позначка часу UTC, після якої запити повертають HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Керування доступом",
      "highlights": [
        "Незворотне хешування SHA-256: секретні ключі не зберігаються у відкритому вигляді в БД",
        "Квоти та ліміти: окремий контроль запитів на хвилину (RPM) і токенів на хвилину (TPM)",
        "Білі списки моделей: обмеження доступу лише до дозволених моделей та профілів",
        "Термін дії (TTL): автоматичне відключення ключів після закінчення вказаної дати"
      ]
    },
    {
      "id": "proxies",
      "title": "Проксі-сервери та гео-маршрутизація",
      "group": "management",
      "description": "Маршрутизація запитів до провайдерів через HTTP та SOCKS5 проксі з вимірюванням затримки та обходом блокувань.",
      "subsections": [
        {
          "title": "Формати URI проксі-серверів",
          "code": {
            "title": "Підтримувані формати URI проксі",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Вихідний трафік і географія",
      "highlights": [
        "Підтримка протоколів: HTTP, HTTPS та SOCKS5 (socks5://user:pass@host:port)",
        "Гео-мітки країн: прив'язка ISO-кодів (US, DE, SG, JP) для обходу обмежень провайдерів",
        "Замір пінгу та затримки: автоматичний тест RTT при додаванні та плановій перевірці",
        "Ізоляція на рівні ключа: прив'язка виділеного проксі до конкретного ключа чи провайдера"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Резервне копіювання та відновлення",
      "group": "system",
      "description": "Експорт та імпорт провайдерів, їхніх облікових даних і, за потреби, проксі в зашифрованому JSON.",
      "subsections": [
        {
          "title": "Експорт резервної копії через API",
          "code": {
            "title": "Ендпоінт зашифрованої копії",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Аварійне відновлення",
      "highlights": [
        "Шифрування Fernet із ключем PBKDF2-HMAC-SHA256 та випадковою 16-байтовою сіллю.",
        "Резервна копія не містить профілів маршрутизації та ключів API роутера.",
        "Перегляньте зміни перед імпортом на цільовий сервер.",
        "Відсутність прив'язки: миттєвий перенос між серверами, VPS та Docker-контейнерами"
      ]
    },
    {
      "id": "analytics",
      "title": "Аналітика, логи та Waterfall-трасування",
      "group": "system",
      "description": "Наскрізна телеметрія трафіку з обліком токенів, розрахунком витрат, графіками затримок та інтерактивним Waterfall-трасуванням.",
      "subsections": [
        {
          "title": "Схема запису лога",
          "table": {
            "headers": [
              "Поле",
              "Тип",
              "Опис"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Унікальний ідентифікатор операції запиту генерації"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Час отримання запиту клієнта в UTC"
              ],
              [
                "client_key_id",
                "string",
                "ID ключа API клієнта, що надав доступ, або 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Початковий параметр model із запиту клієнта"
              ],
              [
                "model_resolved",
                "string",
                "Канонічний ідентифікатор моделі та провайдер, що виконав запит"
              ],
              [
                "status_code",
                "integer",
                "Підсумковий HTTP-статус відповіді клієнту, наприклад 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Повний час відповіді в мілісекундах"
              ],
              [
                "prompt_tokens",
                "integer",
                "Кількість токенів вхідних повідомлень"
              ],
              [
                "completion_tokens",
                "integer",
                "Кількість токенів відповіді, включно з міркуваннями"
              ],
              [
                "cost_usd",
                "float",
                "Обчислена вартість за тарифами провайдера на токени"
              ]
            ]
          }
        }
      ],
      "badge": "Спостережуваність",
      "highlights": [
        "Тривимірний облік токенів: окремий підрахунок prompt-, completion- та reasoning-токенів",
        "Waterfall-трасування: покрокова візуалізація кожної спроби, таймауту та перемикання на fallback",
        "Фінансовий облік: розрахунок оціночної вартості в USD на основі тарифів провайдерів",
        "Експорт аудиту: фільтрація та вивантаження логів за статусами відповідей, клієнтами, моделями та датами"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker та ізоляція збоїв",
      "group": "system",
      "description": "Автомат станів, що ізолює нестабільних або перевантажених провайдерів, захищаючи клієнтські застосунки від каскадних таймаутів.",
      "subsections": [
        {
          "title": "Життєвий цикл станів автомата",
          "table": {
            "headers": [
              "Перехід",
              "Умова",
              "Виконувана дія"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 збоїв поспіль (5xx / тайм-аут)",
                "Відкрити автомат захисту; позначити ключ недоступним; запустити таймер на 30 с"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Минув період очікування (30 с)",
                "Дозволити один пробний запит для перевірки провайдера"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Перевірка успішна з HTTP 200",
                "Обнулити лічильник збоїв; повернути ключ до активного пулу"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Перевірка завершилася збоєм або тайм-аутом",
                "Перезапустити очікування 30 с; залишити ключ ізольованим"
              ]
            ]
          }
        }
      ],
      "badge": "Механізм відмовостійкості",
      "highlights": [
        "3 робочих стани: CLOSED (норма, трафік іде), OPEN (ізольований, перенаправлення), HALF-OPEN (перевірка)",
        "Поріг спрацьовування: автоматичне розмикання ланцюга після 5 поспіль помилок 5xx або таймаутів",
        "Період охолодження: 30 секунд утримання перед відправкою пробного запиту для перевірки доступності",
        "Непомітно для клієнтів: наступний кандидат у профілі Fallback миттєво обробляє запит без помилок"
      ]
    },
    {
      "id": "api-reference",
      "title": "Повний довідник REST API",
      "group": "system",
      "description": "Повний каталог усіх публічних ендпоінтів інференсу та адміністративних інтерфейсів керування шлюзом MyAIrouter.",
      "subsections": [
        {
          "title": "Таблиця публічних та адміністративних ендпоінтів",
          "table": {
            "headers": [
              "Метод",
              "Шлях",
              "Схема авторизації",
              "Призначення"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Текстові та візуальні відповіді чату, сумісні з OpenAI, із підтримкою потоку"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Передайте model та input у JSON. Відповідь містить аудіо."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Передайте model та file у multipart-формі. Типова відповідь — JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Рушій рішень Jev System One: оцінка стану за дискретними критеріями (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Псевдонім ендпоінта оцінки рішень /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Список усіх активних моделей, псевдонімів, резервних маршрутів і ансамблів"
              ],
              [
                "GET",
                "/api/tags",
                "Необов’язково / немає",
                "Протокол Ollama: список локальних і маршрутизованих моделей"
              ],
              [
                "POST",
                "/api/show",
                "Необов’язково / немає",
                "Протокол Ollama: перегляд архітектури, параметрів і ліцензії моделі"
              ],
              [
                "GET",
                "/api/version",
                "Немає",
                "Протокол Ollama: повертає тег версії сумісності"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Сесія адміністратора / токен",
                "Список зашифрованих ключів провайдерів із метриками стану"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Сесія адміністратора / токен",
                "Створення маршруту Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Сесія адміністратора / токен",
                "Створення профілю Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Сесія адміністратора / токен",
                "Отримання обсягів токенів, розподілів затримок і вартості в реальному часі"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Сесія адміністратора / токен",
                "Створення зашифрованого JSON-архіву резервної копії з паролем"
              ]
            ]
          }
        },
        {
          "title": "Синтез мовлення",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Розпізнавання мовлення",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Довідник REST",
      "highlights": [
        "Сумісність з OpenAI: /v1/chat/completions, /v1/models (пряма заміна у будь-яких SDK)",
        "Рішення Jev System One: /v1/systemone, /v1/decisions (швидка дискретна класифікація)",
        "Протокол Ollama: /api/tags, /api/show, /api/version",
        "Керування конфігурацією: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Система та моніторинг: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Коди помилок HTTP та діагностика",
      "group": "system",
      "description": "Детальний розбір кодів стану HTTP, що повертаються шлюзом, специфікація формату помилок JSON та інструкції з їх усунення.",
      "subsections": [
        {
          "title": "Каталог кодів стану HTTP",
          "table": {
            "headers": [
              "Статус",
              "Назва помилки",
              "Імовірна причина",
              "Рішення"
            ],
            "rows": [
              [
                "400",
                "Некоректний запит",
                "Некоректне тіло JSON або неприпустимий тип параметра",
                "Перевірте синтаксис JSON і типи даних за специфікацією API"
              ],
              [
                "401",
                "Не авторизовано",
                "Відсутній або недійсний ключ API Bearer sk-router-...",
                "Створіть чинний клієнтський ключ API в панелі адміністратора й передайте в заголовку Authorization"
              ],
              [
                "403",
                "Доступ заборонено",
                "Ключ клієнта існує, але запитану модель не дозволено",
                "Додайте запитану модель до allowed_models у налаштуваннях ключа клієнта"
              ],
              [
                "404",
                "Не знайдено",
                "Ідентифікатор запитаної моделі відсутній у базі маршрутизатора",
                "Перевірте /v1/models або створіть зіставлення моделі чи резервний маршрут"
              ],
              [
                "422",
                "Неможливо обробити дані",
                "Поля запиту не пройшли перевірку Pydantic",
                "Перегляньте подробиці помилки, щоб знайти некоректне поле й невідповідність типів"
              ],
              [
                "429",
                "Перевищено ліміт запитів",
                "Клієнт перевищив квоту RPM чи TPM або провайдер повернув 429",
                "Зменште паралельність запитів або підвищте ліміти RPM/TPM у налаштуваннях ключа"
              ],
              [
                "502",
                "Помилка шлюзу",
                "Усі кандидати провайдерів завершилися невдало або повернули помилки",
                "Перевірте ключі API провайдерів, мережу та налаштування проксі маршрутизатора"
              ],
              [
                "504",
                "Час очікування шлюзу минув",
                "Провайдер не відповів до завершення часу очікування",
                "Збільште час очікування моделі або налаштуйте резервний маршрут до швидшого провайдера (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Усунення несправностей",
      "highlights": [
        "Стандартна схема помилок OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Чіткий поділ: розмежування помилок клієнта (4xx) та збоїв вищих провайдерів (502/504)",
        "Інформативні описи: повідомлення вказують конкретну причину (невірний ключ, вичерпаний ліміт або модель не знайдено)",
        "Обробка Rate Limit: відповіді 429 містять інформацію про перевищення лімітів RPM або TPM"
      ]
    },
    {
      "id": "env-config",
      "title": "Змінні оточення та деплой",
      "group": "system",
      "description": "Повний перелік параметрів конфігурації для промислового розгортання MyAIrouter з Docker, PostgreSQL та systemd.",
      "subsections": [
        {
          "title": "Основні змінні оточення",
          "table": {
            "headers": [
              "Змінна",
              "Типово",
              "Обов’язково",
              "Опис"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(створюється при першому запуску)",
                "Рекомендовано",
                "32-байтовий ключ Base64 для симетричного шифрування Fernet усіх секретів API"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Ні",
                "Асинхронний рядок підключення SQLAlchemy, наприклад postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Ні",
                "IP мережевого інтерфейсу для прив’язки HTTP-сервера"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Ні",
                "TCP-порт запитів генерації та адміністративного трафіку"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Ні",
                "Детальність журналів: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Ні",
                "Час очікування провайдера в секундах перед резервним переходом"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Ні",
                "Дозволені джерела для заголовків CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Ні",
                "URL хоста для пошуку локальних моделей Ollama й маршрутизації до них"
              ]
            ]
          }
        },
        {
          "title": "Приклад Docker Compose для продакшену",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Розгортання",
      "highlights": [
        "ROUTER_MASTER_KEY: критично важливий 32-байтний base64 ключ для шифрування всіх секретів у БД",
        "DATABASE_URL: перемикання зі стандартної SQLite на високонавантажену PostgreSQL",
        "CORS_ORIGINS: розділений комами список дозволених доменів для безпечного доступу веб-інтерфейсу",
        "OLLAMA_BASE_URL: базова адреса демона Ollama для автоматичного виявлення моделей (за замовч. http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Розширені API та адмін-ендпоінти",
      "group": "models",
      "description": "Нові ендпоінти генерації, обліку та адміністрування з плану інтеграції Sub2API. Непідтримувані операції відхиляються явно до звернення до провайдера.",
      "badge": "Розширені API та адмін-ендпоінти",
      "highlights": [
        "Нові ендпоінти генерації, обліку та адміністрування з плану інтеграції Sub2API. Непідтримувані операції відхиляються явно до звернення до провайдера.",
        "Розширені API та адмін-ендпоінти (1)",
        "Розширені API та адмін-ендпоінти (2)",
        "Розширені API та адмін-ендпоінти (3)"
      ],
      "subsections": [
        {
          "title": "Розширені API та адмін-ендпоінти",
          "table": {
            "headers": [
              "Ендпоінт",
              "Доступ",
              "Підтримувані поля",
              "Помилки / примітки"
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
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Детальний локалізований опис умов відповіді та обмежень"
              ]
            ]
          }
        },
        {
          "title": "Розширені API та адмін-ендпоінти",
          "table": {
            "headers": [
              "Ендпоінт",
              "Підтримувані поля",
              "Помилки / примітки"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Детальний локалізований опис умов відповіді та обмежень",
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "POST /api/admin/routes/preview",
                "Детальний локалізований опис умов відповіді та обмежень",
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Детальний локалізований опис умов відповіді та обмежень",
                "Детальний локалізований опис умов відповіді та обмежень"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Детальний локалізований опис умов відповіді та обмежень"
              ]
            ]
          }
        },
        {
          "title": "Розширені API та адмін-ендпоінти",
          "bullets": [
            "Нові ендпоінти генерації, обліку та адміністрування з плану інтеграції Sub2API. Непідтримувані операції відхиляються явно до звернення до провайдера.",
            "Розширені API та адмін-ендпоінти — Детальний локалізований опис умов відповіді та обмежень (1).",
            "Розширені API та адмін-ендпоінти — Детальний локалізований опис умов відповіді та обмежень (2).",
            "Розширені API та адмін-ендпоінти — Детальний локалізований опис умов відповіді та обмежень (3).",
            "Розширені API та адмін-ендпоінти — Детальний локалізований опис умов відповіді та обмежень (4)."
          ]
        }
      ]
    }
  ]
};
