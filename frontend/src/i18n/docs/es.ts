import { examples } from "./examples";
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
      "description": "Elige un modelo o perfil de enrutamiento. La disponibilidad depende de los proveedores y los permisos de la clave API.",
      "subsections": [
        {
          "title": "Comparación de modos de enrutamiento",
          "table": {
            "headers": [
              "Modo",
              "model / API",
              "Destino"
            ],
            "rows": [
              [
                "Enrutamiento directo",
                "provider/model",
                "Modelo de un proveedor"
              ],
              [
                "Respaldo priorizado",
                "route/*",
                "Cadena ordenada de modelos y perfiles"
              ],
              [
                "Fusión de modelos",
                "fusion/*",
                "Conjunto de modelos y evaluador"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "Primitivas de decisión discretas"
              ],
              [
                "Enrutador evaluador",
                "judge/*",
                "Un juez selecciona un candidato antes de generar la respuesta."
              ],
              [
                "Instrucción guardada",
                "prompt/*",
                "Aplica una instrucción guardada al destino configurado."
              ]
            ]
          }
        }
      ],
      "badge": "Arquitectura central",
      "highlights": [
        "Seguridad empresarial: cifrado AES-128-CBC Fernet mediante ROUTER_MASTER_KEY"
      ]
    },
    {
      "id": "quickstart",
      "title": "Guía de inicio rápido",
      "group": "intro",
      "description": "Crea una clave de API del enrutador. Sustituye <ROUTER_API_KEY> por esa clave y <MODEL_ID> por un ID de GET /v1/models. La solicitud puede consumir cuota del proveedor.",
      "subsections": [
        {
          "title": "1. Inicio rápido con cURL",
          "code": {
            "title": "Respuesta de chat con cURL",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Cliente Python (flujo continuo)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Cliente OpenAI en TypeScript",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "ID del modelo",
                "openai/gpt-oss-20b",
                "Usa el ID completo de /v1/models para seleccionar un proveedor. Un ID corto puede coincidir con varios proveedores."
              ],
              [
                "Con proveedor explícito",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "Enrutador evaluador",
                "judge/<slug>",
                "Un juez selecciona un candidato antes de generar la respuesta."
              ],
              [
                "Instrucción guardada",
                "prompt/<slug>",
                "Aplica una instrucción guardada al destino configurado."
              ]
            ]
          }
        },
        {
          "title": "Tipos de modelo",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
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
          "title": "cURL · Clave del router o sesión de administrador",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "Calificaciones y Benchmarks",
      "group": "models",
      "description": "Las puntuaciones y los precios dependen de los datos disponibles. Un dato ausente no equivale a cero.",
      "subsections": [
        {
          "title": "Métricas de Benchmark",
          "table": {
            "headers": [
              "Métrica",
              "Campo",
              "Significado"
            ],
            "rows": [
              [
                "Índice de calidad",
                "intelligence_index",
                "Índice compuesto de programación, matemáticas, razonamiento y seguimiento de instrucciones"
              ],
              [
                "Velocidad de salida",
                "speed_tokens_per_sec",
                "Velocidad mediana de generación continua en tareas reales"
              ],
              [
                "Ventana de contexto",
                "context_length",
                "Contexto de entrada máximo admitido por la arquitectura del modelo"
              ],
              [
                "Precio por millón de tokens",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "Si el adaptador necesita un presupuesto de tokens, el enrutador lo calcula a partir de reasoning_effort. El soporte varía según el modelo.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "Solicitud de razonamiento con cURL",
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
      "badge": "Esfuerzo de razonamiento"
    },
    {
      "id": "direct-routing",
      "title": "Enrutamiento directo (Direct)",
      "group": "routing",
      "description": "Usa el ID completo de /v1/models para seleccionar un proveedor. Un ID corto puede coincidir con varios proveedores.",
      "subsections": [
        {
          "title": "Ejemplo de enrutamiento directo",
          "code": {
            "title": "Solicitudes de enrutamiento directo",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "Adaptive elige el perfil menos ocupado dentro de una prioridad."
              ],
              [
                "Perfiles anidados",
                "candidate_type=\"profile\", target_profile_id",
                "Permite compartir colas base, como route/standard dentro de route/premium"
              ],
              [
                "Grupos de credenciales",
                "credential_group=\"team\"",
                "Restringe la alternativa a claves del equipo o usa todo el conjunto del proveedor"
              ],
              [
                "Anulaciones",
                "temperature, thinking_effort",
                "Ajusta cada paso de respaldo independientemente de la solicitud"
              ]
            ]
          },
          "description": "Estrategias de enrutamiento (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "Cadenas anidadas"
    },
    {
      "id": "fusion",
      "title": "Fusión de modelos (Ensembles)",
      "group": "routing",
      "description": "El juez combina borradores o elige uno. Una solicitud puede generar varias llamadas a proveedores.",
      "subsections": [
        {
          "title": "Ejemplo de deliberación en streaming",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "Fusión de modelos",
                "synthesize",
                "El juez combina borradores o elige uno. Una solicitud puede generar varias llamadas a proveedores."
              ],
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
      "description": "Envía state y un objeto questions con los ID de las preguntas como claves. Lee los resultados por esos ID en answers. La ejecución puede ser nativa o emulada.",
      "subsections": [
        {
          "title": "Primitivas de decisión y rúbricas",
          "table": {
            "headers": [
              "Primitiva",
              "Tipo",
              "Estructura de salida"
            ],
            "rows": [
              [
                "choice",
                "Categórico",
                "choice, probabilities"
              ],
              [
                "score",
                "Numérico",
                "score, probabilities"
              ],
              [
                "noul",
                "Booleano",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "Especificación REST API (POST /v1/systemone)",
          "code": {
            "title": "Solicitud de decisión System One",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Estudio Playground y preajustes visuales",
          "bullets": [
            "Editor de contexto State: Inserte contextos completos (perfiles de usuario, registros de auditoría, diffs de código, transacciones o políticas).",
            "Constructor visual de preguntas: Agregue preguntas, seleccione primitivas (choice, score, noul) y especifique opciones con validación en vivo o cambie a JSON puro."
          ]
        }
      ],
      "badge": "⚡ Decisiones System One",
      "highlights": [
        "3 primitivas de decisión: Choice (distribución categórica), Score (métrica cuantitativa) y Noul (afirmación binaria)"
      ]
    },
    {
      "id": "providers",
      "title": "Proveedores compatibles y modo sin clave",
      "group": "management",
      "description": "Soporte de Base URL personalizada para vLLM, LM Studio y pasarelas empresariales OpenAI",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "No",
                "Sí (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "Proveedores",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "Varios proveedores",
      "highlights": [
        "Modo sin clave: conecte Ollama local (http://localhost:11434) sin necesidad de claves falsas",
        "Vinculación de proxy HTTP/SOCKS5 dedicada por credencial de proveedor"
      ]
    },
    {
      "id": "credentials",
      "title": "Credenciales y bóveda de claves",
      "group": "management",
      "description": "Las credenciales se cifran con ROUTER_MASTER_KEY. Probar un perfil puede enviar una solicitud al proveedor.",
      "subsections": [
        {
          "title": "Credenciales",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "La comprobación del perfil solo elimina INVALID; los límites de tasa permanecen."
          ]
        }
      ],
      "badge": "Almacén cifrado",
      "highlights": [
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
                "[\"*\"]",
                "Lista de identificadores de modelos permitidos para inferencia"
              ],
              [
                "expiration_date",
                "Cadena ISO",
                "null (nunca)",
                "Fecha UTC tras la cual las solicitudes devuelven HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "Respaldo priorizado"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "Fusión de modelos"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "Enrutador evaluador"
              ]
            ]
          }
        }
      ],
      "badge": "Gestión de acceso",
      "highlights": [
        "Límites de tasa: control granular de solicitudes por minuto (RPM) y tokens por minuto (TPM)",
        "Caducidad automática: configure fechas de expiración para accesos temporales o demostraciones"
      ]
    },
    {
      "id": "proxies",
      "title": "Gestión de proxies y etiquetado geográfico",
      "group": "management",
      "description": "Vinculación de proxy HTTP/SOCKS5 dedicada por credencial de proveedor",
      "subsections": [
        {
          "title": "Ejemplos de formato de proxy",
          "code": {
            "title": "Formatos URI de proxy admitidos",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "Tráfico saliente y geografía",
      "highlights": [
        "Soporte completo de protocolos: HTTP, HTTPS y SOCKS5 (socks5://user:pass@host:port)",
        "Banderas de país: asigne códigos ISO (US, DE, SG, JP) para cumplir requisitos geográficos"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "Recuperación ante desastres",
      "highlights": [
        "Cifrado Fernet con una clave PBKDF2-HMAC-SHA256 y una sal aleatoria de 16 bytes.",
        "La copia no incluye perfiles de enrutamiento ni claves API del router.",
        "Previsualiza la importación antes de combinar los datos con los del servidor de destino."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "Analítica",
      "description": "En Analítica, filtra por proveedor, modelo y modo de transmisión. Abre los registros filtrados para examinar cada intento.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "Revise errores y uso en la consola. Las estimaciones no son facturas; el registro del contenido está desactivado por defecto.",
          "table": {
            "headers": [
              "Campo",
              "Significado"
            ],
            "rows": [
              [
                "request_id",
                "ID de la solicitud"
              ],
              [
                "requested_model",
                "Modelo solicitado"
              ],
              [
                "status",
                "Estado del resultado"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "Latencia en milisegundos"
              ],
              [
                "input_tokens + output_tokens",
                "Total de tokens"
              ],
              [
                "estimated_cost_usd",
                "Coste estimado en USD"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "Circuito de protección",
      "description": "La disponibilidad depende de límites de credencial, modelo, proyecto y proxy.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "Tras la espera se puede reintentar; un éxito recupera el estado normal. Valores predeterminados: 3 errores reintentables y 60 segundos.",
          "table": {
            "headers": [
              "Estado",
              "Significado"
            ],
            "rows": [
              [
                "HEALTHY",
                "Disponible tras solicitudes satisfactorias"
              ],
              [
                "DEGRADED",
                "Se detectaron errores"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "Espera temporal o límite de frecuencia"
              ],
              [
                "INVALID",
                "Falló la autenticación; corrija las credenciales"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "Referencia de la API",
      "group": "system",
      "description": "Abre /openapi.json en este servidor para ver el esquema HTTP completo.",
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
                "Clave del router o sesión de administrador",
                "Chat de texto y visión compatible con OpenAI, con streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Clave del router o sesión de administrador",
                "Envía model e input en JSON. Devuelve audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Clave del router o sesión de administrador",
                "Sube model y file en un formulario multipart. Devuelve JSON por defecto."
              ],
              [
                "POST",
                "/v1/systemone",
                "Clave del router o sesión de administrador",
                "Motor Jev System One: evalúa estados con criterios discretos (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Clave del router o sesión de administrador",
                "Alias del endpoint de evaluación /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Clave del router o sesión de administrador",
                "Lista modelos activos, alias, rutas de respaldo y jurados de fusión"
              ],
              [
                "POST",
                "/v1/messages",
                "Clave del router o sesión de administrador",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "Clave del router o sesión de administrador",
                "Entrada inválida o modelo no compatible: 400; los vectores no se registran."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "Clave del router o sesión de administrador",
                "Devuelve una estimación de input_tokens sin llamar al proveedor."
              ],
              [
                "GET",
                "/v1/usage",
                "Se requiere clave del router",
                "Solo totales de esta clave; zona horaria obligatoria, máximo 366 días."
              ],
              [
                "POST",
                "/v1/responses",
                "Clave del router o sesión de administrador",
                "Se rechazan opciones con estado; envíe de nuevo toda la entrada."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Se requiere clave Bearer del router",
                "Una clave inválida cierra con 4401; la desconexión no repite la generación."
              ],
              [
                "GET / POST",
                "/api/tags",
                "Clave del router o sesión de administrador",
                "Devuelve todos los modelos activos y perfiles de ruta en formato de etiquetas Ollama"
              ],
              [
                "POST",
                "/api/show",
                "Clave del router o sesión de administrador",
                "Devuelve los parámetros del modelo, la plantilla y la longitud del contexto"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "Ninguno",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "Síntesis de voz",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "Transcripción de audio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "Referencia REST",
      "highlights": [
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
                "503",
                "Servicio no disponible",
                "No hay candidatos disponibles",
                "Comprueba la disponibilidad de los perfiles y vuelve a intentarlo tras la pausa."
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
        "Diagnósticos prácticos: mensajes específicos indican si el fallo fue por cuota, autenticación o modelo"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "Entorno",
      "description": "Configure .env en la raíz del proyecto y proteja los secretos.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "Variable",
              "Uso"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "Clave de cifrado; conserve una copia"
              ],
              [
                "ADMIN_PASSWORD",
                "Contraseña de administrador (12 caracteres o más)"
              ],
              [
                "JWT_SECRET",
                "Secreto JWT (32 caracteres o más)"
              ],
              [
                "FINGERPRINT_SALT",
                "Sal única para huellas (16 caracteres o más)"
              ],
              [
                "DATABASE_URL",
                "URL de base de datos; las rutas relativas de SQLite dependen del directorio de trabajo"
              ],
              [
                "COOKIE_SECURE",
                "Cookies seguras; false solo para HTTP local"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Endpoints ampliados",
      "group": "system",
      "description": "Inferencia, uso y diagnóstico de administración.",
      "subsections": [
        {
          "title": "Inferencia",
          "table": {
            "headers": [
              "Endpoint",
              "Autenticación",
              "Campos",
              "Notas"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Clave del router o sesión de administrador",
                "model, input, encoding_format=float, dimensions, user",
                "Entrada inválida o modelo no compatible: 400; los vectores no se registran."
              ],
              [
                "POST /v1/messages/count_tokens",
                "Clave del router o sesión de administrador",
                "model, max_tokens, messages, system, tools",
                "Devuelve una estimación de input_tokens sin llamar al proveedor."
              ],
              [
                "GET /v1/usage",
                "Se requiere clave del router",
                "start, end (ISO-8601)",
                "Solo totales de esta clave; zona horaria obligatoria, máximo 366 días."
              ],
              [
                "POST /v1/responses",
                "Clave del router o sesión de administrador",
                "model, input, tools, store=false, stream",
                "Se rechazan opciones con estado; envíe de nuevo toda la entrada."
              ],
              [
                "WebSocket /v1/responses",
                "Se requiere clave Bearer del router",
                "ResponsesRequest, response.cancel",
                "Una clave inválida cierra con 4401; la desconexión no repite la generación."
              ]
            ]
          }
        },
        {
          "title": "Diagnóstico de administración",
          "table": {
            "headers": [
              "Endpoint",
              "Propósito",
              "Efecto"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Comprobar capacidades de un perfil",
                "Consume cuota del proveedor; no cambia el acceso al modelo"
              ],
              [
                "POST /api/admin/routes/preview",
                "Ver candidatos y motivos de exclusión",
                "Instantánea de solo lectura; sin llamadas ni reservas"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Estado de proveedores y TTFT",
                "Lee solo registros guardados"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Tiempos de espera del proxy",
                "Vista de solo lectura"
              ]
            ]
          }
        },
        {
          "title": "Enrutamiento",
          "bullets": [
            "La comprobación del perfil solo elimina INVALID; los límites de tasa permanecen.",
            "Los límites activos del circuit breaker persisten tras reiniciar.",
            "Adaptive elige el perfil menos ocupado dentro de una prioridad.",
            "La afinidad mediante prompt_cache_key no anula la disponibilidad.",
            "La cola es opcional; MYAIROUTER_ADMISSION_QUEUE_SECONDS vale 0 por defecto."
          ]
        }
      ]
    }
  ]
};
