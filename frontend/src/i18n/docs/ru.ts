import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const ru: DocContent = {
  "ui": {
    "searchPlaceholder": "Поиск по документации (например, Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Разделы документации не найдены.",
    "prevSection": "Предыдущий раздел",
    "nextSection": "Следующий раздел",
    "copied": "Скопировано!",
    "copy": "Скопировать код",
    "endpoints": "Эндпоинты",
    "tocTitle": "Содержание"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Обзор системы",
      "group": "intro",
      "description": "Универсальный self-hosted ИИ-шлюз с 4 движками маршрутизации (Direct, Priority Fallback, Fusion, Jev System One), пулом ключей и поддержкой протоколов OpenAI и Ollama.",
      "subsections": [
        {
          "title": "Сравнение движков маршрутизации",
          "table": {
            "headers": [
              "Режим",
              "Префикс идентификатора",
              "Цель",
              "Стратегия",
              "Задержка"
            ],
            "rows": [
              [
                "Прямая маршрутизация",
                "без префикса или provider/",
                "Модель одного провайдера",
                "Циклический перебор рабочих ключей",
                "Минимальная (один переход)"
              ],
              [
                "Приоритетное резервирование",
                "route/*",
                "Упорядоченная цепочка моделей и профилей",
                "Последовательно пробует следующего кандидата при 429 / 5xx",
                "Быстро при первом успехе, устойчиво при сбоях"
              ],
              [
                "Model Fusion",
                "fusion/*",
                "Ансамбль моделей и судья",
                "Параллельное выполнение с согласованным синтезом",
                "Повышенная (модели и рассуждения судьи)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Дискретные примитивы решений",
                "Быстрая оценка критериев и вариантов с калиброванными вероятностями",
                "Сверхнизкая / мгновенно"
              ]
            ]
          }
        }
      ],
      "badge": "Базовая архитектура",
      "highlights": [
        "4 движка маршрутизации: Прямой, Приоритетный Fallback (вложенный), Ансамбль Model Fusion и Решения Jev System One",
        "Совместимость с протоколами OpenAI (/v1/chat/completions) и Ollama (/api/tags, /api/show)",
        "Надежное шифрование ключей: AES-128-CBC Fernet под управлением ROUTER_MASTER_KEY",
        "Автоматический Circuit Breaker с самовосстановлением и привязкой гео-прокси"
      ]
    },
    {
      "id": "quickstart",
      "title": "Быстрый старт",
      "group": "intro",
      "description": "Подключение любой библиотеки OpenAI SDK, cURL или Ollama-клиента к шлюзу MyAIrouter за считанные секунды.",
      "subsections": [
        {
          "title": "1. Быстрый вызов через cURL",
          "code": {
            "title": "Ответ чата через cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python SDK (OpenAI)",
          "code": {
            "title": "Клиент Python (поток)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Клиент OpenAI на TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Настройка за 2 минуты"
    },
    {
      "id": "models",
      "title": "Адресация и выбор моделей",
      "group": "models",
      "description": "Гибкая многоуровневая адресация моделей: канонические slug-имена, прямые провайдерные пути, цепочки fallback и ансамбли fusion.",
      "subsections": [
        {
          "title": "Иерархия адресации моделей",
          "table": {
            "headers": [
              "Тип адресации",
              "Пример запроса",
              "Поведение маршрутизации"
            ],
            "rows": [
              [
                "Канонический идентификатор",
                "gemini-2.5-flash",
                "Выбирает провайдера высшего приоритета с рабочими ключами"
              ],
              [
                "С указанием провайдера",
                "openrouter/meta-llama/llama-3.3-70b",
                "Направляет запрос строго указанному провайдеру"
              ],
              [
                "Профиль маршрута",
                "route/coding-fallback",
                "При ошибках 429/5xx выполняет многоуровневую цепочку резервных переходов"
              ],
              [
                "Профиль ансамбля",
                "fusion/code-jury",
                "Параллельные ответы нескольких моделей объединяются моделью-судьёй"
              ]
            ]
          }
        },
        {
          "title": "Типы моделей: OpenAI-совместимые vs ⚡ Jev (System One)",
          "description": "MyAIrouter позволяет настраивать режим работы для каждой модели в каталоге: стандартный OpenAI-совместимый по умолчанию или высокоскоростной движок решений Jev System One.",
          "bullets": [
            "Тип модели по умолчанию ('openai'): Стандартная генерация текста, CoT-рассуждения и стриминг (OpenAI, Gemini, Anthropic, Ollama и др.).",
            "Режим Jev ('jev'): Быстрые решения System One по дискретным рубрикам (choice, score, noul) с калиброванными вероятностями.",
            "Нативный запуск vs Эмуляция: Нативные провайдеры (drex.nace, experientiallabs) получают прямой запрос без задержек; универсальные LLM (GPT, Claude, Gemini, Groq) эмулируются через структурированный JSON.",
            "Управление каталогом: Быстрые фильтры ('Все типы', 'OpenAI', '⚡ Jev'), одиночное редактирование и массовое обновление ('Set Model Type') в интерфейсе.",
            "Поддержка API: Поле model_type ('openai' | 'jev') возвращается в GET /v1/models и GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Адресация"
    },
    {
      "id": "ollama",
      "title": "Совместимость с Ollama API",
      "group": "models",
      "description": "Просматривайте список и сведения о моделях через совместимые с Ollama эндпоинты. Для генерации используйте OpenAI-совместимый API.",
      "subsections": [
        {
          "title": "Использование через Ollama CLI",
          "code": {
            "title": "Bash / терминал",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Поддерживаемые эндпоинты Ollama",
          "table": {
            "headers": [
              "Эндпоинт",
              "Метод",
              "Описание"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Возвращает все активные модели и профили маршрутов в формате тегов Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Возвращает подробные параметры модели, сведения о шаблоне и длину контекста"
              ],
              [
                "/api/version",
                "GET",
                "Возвращает сведения о версии совместимости шлюза"
              ]
            ]
          }
        }
      ],
      "badge": "Прямая совместимость с Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Рейтинги и бенчмарки",
      "group": "models",
      "description": "Автоматическая интеграция бенчмарков Artificial Analysis: индекс качества (0-100), скорость генерации (ток/с), стоимость и контекст.",
      "subsections": [
        {
          "title": "Ключевые показатели моделей",
          "table": {
            "headers": [
              "Показатель",
              "Диапазон",
              "Значение"
            ],
            "rows": [
              [
                "Индекс качества",
                "0 — 100",
                "Сводный индекс интеллекта по программированию, математике, рассуждениям и следованию инструкциям"
              ],
              [
                "Скорость вывода",
                "10 — 300+ tok/s",
                "Медианная скорость потоковой генерации на реальных задачах"
              ],
              [
                "Окно контекста",
                "4K — 2M+ токенов",
                "Максимальный входной контекст, поддерживаемый архитектурой модели"
              ],
              [
                "Цена за 1 млн токенов",
                "$0.05 — $60.00",
                "Оценка совокупной стоимости миллиона входных и выходных токенов"
              ]
            ]
          }
        }
      ],
      "badge": "Тесты производительности"
    },
    {
      "id": "model-limits",
      "title": "Лимиты API и квоты",
      "group": "models",
      "description": "Двухуровневое ограничение скорости: защита upstream-аккаунтов (RPM/TPM по ключам) и управление квотами клиентов шлюза.",
      "subsections": [
        {
          "title": "Двухуровневый контроль лимитов",
          "table": {
            "headers": [
              "Уровень",
              "Объект",
              "Настраиваемые параметры",
              "Действие при достижении лимита"
            ],
            "rows": [
              [
                "Уровень провайдера",
                "Ключ провайдера",
                "Лимит RPM, лимит TPM, максимальный параллелизм",
                "Пропускает занятый ключ и выбирает следующий доступный исправный ключ"
              ],
              [
                "Уровень клиента маршрутизатора",
                "Ключ API маршрутизатора",
                "RPM, TPM, общая квота запросов, срок действия",
                "Возвращает приложению клиента HTTP 429 — слишком много запросов"
              ]
            ]
          }
        }
      ],
      "badge": "Квоты и RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Уровни рассуждений (CoT)",
      "group": "routing",
      "description": "Универсальный параметр reasoning_effort с двусторонней трансляцией форматов между OpenAI, Anthropic, Google Gemini и Groq.",
      "subsections": [
        {
          "title": "Пример запроса с reasoning_effort",
          "code": {
            "title": "Запрос рассуждения через cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Матрица трансляции параметров",
          "table": {
            "headers": [
              "Стандартный параметр",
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
      "badge": "Уровень рассуждений"
    },
    {
      "id": "direct-routing",
      "title": "Прямая маршрутизация (Direct)",
      "group": "routing",
      "description": "Высокоскоростная прямая отправка запроса в конкретную модель с балансировкой Round-robin и мгновенным переключением ключей.",
      "subsections": [
        {
          "title": "Примеры прямого обращения",
          "code": {
            "title": "Запросы прямой маршрутизации",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Низкая задержка"
    },
    {
      "id": "priority-fallback",
      "title": "Приоритеты и Fallback",
      "group": "routing",
      "description": "Многоуровневые очереди переключения при 429 лимитах или 5xx ошибках, поддержка вложенных профилей и групп ключей.",
      "subsections": [
        {
          "title": "Принцип работы цепочки",
          "table": {
            "headers": [
              "Возможность",
              "Настройка",
              "Преимущество"
            ],
            "rows": [
              [
                "Порядок кандидатов",
                "Упорядоченный список (кандидат 1 -> 2 -> 3)",
                "Сначала пробует основные недорогие модели, затем дорогие резервные"
              ],
              [
                "Вложенные профили",
                "candidate_type: 'profile'",
                "Позволяет повторно использовать базовые очереди, например route/standard внутри route/premium"
              ],
              [
                "Группы ключей",
                "credential_group: 'folder_name' or 'all'",
                "Ограничивает кандидата ключами команды либо использует весь пул провайдера"
              ],
              [
                "Переопределения",
                "temperature, context_length, reasoning",
                "Настраивает поведение каждого резервного шага независимо от запроса"
              ]
            ]
          }
        }
      ],
      "badge": "Вложенные цепочки"
    },
    {
      "id": "fusion",
      "title": "Model Fusion (Ансамбли ИИ)",
      "group": "routing",
      "description": "Параллельное выполнение нескольких моделей и синтез эталонного ответа моделью-судьей с потоковой передачей хода рассуждений.",
      "subsections": [
        {
          "title": "Потоковый вывод хода обсуждения",
          "code": {
            "title": "Поток ансамбля через SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Стратегии работы судьи",
          "table": {
            "headers": [
              "Стратегия",
              "ID",
              "Принцип работы"
            ],
            "rows": [
              [
                "Лучший из N",
                "best_of_n",
                "Сравнивает все черновики и выбирает полный ответ с наивысшей оценкой"
              ],
              [
                "Согласованный ответ",
                "consensus",
                "Объединяет лучшие идеи и устраняет противоречия в едином ответе"
              ],
              [
                "Критика и переработка",
                "critique_and_rewrite",
                "Находит слабые места каждого черновика и пишет улучшенный полный ответ"
              ]
            ]
          }
        }
      ],
      "badge": "Ансамбли ИИ"
    },
    {
      "id": "jev-systemone",
      "title": "Движок быстрых решений Jev (System One)",
      "group": "routing",
      "description": "Сверхбыстрый движок решений System One для автономных агентов, классификации, гардрайлов и оценки по дискретным рубрикам с калиброванным распределением вероятностей.",
      "subsections": [
        {
          "title": "Примитивы решений и рубрики",
          "table": {
            "headers": [
              "Примитив",
              "Тип",
              "Структура вывода",
              "Описание и назначение"
            ],
            "rows": [
              [
                "choice",
                "Категориальный",
                "probabilities: {option: float}, choice: string",
                "Вычисляет калиброванные вероятности вариантов, например для маршрутизации намерений, приоритетов и тональности."
              ],
              [
                "score",
                "Числовой",
                "score: float, confidence: float",
                "Вычисляет числовую оценку в заданном диапазоне, например риск 0.0-1.0 или качество 1-5."
              ],
              [
                "noul",
                "Булев",
                "value: bool, confidence: float",
                "Проверяет булево утверждение или условие безопасности с оценкой уверенности."
              ]
            ]
          }
        },
        {
          "title": "Спецификация REST API (POST /v1/systemone)",
          "code": {
            "title": "Запрос решения System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Нативное исполнение vs Умная эмуляция",
          "bullets": [
            "Нативный роутинг без задержек: Специализированные провайдеры (drex.nace, experientiallabs, typesafe.ai) получают прямой запрос к System One с минимальным временем отклика.",
            "Универсальная структурированная JSON-эмуляция: Если у обычной модели (например, gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku или локальной ollama) установлен model_type='jev', шлюз автоматически генерирует строгий JSON-промпт, валидирует вероятности и нормализует ответ в формат Jev.",
            "Прозрачная совместимость с Chat API: Эндпоинт POST /v1/chat/completions прозрачно обрабатывает запросы решений, позволяя работать через стандартные OpenAI SDK.",
            "Поддержка алиасов: Эндпоинты POST /v1/systemone и POST /v1/decisions взаимозаменяемы и обладают идентичной функциональностью."
          ]
        },
        {
          "title": "Студия в Playground и готовые пресеты",
          "bullets": [
            "Выделенный режим студии: Вкладка '⚡ Jev (System One)' в веб-консоли (/playground) для интерактивного тестирования моделей быстрых решений.",
            "Редактор контекста State: Удобный ввод контекста (профиль пользователя, лог аудита, диффы кода, транзакции или текст политик).",
            "Визуальный конструктор вопросов: Добавление вопросов, выбор примитивов (choice, score, noul) и настройка опций с мгновенной валидацией или переключением в JSON.",
            "4 встроенных пресета: Готовые сценарии для эскалации поддержки, модерации контента, ревью кода в PR и оценки финансовых рисков.",
            "Аналитика и экспорт: Наглядные гистограммы распределения вероятностей, датчики уверенности и экспорт готового кода для cURL, Python и Node.js."
          ]
        }
      ],
      "badge": "⚡ Решения System One",
      "highlights": [
        "Движок решений System One: Мгновенная классификация и оценка по рубрикам с калиброванными вероятностями",
        "3 примитива решений: Choice (категориальный выбор), Score (числовой балл) и Noul (булево утверждение)",
        "Выделенные эндпоинты: POST /v1/systemone, POST /v1/decisions и прозрачная поддержка POST /v1/chat/completions",
        "Нативный роутинг без задержек для Jev-провайдеров + структурированная JSON-эмуляция для любых LLM",
        "Интерактивная студия в Playground: контекст State, Visual Builder, 4 пресета, графики вероятностей и экспорт кода"
      ]
    },
    {
      "id": "providers",
      "title": "Поддерживаемые провайдеры и Keyless-режим",
      "group": "management",
      "description": "Нативная интеграция с 12+ облачными провайдерами и локальными средами исполнения, включая Keyless-режим для собственного инстанса Ollama.",
      "subsections": [
        {
          "title": "Матрица возможностей провайдеров",
          "table": {
            "headers": [
              "Провайдер",
              "ID",
              "Базовый URL по умолчанию",
              "Без ключа",
              "Потоковая передача"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Ollama (локально)",
                "ollama",
                "http://localhost:11434",
                "Да",
                "Да (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Нет",
                "Да (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Нет",
                "Да (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Настройка Keyless-режима для Ollama",
          "code": {
            "title": "Добавление Ollama через API или интерфейс",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Несколько провайдеров",
      "highlights": [
        "Поддержка OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Keyless-режим: подключение локальной Ollama (http://localhost:11434) без фиктивных API-ключей",
        "Пользовательский Base URL для vLLM, LM Studio и корпоративных OpenAI-совместимых шлюзов",
        "Привязка выделенных HTTP/SOCKS5 прокси к учетным записям провайдеров"
      ]
    },
    {
      "id": "credentials",
      "title": "Управление ключами провайдеров (Vault)",
      "group": "management",
      "description": "Хранилище API-ключей с шифрованием банковского уровня, автоматической проверкой работоспособности и группировкой по папкам.",
      "subsections": [
        {
          "title": "Ручной запуск проверки ключа",
          "code": {
            "title": "Эндпоинт проверки состояния",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Зашифрованное хранилище",
      "highlights": [
        "Симметричное шифрование AES-128-CBC Fernet: ключи шифруются перед записью в SQLite",
        "Маскирование ключей: исходные секреты никогда не передаются в интерфейс (например, sk-ant...7a9f)",
        "Автоматические Health-чеки: регулярная проверка валидности ключей и квот провайдера",
        "Группы учетных записей: разделение ключей по папкам (Production, Staging, Backup, Team)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Клиентские API-ключи и права доступа",
      "group": "management",
      "description": "Выпуск, мониторинг и отзыв клиентских токенов доступа (sk-router-...) с индивидуальными лимитами RPM/TPM и белыми списками моделей.",
      "subsections": [
        {
          "title": "Параметры клиентского ключа",
          "table": {
            "headers": [
              "Поле",
              "Тип",
              "По умолчанию",
              "Описание"
            ],
            "rows": [
              [
                "name",
                "string",
                "Обязательно",
                "Понятная человеку метка клиента или приложения"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (без лимита)",
                "Максимальное число HTTP-запросов за 60 секунд"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (без лимита)",
                "Максимальное общее число токенов за 60 секунд"
              ],
              [
                "allowed_models",
                "string[]",
                "null (все модели)",
                "Массив идентификаторов моделей, разрешённых для генерации"
              ],
              [
                "expires_at",
                "Строка ISO",
                "null (бессрочно)",
                "Метка времени UTC, после которой запросы возвращают HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Управление доступом",
      "highlights": [
        "Необратимое хеширование SHA-256: секретные ключи не хранятся в открытом виде в БД",
        "Квоты и лимиты: раздельный контроль запросов в минуту (RPM) и токенов в минуту (TPM)",
        "Белые списки моделей: ограничение доступа только к разрешенным моделям и профилям",
        "Срок действия (TTL): автоматическое отключение ключей по истечении заданной даты"
      ]
    },
    {
      "id": "proxies",
      "title": "Прокси-серверы и гео-маршрутизация",
      "group": "management",
      "description": "Маршрутизация запросов к провайдерам через HTTP и SOCKS5 прокси с измерением задержки и обходом региональных блокировок.",
      "subsections": [
        {
          "title": "Форматы URI прокси-серверов",
          "code": {
            "title": "Поддерживаемые форматы URI прокси",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Исходящий трафик и география",
      "highlights": [
        "Поддержка протоколов: HTTP, HTTPS и SOCKS5 (socks5://user:pass@host:port)",
        "Гео-метки стран: привязка ISO-кодов (US, DE, SG, JP) для обхода ограничений провайдеров",
        "Замер пинга и задержки: автоматический тест RTT при добавлении и плановой проверке",
        "Изоляция на уровне ключа: привязка выделенного прокси к конкретному ключу или провайдеру"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Резервное копирование и восстановление",
      "group": "system",
      "description": "Экспорт и импорт провайдеров, их учётных данных и опционально прокси в зашифрованном JSON.",
      "subsections": [
        {
          "title": "Экспорт резервной копии через API",
          "code": {
            "title": "Эндпоинт зашифрованного бэкапа",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Аварийное восстановление",
      "highlights": [
        "Шифрование Fernet с ключом PBKDF2-HMAC-SHA256 и случайной 16-байтной солью.",
        "Профили маршрутизации и ключи API роутера не входят в резервную копию.",
        "Просмотрите изменения перед импортом на целевой сервер.",
        "Отсутствие привязки к инфраструктуре: мгновенный перенос между серверами, VPS и Docker-контейнерами"
      ]
    },
    {
      "id": "analytics",
      "title": "Аналитика, логи и Waterfall-трассировка",
      "group": "system",
      "description": "Сквозная телеметрия трафика с учетом токенов, расчетом затрат, графиками задержек и интерактивной Waterfall-трассировкой.",
      "subsections": [
        {
          "title": "Схема записи лога",
          "table": {
            "headers": [
              "Поле",
              "Тип",
              "Описание"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Уникальный идентификатор операции запроса генерации"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Время получения запроса клиента в UTC"
              ],
              [
                "client_key_id",
                "string",
                "ID ключа API клиента, давшего доступ, либо 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Исходный параметр model из запроса клиента"
              ],
              [
                "model_resolved",
                "string",
                "Канонический идентификатор модели и провайдер, выполнивший запрос"
              ],
              [
                "status_code",
                "integer",
                "Итоговый HTTP-статус ответа клиенту, например 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Полное время ответа в миллисекундах"
              ],
              [
                "prompt_tokens",
                "integer",
                "Число токенов входных сообщений"
              ],
              [
                "completion_tokens",
                "integer",
                "Число токенов ответа, включая рассуждения"
              ],
              [
                "cost_usd",
                "float",
                "Рассчитанная стоимость по тарифам провайдера за токены"
              ]
            ]
          }
        }
      ],
      "badge": "Наблюдаемость",
      "highlights": [
        "Трехмерный учет токенов: раздельный подсчет prompt-, completion- и reasoning-токенов",
        "Waterfall-трассировка: пошаговая визуализация каждой попытки, таймаута и переключения на fallback",
        "Финансовый учет: расчет оценочной стоимости в USD на основе тарифов провайдеров",
        "Экспорт аудита: фильтрация и выгрузка логов по статусам ответов, клиентам, моделям и датам"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker и изоляция сбоев",
      "group": "system",
      "description": "Автомат состояний, изолирующий сбоящих или перегруженных провайдеров, защищая клиентские приложения от каскадных таймаутов.",
      "subsections": [
        {
          "title": "Жизненный цикл состояний автомата",
          "table": {
            "headers": [
              "Переход",
              "Условие",
              "Выполняемое действие"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 сбоев подряд (5xx / тайм-аут)",
                "Открыть автомат защиты; пометить ключ недоступным; запустить таймер на 30 с"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Истёк период ожидания (30 с)",
                "Разрешить один пробный запрос для проверки провайдера"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Проверка успешна с HTTP 200",
                "Обнулить счётчик сбоев; вернуть ключ в активный пул"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Проверка завершилась сбоем или тайм-аутом",
                "Заново запустить ожидание 30 с; оставить ключ изолированным"
              ]
            ]
          }
        }
      ],
      "badge": "Механизм отказоустойчивости",
      "highlights": [
        "3 рабочих состояния: CLOSED (норма, трафик идет), OPEN (изолирован, перенаправление), HALF-OPEN (проверка)",
        "Порог срабатывания: автоматическое размыкание цепи после 5 подряд ошибок 5xx или таймаутов",
        "Период охлаждения: 30 секунд удержания перед отправкой пробного запроса для проверки доступности",
        "Незаметно для клиентов: следующий кандидат в профиле Fallback мгновенно обрабатывает запрос без ошибок"
      ]
    },
    {
      "id": "api-reference",
      "title": "Полный справочник REST API",
      "group": "system",
      "description": "Полный каталог всех публичных эндпоинтов инференса и административных интерфейсов управления шлюзом MyAIrouter.",
      "subsections": [
        {
          "title": "Таблица публичных и административных эндпоинтов",
          "table": {
            "headers": [
              "Метод",
              "Путь",
              "Схема авторизации",
              "Назначение"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Текстовые и визуальные ответы чата, совместимые с OpenAI, с поддержкой потока"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Передайте model и input в JSON. Ответ содержит аудио."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Передайте model и file в multipart-форме. По умолчанию ответ в JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Движок решений Jev System One: оценка состояния по дискретным критериям (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Псевдоним эндпоинта оценки решений /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Список всех активных моделей, псевдонимов, резервных маршрутов и ансамблей"
              ],
              [
                "GET",
                "/api/tags",
                "Необязательно / нет",
                "Протокол Ollama: список локальных и маршрутизируемых моделей"
              ],
              [
                "POST",
                "/api/show",
                "Необязательно / нет",
                "Протокол Ollama: просмотр архитектуры, параметров и лицензии модели"
              ],
              [
                "GET",
                "/api/version",
                "Нет",
                "Протокол Ollama: возвращает тег версии совместимости"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Сессия администратора / токен",
                "Список зашифрованных ключей провайдеров с метриками состояния"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Сессия администратора / токен",
                "Создание маршрута Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Сессия администратора / токен",
                "Создание профиля Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Сессия администратора / токен",
                "Получение объёмов токенов, распределений задержек и стоимости в реальном времени"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Сессия администратора / токен",
                "Создание зашифрованного JSON-архива резервной копии с паролем"
              ]
            ]
          }
        },
        {
          "title": "Синтез речи",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Распознавание речи",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Справочник REST",
      "highlights": [
        "Совместимость с OpenAI: /v1/chat/completions, /v1/models (прямая замена в любых SDK)",
        "Решения Jev System One: /v1/systemone, /v1/decisions (быстрая дискретная классификация)",
        "Протокол Ollama: /api/tags, /api/show, /api/version",
        "Управление конфигурацией: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Система и мониторинг: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Коды ошибок HTTP и диагностика",
      "group": "system",
      "description": "Подробный разбор кодов состояния HTTP, возвращаемых шлюзом, спецификация формата ошибок JSON и инструкции по их устранению.",
      "subsections": [
        {
          "title": "Каталог кодов состояния HTTP",
          "table": {
            "headers": [
              "Статус",
              "Название ошибки",
              "Вероятная причина",
              "Решение"
            ],
            "rows": [
              [
                "400",
                "Некорректный запрос",
                "Некорректное тело JSON или недопустимый тип параметра",
                "Проверьте синтаксис JSON и типы данных по спецификации API"
              ],
              [
                "401",
                "Не авторизован",
                "Отсутствует или недействителен ключ API Bearer sk-router-...",
                "Создайте действующий клиентский ключ API в панели администратора и передайте в заголовке Authorization"
              ],
              [
                "403",
                "Доступ запрещён",
                "Ключ клиента существует, но запрошенная модель не разрешена",
                "Добавьте запрошенную модель в allowed_models в настройках ключа клиента"
              ],
              [
                "404",
                "Не найдено",
                "Идентификатор запрошенной модели отсутствует в базе маршрутизатора",
                "Проверьте /v1/models или создайте сопоставление модели либо резервный маршрут"
              ],
              [
                "422",
                "Невозможно обработать данные",
                "Поля запроса не прошли проверку Pydantic",
                "Изучите подробности ошибки, чтобы найти неверное поле и несовпадение типов"
              ],
              [
                "429",
                "Превышен лимит запросов",
                "Клиент превысил квоту RPM или TPM, либо провайдер вернул 429",
                "Уменьшите параллелизм запросов или повысьте лимиты RPM/TPM в настройках ключа"
              ],
              [
                "502",
                "Ошибка шлюза",
                "Все кандидаты провайдеров завершились неудачно или вернули ошибки",
                "Проверьте ключи API провайдеров, сеть и настройки прокси маршрутизатора"
              ],
              [
                "504",
                "Истекло время ожидания шлюза",
                "Провайдер не ответил до истечения времени ожидания",
                "Увеличьте время ожидания модели или настройте резервный маршрут к более быстрому провайдеру (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Устранение неполадок",
      "highlights": [
        "Стандартная схема ошибок OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Четкое разделение: разграничение ошибок клиента (4xx) и сбоев вышестоящих провайдеров (502/504)",
        "Информативные описания: сообщения указывают конкретную причину (неверный ключ, исчерпан лимит или модель не найдена)",
        "Обработка Rate Limit: ответы 429 содержат информацию о превышении лимитов RPM или TPM"
      ]
    },
    {
      "id": "env-config",
      "title": "Переменные окружения и деплой",
      "group": "system",
      "description": "Полный перечень параметров конфигурации для промышленного развертывания MyAIrouter с Docker, PostgreSQL и systemd.",
      "subsections": [
        {
          "title": "Основные переменные окружения",
          "table": {
            "headers": [
              "Переменная",
              "По умолчанию",
              "Обязательно",
              "Описание"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(создаётся при первом запуске)",
                "Рекомендуется",
                "32-байтовый ключ Base64 для симметричного шифрования Fernet всех секретов API"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Нет",
                "Асинхронная строка подключения SQLAlchemy, например postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Нет",
                "IP сетевого интерфейса для привязки HTTP-сервера"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Нет",
                "TCP-порт запросов генерации и административного трафика"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Нет",
                "Подробность журналов: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Нет",
                "Время ожидания провайдера в секундах перед резервным переходом"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Нет",
                "Разрешённые источники для заголовков CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Нет",
                "URL хоста для поиска локальных моделей Ollama и маршрутизации к ним"
              ]
            ]
          }
        },
        {
          "title": "Пример Docker Compose для продакшена",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Развёртывание",
      "highlights": [
        "ROUTER_MASTER_KEY: критически важный 32-байтный base64 ключ для шифрования всех секретов в БД",
        "DATABASE_URL: переключение со стандартной SQLite на высоконагруженную PostgreSQL",
        "CORS_ORIGINS: разделенный запятыми список разрешенных доменов для безопасного доступа веб-интерфейса",
        "OLLAMA_BASE_URL: базовый адрес демона Ollama для автоматического обнаружения моделей (по умолч. http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Расширенные API и админ-эндпоинты",
      "group": "models",
      "description": "Новые эндпоинты генерации, учёта и администрирования из плана интеграции Sub2API. Неподдерживаемые операции отклоняются явно до обращения к провайдеру.",
      "badge": "Расширенные API и админ-эндпоинты",
      "highlights": [
        "Новые эндпоинты генерации, учёта и администрирования из плана интеграции Sub2API. Неподдерживаемые операции отклоняются явно до обращения к провайдеру.",
        "Расширенные API и админ-эндпоинты (1)",
        "Расширенные API и админ-эндпоинты (2)",
        "Расширенные API и админ-эндпоинты (3)"
      ],
      "subsections": [
        {
          "title": "Расширенные API и админ-эндпоинты",
          "table": {
            "headers": [
              "Эндпоинт",
              "Доступ",
              "Поддерживаемые поля",
              "Ошибки и примечания"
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
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ]
            ]
          }
        },
        {
          "title": "Расширенные API и админ-эндпоинты",
          "table": {
            "headers": [
              "Эндпоинт",
              "Поддерживаемые поля",
              "Ошибки и примечания"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Подробное описание условий ответа и действующих ограничений интерфейса",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "POST /api/admin/routes/preview",
                "Подробное описание условий ответа и действующих ограничений интерфейса",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Подробное описание условий ответа и действующих ограничений интерфейса",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Подробное описание условий ответа и действующих ограничений интерфейса"
              ]
            ]
          }
        },
        {
          "title": "Расширенные API и админ-эндпоинты",
          "bullets": [
            "Новые эндпоинты генерации, учёта и администрирования из плана интеграции Sub2API. Неподдерживаемые операции отклоняются явно до обращения к провайдеру.",
            "Расширенные API и админ-эндпоинты — Подробное описание условий ответа и действующих ограничений интерфейса (1).",
            "Расширенные API и админ-эндпоинты — Подробное описание условий ответа и действующих ограничений интерфейса (2).",
            "Расширенные API и админ-эндпоинты — Подробное описание условий ответа и действующих ограничений интерфейса (3).",
            "Расширенные API и админ-эндпоинты — Подробное описание условий ответа и действующих ограничений интерфейса (4)."
          ]
        }
      ]
    }
  ]
};
