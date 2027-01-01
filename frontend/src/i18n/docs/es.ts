import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const es: DocContent = {
  "ui": {
    "searchPlaceholder": "Buscar en la documentación (ej. Ollama, Fallback, Fusion)...",
    "noSectionsFound": "No se encontraron secciones coincidentes.",
    "prevSection": "Sección anterior",
    "nextSection": "Sección siguiente",
    "copied": "¡Copiado!",
    "copy": "Copiar código",
    "endpoints": "Endpoints",
    "tocTitle": "Índice de documentación"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Descripción general",
      "group": "intro",
      "description": "Pasarela LLM autohospedada universal con motores Direct, Priority Fallback, Model Fusion y decisiones Jev System One, agrupación de claves y compatibilidad con Ollama.",
      "subsections": [
        {
          "title": "Comparación de modos de enrutamiento",
          "table": {
            "headers": [
              "Modo",
              "Prefijo de identificador",
              "Destino",
              "Estrategia",
              "Latencia"
            ],
            "rows": [
              [
                "Enrutamiento directo",
                "sin prefijo o provider/",
                "Modelo de un proveedor",
                "Rotación entre credenciales válidas",
                "Mínima (un salto)"
              ],
              [
                "Respaldo priorizado",
                "route/*",
                "Cadena ordenada de modelos y perfiles",
                "Prueba el siguiente candidato ante errores 429 / 5xx",
                "Rápido al primer intento, resistente ante fallos"
              ],
              [
                "Fusión de modelos",
                "fusion/*",
                "Conjunto de modelos y evaluador",
                "Ejecución paralela con síntesis consensuada",
                "Mayor (modelos y deliberación)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Primitivas de decisión discretas",
                "Evaluación rápida de criterios y opciones con probabilidades calibradas",
                "Muy baja / instantánea"
              ]
            ]
          }
        }
      ],
      "badge": "Arquitectura central",
      "highlights": [
        "4 motores de enrutamiento: Directo, Fallback prioritario (anidado), Fusión de modelos y Decisiones Jev System One",
        "Compatibilidad total con API OpenAI (/v1/chat/completions) y Ollama (/api/tags, /api/show)",
        "Seguridad empresarial: cifrado AES-128-CBC Fernet mediante ROUTER_MASTER_KEY",
        "Aislamiento de fallos por Circuit Breaker con autorrecuperación y proxies geo"
      ]
    },
    {
      "id": "quickstart",
      "title": "Guía de inicio rápido",
      "group": "intro",
      "description": "Conecte cualquier librería OpenAI, cURL o cliente Ollama a la pasarela MyAIrouter en segundos.",
      "subsections": [
        {
          "title": "1. Inicio rápido con cURL",
          "code": {
            "title": "Respuesta de chat con cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Cliente Python (flujo continuo)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Cliente OpenAI en TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Configuración en 2 minutos"
    },
    {
      "id": "models",
      "title": "Direccionamiento de modelos",
      "group": "models",
      "description": "Direccionamiento flexible multinivel: slugs canónicos, identificadores calificados por proveedor, rutas de fallback y jurados de fusión.",
      "subsections": [
        {
          "title": "Jerarquía de direccionamiento",
          "table": {
            "headers": [
              "Tipo de direccionamiento",
              "Solicitud de ejemplo",
              "Comportamiento del enrutamiento"
            ],
            "rows": [
              [
                "Identificador canónico",
                "gemini-2.5-flash",
                "Selecciona el proveedor de mayor prioridad con credenciales válidas"
              ],
              [
                "Con proveedor explícito",
                "openrouter/meta-llama/llama-3.3-70b",
                "Fuerza la ejecución solo mediante el proveedor indicado"
              ],
              [
                "Perfil de ruta",
                "route/coding-fallback",
                "Ejecuta una cadena de respaldo priorizada ante errores 429/5xx"
              ],
              [
                "Perfil de fusión",
                "fusion/code-jury",
                "Ejecución paralela de modelos con síntesis por un modelo evaluador"
              ]
            ]
          }
        },
        {
          "title": "Tipos de modelos: Compatible con OpenAI vs ⚡ Jev (System One)",
          "description": "MyAIrouter permite configurar el modo de ejecución para cada modelo del catálogo: compatible con OpenAI por defecto o motor de decisiones rápido Jev System One.",
          "bullets": [
            "Tipo predeterminado ('openai'): Generación de texto conversacional estándar, tokens de razonamiento y streaming (OpenAI, Gemini, Anthropic, Ollama, etc.).",
            "Modo Jev ('jev'): Evaluación rápida de decisiones System One frente a criterios discretos (choice, score, noul) con probabilidades calibradas.",
            "Ejecución nativa vs Emulación: Los proveedores nativos (drex.nace, experientiallabs) reciben solicitudes directas sin retardo; los LLM generales (GPT, Claude, Gemini, Groq) se emulan mediante JSON estructurado.",
            "Gestión del catálogo: Filtros rápidos ('All Types', 'OpenAI', '⚡ Jev'), edición individual y actualización masiva ('Set Model Type') en la interfaz.",
            "Soporte API: El campo model_type ('openai' | 'jev') se incluye en GET /v1/models y GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Direccionamiento"
    },
    {
      "id": "ollama",
      "title": "Compatibilidad con Ollama API",
      "group": "models",
      "description": "Enumera e inspecciona modelos con endpoints compatibles con Ollama. Para la inferencia, usa la API compatible con OpenAI.",
      "subsections": [
        {
          "title": "Integración con Ollama CLI",
          "code": {
            "title": "Bash / terminal",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Puntos finales compatibles de Ollama",
          "table": {
            "headers": [
              "Endpoint",
              "Método",
              "Descripción"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Devuelve todos los modelos activos y perfiles de ruta en formato de etiquetas Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Devuelve los parámetros del modelo, la plantilla y la longitud del contexto"
              ],
              [
                "/api/version",
                "GET",
                "Devuelve la versión de compatibilidad de la puerta de enlace"
              ]
            ]
          }
        }
      ],
      "badge": "Compatibilidad directa con Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Calificaciones y Benchmarks",
      "group": "models",
      "description": "Métricas automáticas de Artificial Analysis: Índice de calidad (0-100), velocidad de generación, precios y ventana de contexto.",
      "subsections": [
        {
          "title": "Métricas de Benchmark",
          "table": {
            "headers": [
              "Métrica",
              "Rango",
              "Significado"
            ],
            "rows": [
              [
                "Índice de calidad",
                "0 — 100",
                "Índice compuesto de programación, matemáticas, razonamiento y seguimiento de instrucciones"
              ],
              [
                "Velocidad de salida",
                "10 — 300+ tok/s",
                "Velocidad mediana de generación continua en tareas reales"
              ],
              [
                "Ventana de contexto",
                "4K — 2M+ tokens",
                "Contexto de entrada máximo admitido por la arquitectura del modelo"
              ],
              [
                "Precio por millón de tokens",
                "$0.05 — $60.00",
                "Coste combinado estimado por millón de tokens de entrada y salida"
              ]
            ]
          }
        }
      ],
      "badge": "Pruebas de rendimiento"
    },
    {
      "id": "model-limits",
      "title": "Límites y cuotas de API",
      "group": "models",
      "description": "Control de tasa en dos niveles: proteja cuentas upstream con límites RPM/TPM por credencial y controle el uso de clientes.",
      "subsections": [
        {
          "title": "Control de límites en dos capas",
          "table": {
            "headers": [
              "Capa",
              "Objetivo",
              "Parámetros configurables",
              "Comportamiento al alcanzar el límite"
            ],
            "rows": [
              [
                "Capa del proveedor",
                "Credencial del proveedor",
                "Límite RPM, límite TPM y concurrencia máxima",
                "Omite la clave ocupada y usa la siguiente clave válida disponible"
              ],
              [
                "Capa cliente del enrutador",
                "Clave API del enrutador",
                "RPM, TPM, cuota total de solicitudes y caducidad",
                "Devuelve HTTP 429 (demasiadas solicitudes) a la aplicación cliente"
              ]
            ]
          }
        }
      ],
      "badge": "Cuotas y RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Niveles de razonamiento (CoT)",
      "group": "routing",
      "description": "Parámetro universal reasoning_effort con traducción automática entre OpenAI, Anthropic, Google Gemini y Groq.",
      "subsections": [
        {
          "title": "Ejemplo de parámetro de razonamiento",
          "code": {
            "title": "Solicitud de razonamiento con cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Matriz de traducción entre proveedores",
          "table": {
            "headers": [
              "Parámetro estándar",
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
      "badge": "Esfuerzo de razonamiento"
    },
    {
      "id": "direct-routing",
      "title": "Enrutamiento directo (Direct)",
      "group": "routing",
      "description": "Enrutamiento directo ultrarrápido al modelo especificado con balanceo round-robin y conmutación automática entre claves.",
      "subsections": [
        {
          "title": "Ejemplo de enrutamiento directo",
          "code": {
            "title": "Solicitudes de enrutamiento directo",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Baja latencia"
    },
    {
      "id": "priority-fallback",
      "title": "Cadenas de Fallback prioritario",
      "group": "routing",
      "description": "Colas de conmutación multinivel en caso de cuotas 429 o fallos 5xx, con perfiles anidados y grupos de claves.",
      "subsections": [
        {
          "title": "Mecánica de Fallback",
          "table": {
            "headers": [
              "Función",
              "Configuración",
              "Ventaja"
            ],
            "rows": [
              [
                "Orden de candidatos",
                "Lista ordenada (candidato 1 -> 2 -> 3)",
                "Prueba primero los modelos económicos antes de alternativas costosas"
              ],
              [
                "Perfiles anidados",
                "candidate_type: 'profile'",
                "Permite compartir colas base, como route/standard dentro de route/premium"
              ],
              [
                "Grupos de credenciales",
                "credential_group: 'folder_name' or 'all'",
                "Restringe la alternativa a claves del equipo o usa todo el conjunto del proveedor"
              ],
              [
                "Anulaciones",
                "temperature, context_length, reasoning",
                "Ajusta cada paso de respaldo independientemente de la solicitud"
              ]
            ]
          }
        }
      ],
      "badge": "Cadenas anidadas"
    },
    {
      "id": "fusion",
      "title": "Fusión de modelos (Ensembles)",
      "group": "routing",
      "description": "Ejecute varios LLM en paralelo y sintetice la respuesta definitiva mediante un modelo Juez con transmisión de razonamiento en tiempo real.",
      "subsections": [
        {
          "title": "Ejemplo de deliberación en streaming",
          "code": {
            "title": "Flujo de fusión SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Estrategias de arbitraje del Juez",
          "table": {
            "headers": [
              "Estrategia",
              "ID",
              "Funcionamiento"
            ],
            "rows": [
              [
                "Mejor de N",
                "best_of_n",
                "Compara todos los borradores y elige la respuesta completa mejor puntuada"
              ],
              [
                "Consenso",
                "consensus",
                "Sintetiza una respuesta unificada combinando lo mejor y resolviendo discrepancias"
              ],
              [
                "Crítica y reescritura",
                "critique_and_rewrite",
                "Analiza los puntos débiles de cada borrador y redacta una respuesta completa mejorada"
              ]
            ]
          }
        }
      ],
      "badge": "Conjuntos de IA"
    },
    {
      "id": "jev-systemone",
      "title": "Motor de decisiones Jev (System One)",
      "group": "routing",
      "description": "Motor de decisiones System One ultrarrápido para agentes autónomos, clasificación, guardarraíles y puntuación con distribuciones de probabilidad calibradas.",
      "subsections": [
        {
          "title": "Primitivas de decisión y rúbricas",
          "table": {
            "headers": [
              "Primitiva",
              "Tipo",
              "Estructura de salida",
              "Descripción y uso"
            ],
            "rows": [
              [
                "choice",
                "Categórico",
                "probabilities: {option: float}, choice: string",
                "Calcula probabilidades calibradas entre opciones discretas, como intención, prioridad y sentimiento."
              ],
              [
                "score",
                "Numérico",
                "score: float, confidence: float",
                "Calcula una puntuación en un rango definido, como riesgo 0.0-1.0 o calidad 1-5."
              ],
              [
                "noul",
                "Booleano",
                "value: bool, confidence: float",
                "Evalúa una afirmación booleana o condición de seguridad con su confianza."
              ]
            ]
          }
        },
        {
          "title": "Especificación REST API (POST /v1/systemone)",
          "code": {
            "title": "Solicitud de decisión System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Ejecución nativa vs Emulación inteligente",
          "bullets": [
            "Enrutamiento nativo sin latencia: Los proveedores especializados (drex.nace, experientiallabs, typesafe.ai) reciben solicitudes directas a System One con la menor latencia posible.",
            "Emulación estructurada para cualquier LLM: Si un modelo conversacional general (ej. gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama) tiene model_type='jev', MyAIrouter construye automáticamente un prompt JSON estructurado estricto y normaliza la respuesta.",
            "Compatibilidad transparente con Chat API: El endpoint POST /v1/chat/completions acepta solicitudes Jev y responde con el esquema de decisiones estándar.",
            "Soporte de alias: Tanto POST /v1/systemone como POST /v1/decisions son idénticos y totalmente operativos."
          ]
        },
        {
          "title": "Estudio Playground y preajustes visuales",
          "bullets": [
            "Modo de estudio dedicado: Pestaña '⚡ Jev (System One)' en la consola web (/playground) para probar modelos de decisión de forma interactiva.",
            "Editor de contexto State: Inserte contextos completos (perfiles de usuario, registros de auditoría, diffs de código, transacciones o políticas).",
            "Constructor visual de preguntas: Agregue preguntas, seleccione primitivas (choice, score, noul) y especifique opciones con validación en vivo o cambie a JSON puro.",
            "4 preajustes integrados: Plantillas inmediatas para derivación de soporte, moderación de contenido, revisión de código PR y riesgo financiero.",
            "Gráficos y exportación de código: Visualización de distribuciones de probabilidad, medidores de confianza y exportación de código a cURL, Python y Node.js."
          ]
        }
      ],
      "badge": "⚡ Decisiones System One",
      "highlights": [
        "Motor de decisiones System One: Clasificación instantánea y evaluación por rúbricas con probabilidades calibradas",
        "3 primitivas de decisión: Choice (distribución categórica), Score (métrica cuantitativa) y Noul (afirmación binaria)",
        "Endpoints dedicados: POST /v1/systemone, POST /v1/decisions y compatibilidad transparente con POST /v1/chat/completions",
        "Enrutamiento nativo sin retardo para proveedores Jev + emulación JSON estructurada inteligente para cualquier LLM",
        "Estudio interactivo en Playground: contexto State, Visual Builder, 4 ajustes preestablecidos, gráficos de probabilidad y exportación de código"
      ]
    },
    {
      "id": "providers",
      "title": "Proveedores compatibles y modo sin clave",
      "group": "management",
      "description": "Integración nativa con más de 12 proveedores de LLM en la nube y entornos locales, con modo sin clave para instancias de Ollama.",
      "subsections": [
        {
          "title": "Matriz de capacidades de proveedores",
          "table": {
            "headers": [
              "Proveedor",
              "ID",
              "URL base predeterminada",
              "Sin clave",
              "Transmisión continua"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "No",
                "Sí (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "Ollama (local)",
                "ollama",
                "http://localhost:11434",
                "Sí",
                "Sí (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "No",
                "Sí (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "No",
                "Sí (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "No",
                "Sí (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Configuración de Ollama local sin clave",
          "code": {
            "title": "Añadir Ollama por API o interfaz",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Varios proveedores",
      "highlights": [
        "Soporte integral para OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Modo sin clave: conecte Ollama local (http://localhost:11434) sin necesidad de claves falsas",
        "Soporte de Base URL personalizada para vLLM, LM Studio y pasarelas empresariales OpenAI",
        "Vinculación de proxy HTTP/SOCKS5 dedicada por credencial de proveedor"
      ]
    },
    {
      "id": "credentials",
      "title": "Credenciales y bóveda de claves",
      "group": "management",
      "description": "Almacenamiento cifrado de nivel bancario para claves API de proveedores, con comprobaciones de estado y grupos de etiquetas.",
      "subsections": [
        {
          "title": "Verificación manual de credenciales",
          "code": {
            "title": "Endpoint de comprobación de estado",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Almacén cifrado",
      "highlights": [
        "Cifrado simétrico AES-128-CBC Fernet: las claves se cifran antes de guardarse en SQLite",
        "Enmascaramiento de claves: los secretos nunca se exponen en UI o registros (ej. sk-ant...7a9f)",
        "Verificaciones proactivas de estado: sondeo de prueba contra los endpoints del proveedor",
        "Grupos de credenciales: organice claves en carpetas (Producción, Pruebas, Respaldo)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Claves API del enrutador y permisos",
      "group": "management",
      "description": "Emita, supervise y revoque tokens de acceso de clientes (sk-router-...) con límites de tasa por clave y listas blancas de modelos.",
      "subsections": [
        {
          "title": "Referencia de parámetros de claves",
          "table": {
            "headers": [
              "Campo",
              "Tipo",
              "Predeterminado",
              "Descripción"
            ],
            "rows": [
              [
                "name",
                "string",
                "Obligatorio",
                "Etiqueta legible para el cliente o la aplicación"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (sin límite)",
                "Máximo de solicitudes HTTP por intervalo de 60 segundos"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (sin límite)",
                "Máximo total de tokens por intervalo de 60 segundos"
              ],
              [
                "allowed_models",
                "string[]",
                "null (todos los modelos)",
                "Lista de identificadores de modelos permitidos para inferencia"
              ],
              [
                "expires_at",
                "Cadena ISO",
                "null (nunca)",
                "Fecha UTC tras la cual las solicitudes devuelven HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Gestión de acceso",
      "highlights": [
        "Hash unidireccional SHA-256: las claves secretas nunca se guardan en texto claro en la base de datos",
        "Límites de tasa: control granular de solicitudes por minuto (RPM) y tokens por minuto (TPM)",
        "Lista blanca de modelos: restrinja claves a modelos o perfiles de enrutamiento autorizados",
        "Caducidad automática: configure fechas de expiración para accesos temporales o demostraciones"
      ]
    },
    {
      "id": "proxies",
      "title": "Gestión de proxies y etiquetado geográfico",
      "group": "management",
      "description": "Enrute el tráfico ascendente mediante proxies HTTP y SOCKS5 autenticados con medición de latencia y etiquetas regionales.",
      "subsections": [
        {
          "title": "Ejemplos de formato de proxy",
          "code": {
            "title": "Formatos URI de proxy admitidos",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Tráfico saliente y geografía",
      "highlights": [
        "Soporte completo de protocolos: HTTP, HTTPS y SOCKS5 (socks5://user:pass@host:port)",
        "Banderas de país: asigne códigos ISO (US, DE, SG, JP) para cumplir requisitos geográficos",
        "Pruebas de latencia: medición del tiempo de ida y vuelta (RTT) en tiempo real",
        "Aislamiento por credencial: asigne proxies dedicados a claves o proveedores individuales"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Copia de seguridad cifrada y recuperación",
      "group": "system",
      "description": "Exporta o importa proveedores, credenciales de proveedores y, opcionalmente, proxies en JSON cifrado.",
      "subsections": [
        {
          "title": "Exportar copia de seguridad vía API",
          "code": {
            "title": "Endpoint de copia cifrada",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Recuperación ante desastres",
      "highlights": [
        "Cifrado Fernet con una clave PBKDF2-HMAC-SHA256 y una sal aleatoria de 16 bytes.",
        "La copia no incluye perfiles de enrutamiento ni claves API del router.",
        "Previsualiza la importación antes de combinar los datos con los del servidor de destino.",
        "Sin dependencia de proveedor: migración sencilla entre nodos VPS, Docker o regiones en la nube"
      ]
    },
    {
      "id": "analytics",
      "title": "Analítica, registros e inspector de trazas",
      "group": "system",
      "description": "Telemetría de tráfico integral con contabilidad de tokens, estimación de costos, gráficos de latencia e inspección Waterfall.",
      "subsections": [
        {
          "title": "Esquema del registro de logs",
          "table": {
            "headers": [
              "Campo",
              "Tipo",
              "Descripción"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Identificador único de la solicitud de inferencia"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Hora UTC de recepción de la solicitud"
              ],
              [
                "client_key_id",
                "string",
                "ID de la clave API autorizante, o 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Parámetro model original recibido del cliente"
              ],
              [
                "model_resolved",
                "string",
                "Identificador canónico del modelo y proveedor que atendió la solicitud"
              ],
              [
                "status_code",
                "integer",
                "Estado HTTP final devuelto al cliente, como 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Duración total de respuesta en milisegundos"
              ],
              [
                "prompt_tokens",
                "integer",
                "Cantidad de tokens de los mensajes de entrada"
              ],
              [
                "completion_tokens",
                "integer",
                "Tokens de la respuesta, incluido el razonamiento"
              ],
              [
                "cost_usd",
                "float",
                "Coste calculado según las tarifas de tokens del proveedor"
              ]
            ]
          }
        }
      ],
      "badge": "Observabilidad",
      "highlights": [
        "Contabilidad de tokens triple: seguimiento independiente de tokens de prompt, completado y razonamiento",
        "Inspector Waterfall: desglose visual paso a paso de cada intento de conexión, tiempo de espera y reintento",
        "Estimación de costos: cálculo en tiempo real en dólares según las tarifas oficiales de cada proveedor",
        "Registro de auditoría exportable: filtre y descargue registros por código, clave de cliente o fecha"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Disyuntor de circuito y aislamiento de fallos",
      "group": "system",
      "description": "Máquina de estados finitos que detiene el tráfico a proveedores en fallo o sobrecargados, protegiendo a los clientes de tiempos de espera en cascada.",
      "subsections": [
        {
          "title": "Ciclo de vida de estados FSM",
          "table": {
            "headers": [
              "Transición",
              "Condición",
              "Acción realizada"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 fallos consecutivos (5xx / tiempo agotado)",
                "Abrir el circuito, marcar la credencial no disponible e iniciar 30 s de espera"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Finaliza la espera de 30 s",
                "Permitir una solicitud de prueba para verificar al proveedor"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Prueba correcta con HTTP 200",
                "Reiniciar fallos a 0 y devolver la credencial al conjunto activo"
              ],
              [
                "HALF-OPEN -> OPEN",
                "La prueba falla o agota el tiempo",
                "Reiniciar la espera de 30 s y mantener la credencial aislada"
              ]
            ]
          }
        }
      ],
      "badge": "Motor de resiliencia",
      "highlights": [
        "3 estados operativos: CLOSED (saludable), OPEN (aislado, tráfico desviado), HALF-OPEN (probando recuperación)",
        "Condición de activación: se activa automáticamente tras 5 errores 5xx consecutivos o tiempos de espera",
        "Período de enfriamiento: desvía el tráfico durante 30 segundos antes de enviar una prueba de sondeo",
        "Transparente para el cliente: el siguiente candidato en Fallback asume la solicitud sin errores"
      ]
    },
    {
      "id": "api-reference",
      "title": "Referencia completa de endpoints API",
      "group": "system",
      "description": "Índice completo de todos los endpoints REST públicos de inferencia y administración provistos por el servidor MyAIrouter.",
      "subsections": [
        {
          "title": "Tabla de endpoints públicos y administrativos",
          "table": {
            "headers": [
              "Método",
              "Ruta",
              "Esquema de autenticación",
              "Finalidad"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Chat de texto y visión compatible con OpenAI, con streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Envía model e input en JSON. Devuelve audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Sube model y file en un formulario multipart. Devuelve JSON por defecto."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Motor Jev System One: evalúa estados con criterios discretos (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Alias del endpoint de evaluación /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Lista modelos activos, alias, rutas de respaldo y jurados de fusión"
              ],
              [
                "GET",
                "/api/tags",
                "Opcional / ninguna",
                "Protocolo Ollama: enumera modelos locales y enrutados"
              ],
              [
                "POST",
                "/api/show",
                "Opcional / ninguna",
                "Protocolo Ollama: inspecciona arquitectura, parámetros y licencia"
              ],
              [
                "GET",
                "/api/version",
                "Ninguno",
                "Protocolo Ollama: devuelve la etiqueta de versión compatible"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Sesión de administrador / token",
                "Lista credenciales cifradas de proveedores con métricas de estado"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Sesión de administrador / token",
                "Crear una ruta Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Sesión de administrador / token",
                "Crear un perfil Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Sesión de administrador / token",
                "Obtiene volumen de tokens, distribución de latencia y costes en tiempo real"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Sesión de administrador / token",
                "Genera un archivo JSON de respaldo cifrado y protegido con frase secreta"
              ]
            ]
          }
        },
        {
          "title": "Síntesis de voz",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Transcripción de audio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Referencia REST",
      "highlights": [
        "Entrada OpenAI: /v1/chat/completions, /v1/models (compatibilidad inmediata con cualquier cliente)",
        "Decisiones Jev System One: /v1/systemone, /v1/decisions (evaluación discreta y probabilidades calibradas)",
        "Protocolo Ollama: /api/tags, /api/show, /api/version",
        "Gestión principal: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Sistema y salud: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Códigos de error HTTP y solución de problemas",
      "group": "system",
      "description": "Desglose detallado de los códigos de estado HTTP devueltos por el enrutador, especificaciones de error JSON y solución de problemas.",
      "subsections": [
        {
          "title": "Catálogo de códigos de estado HTTP",
          "table": {
            "headers": [
              "Estado",
              "Nombre del error",
              "Causa probable",
              "Solución"
            ],
            "rows": [
              [
                "400",
                "Solicitud incorrecta",
                "Cuerpo JSON mal formado o tipo de parámetro inválido",
                "Verifique la sintaxis JSON y los tipos según la especificación API"
              ],
              [
                "401",
                "No autorizado",
                "Clave API Bearer sk-router-... ausente o inválida",
                "Genere una clave API válida en la interfaz de administración y envíela en la cabecera Authorization"
              ],
              [
                "403",
                "Acceso prohibido",
                "La clave existe pero el modelo solicitado no está permitido",
                "Añada el modelo a allowed_models en la configuración de la clave cliente"
              ],
              [
                "404",
                "No encontrado",
                "El identificador del modelo no existe en la base del enrutador",
                "Revise /v1/models o cree una asignación de modelo o ruta de respaldo"
              ],
              [
                "422",
                "Datos no procesables",
                "Falló la validación Pydantic de los campos",
                "Revise los detalles del error para localizar el campo y el tipo incorrectos"
              ],
              [
                "429",
                "Límite de solicitudes superado",
                "El cliente superó la cuota RPM o TPM, o el proveedor devolvió 429",
                "Reduzca las solicitudes simultáneas o aumente los límites RPM/TPM de la clave"
              ],
              [
                "502",
                "Error de puerta de enlace",
                "Todos los proveedores candidatos fallaron o devolvieron errores",
                "Verifique las claves API, la red y los ajustes de proxy del enrutador"
              ],
              [
                "504",
                "Tiempo de espera de puerta de enlace agotado",
                "El proveedor superó el tiempo de espera",
                "Aumente el tiempo de espera o configure una ruta alternativa a un proveedor más rápido (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Solución de problemas",
      "highlights": [
        "Esquema estándar OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Distinción clara: separa errores de configuración del cliente (4xx) de fallos del proveedor (502/504)",
        "Diagnósticos prácticos: mensajes específicos indican si el fallo fue por cuota, autenticación o modelo",
        "Control de límites: las respuestas 429 ofrecen pistas claras sobre ventanas de tiempo para RPM y TPM"
      ]
    },
    {
      "id": "env-config",
      "title": "Variables de entorno y despliegue",
      "group": "system",
      "description": "Opciones de configuración para alojar MyAIrouter en producción con Docker, PostgreSQL, systemd y seguridad avanzada.",
      "subsections": [
        {
          "title": "Variables de entorno principales",
          "table": {
            "headers": [
              "Variable",
              "Predeterminado",
              "Obligatorio",
              "Descripción"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(generada en el primer inicio)",
                "Recomendado",
                "Clave Base64 de 32 bytes para cifrar todos los secretos API con Fernet"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "No",
                "Cadena de conexión asíncrona SQLAlchemy, como postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "No",
                "IP de interfaz donde escucha el servidor HTTP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "No",
                "Puerto TCP para tráfico de inferencia y administración"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "No",
                "Nivel de registro: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "No",
                "Espera predeterminada en segundos antes de usar otro proveedor"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "No",
                "Orígenes permitidos para cabeceras CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "No",
                "URL del host para descubrir y enrutar modelos Ollama locales"
              ]
            ]
          }
        },
        {
          "title": "Ejemplo de Docker Compose para producción",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Despliegue",
      "highlights": [
        "ROUTER_MASTER_KEY: Clave base64 de 32 bytes crítica para cifrar credenciales en reposo",
        "DATABASE_URL: Cambie de SQLite por defecto a PostgreSQL de alta concurrencia",
        "CORS_ORIGINS: Lista de orígenes permitidos separados por comas para acceso web seguro",
        "OLLAMA_BASE_URL: Dirección por defecto para el servicio de Ollama (http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Endpoints extendidos de API y administración",
      "group": "models",
      "description": "Nuevos endpoints de inferencia, contabilidad y administración del plan Sub2API. Las operaciones no compatibles se rechazan explícitamente antes de llegar al proveedor.",
      "badge": "Endpoints extendidos de API y administración",
      "highlights": [
        "Nuevos endpoints de inferencia, contabilidad y administración del plan Sub2API. Las operaciones no compatibles se rechazan explícitamente antes de llegar al proveedor.",
        "Endpoints extendidos de API y administración (1)",
        "Endpoints extendidos de API y administración (2)",
        "Endpoints extendidos de API y administración (3)"
      ],
      "subsections": [
        {
          "title": "Endpoints extendidos de API y administración",
          "table": {
            "headers": [
              "Endpoint",
              "Acceso",
              "Campos admitidos",
              "Errores / notas"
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
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ]
            ]
          }
        },
        {
          "title": "Endpoints extendidos de API y administración",
          "table": {
            "headers": [
              "Endpoint",
              "Campos admitidos",
              "Errores / notas"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Descripción localizada detallada de las condiciones de respuesta y límites",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "POST /api/admin/routes/preview",
                "Descripción localizada detallada de las condiciones de respuesta y límites",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Descripción localizada detallada de las condiciones de respuesta y límites",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Descripción localizada detallada de las condiciones de respuesta y límites"
              ]
            ]
          }
        },
        {
          "title": "Endpoints extendidos de API y administración",
          "bullets": [
            "Nuevos endpoints de inferencia, contabilidad y administración del plan Sub2API. Las operaciones no compatibles se rechazan explícitamente antes de llegar al proveedor.",
            "Endpoints extendidos de API y administración — Descripción localizada detallada de las condiciones de respuesta y límites (1).",
            "Endpoints extendidos de API y administración — Descripción localizada detallada de las condiciones de respuesta y límites (2).",
            "Endpoints extendidos de API y administración — Descripción localizada detallada de las condiciones de respuesta y límites (3).",
            "Endpoints extendidos de API y administración — Descripción localizada detallada de las condiciones de respuesta y límites (4)."
          ]
        }
      ]
    }
  ]
};
