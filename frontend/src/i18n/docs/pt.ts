import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const pt: DocContent = {
  "ui": {
    "searchPlaceholder": "Pesquisar documentação (ex: Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Nenhuma seção correspondente encontrada.",
    "prevSection": "Seção anterior",
    "nextSection": "Próxima seção",
    "copied": "Copiado!",
    "copy": "Copiar código",
    "endpoints": "Endpoints",
    "tocTitle": "Índice da Documentação"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Visão Geral do Sistema",
      "group": "intro",
      "description": "Gateway LLM universal auto-hospedado com motores Direct, Priority Fallback, Model Fusion e decisões Jev System One, pool de chaves e compatibilidade com Ollama.",
      "subsections": [
        {
          "title": "Comparação dos Modos de Roteamento",
          "table": {
            "headers": [
              "Modo",
              "Prefixo do identificador",
              "Destino",
              "Estratégia",
              "Latência"
            ],
            "rows": [
              [
                "Roteamento direto",
                "sem prefixo ou provider/",
                "Modelo de um provedor",
                "Rotação entre credenciais válidas",
                "Mínima (um salto)"
              ],
              [
                "Alternativa priorizada",
                "route/*",
                "Cadeia ordenada de modelos e perfis",
                "Tenta o próximo candidato em erros 429 / 5xx",
                "Rápido na primeira tentativa, resistente a falhas"
              ],
              [
                "Fusão de Modelos",
                "fusion/*",
                "Conjunto de modelos e avaliador",
                "Execução paralela com síntese consensual",
                "Maior (modelos e deliberação)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Primitivas de decisão discretas",
                "Avaliação rápida de critérios e opções com probabilidades calibradas",
                "Muito baixa / instantânea"
              ]
            ]
          }
        }
      ],
      "badge": "Arquitetura central",
      "highlights": [
        "4 motores de roteamento: Direto, Fallback prioritário (aninhado), Fusão de modelos e Decisões Jev System One",
        "Compatibilidade total com OpenAI API (/v1/chat/completions) e Ollama (/api/tags)",
        "Segurança avançada: criptografia AES-128-CBC Fernet usando ROUTER_MASTER_KEY",
        "Isolamento automático de falhas com Circuit Breaker e suporte a proxies"
      ]
    },
    {
      "id": "quickstart",
      "title": "Início Rápido",
      "group": "intro",
      "description": "Conecte qualquer biblioteca OpenAI, cURL ou cliente Ollama ao gateway MyAIrouter em segundos.",
      "subsections": [
        {
          "title": "1. Início rápido com cURL",
          "code": {
            "title": "Resposta de chat com cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Cliente Python (fluxo contínuo)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Cliente OpenAI em TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Configuração em 2 minutos"
    },
    {
      "id": "models",
      "title": "Endereçamento e Resolução de Modelos",
      "group": "models",
      "description": "Endereçamento flexível em vários modos: slugs canônicos, identificadores por provedor, rotas de fallback e júris de fusão.",
      "subsections": [
        {
          "title": "Hierarquia de Endereçamento",
          "table": {
            "headers": [
              "Tipo de endereçamento",
              "Requisição de exemplo",
              "Comportamento do roteamento"
            ],
            "rows": [
              [
                "Identificador canônico",
                "gemini-2.5-flash",
                "Seleciona o provedor de maior prioridade com credenciais válidas"
              ],
              [
                "Com provedor explícito",
                "openrouter/meta-llama/llama-3.3-70b",
                "Força a execução apenas pelo provedor indicado"
              ],
              [
                "Perfil de rota",
                "route/coding-fallback",
                "Executa uma cadeia de alternativas priorizada em erros 429/5xx"
              ],
              [
                "Perfil de fusão",
                "fusion/code-jury",
                "Execução paralela de modelos com síntese por um modelo avaliador"
              ]
            ]
          }
        },
        {
          "title": "Tipos de Modelos: Compatível com OpenAI vs ⚡ Jev (System One)",
          "description": "O MyAIrouter permite configurar o modo de execução de cada modelo no catálogo: padrão compatível com OpenAI ou motor de decisões rápidas Jev System One.",
          "bullets": [
            "Tipo padrão ('openai'): Geração de texto conversacional padrão, tokens de raciocínio e streaming (OpenAI, Gemini, Anthropic, Ollama, etc.).",
            "Modo Jev ('jev'): Avaliação rápida de decisões System One contra critérios discretos (choice, score, noul) com probabilidades calibradas.",
            "Execução nativa vs Emulação: Provedores nativos (drex.nace, experientiallabs) recebem requisições diretas sem overhead; LLMs gerais (GPT, Claude, Gemini, Groq) são emulados via JSON estruturado.",
            "Gerenciamento do catálogo: Filtros rápidos ('All Types', 'OpenAI', '⚡ Jev'), edição individual e atualização em lote ('Set Model Type') na interface.",
            "Suporte na API: O campo model_type ('openai' | 'jev') é retornado em GET /v1/models e GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Endereçamento"
    },
    {
      "id": "ollama",
      "title": "Compatibilidade com Ollama API",
      "group": "models",
      "description": "Liste e inspecione modelos pelos endpoints compatíveis com Ollama. Para inferência, use a API compatível com OpenAI.",
      "subsections": [
        {
          "title": "Integração com Ollama CLI",
          "code": {
            "title": "Bash / terminal",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Endpoints Ollama Suportados",
          "table": {
            "headers": [
              "Endpoint",
              "Método",
              "Descrição"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Retorna todos os modelos ativos e perfis de rota como tags Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Retorna parâmetros detalhados do modelo, informações do template e tamanho do contexto"
              ],
              [
                "/api/version",
                "GET",
                "Retorna a versão de compatibilidade do gateway"
              ]
            ]
          }
        }
      ],
      "badge": "Compatibilidade direta com Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Classificações e Benchmarks",
      "group": "models",
      "description": "Métricas automáticas de Artificial Analysis: Índice de qualidade (0-100), velocidade de geração, preços e limite de contexto.",
      "subsections": [
        {
          "title": "Métricas de Benchmark",
          "table": {
            "headers": [
              "Métrica",
              "Faixa",
              "Significado"
            ],
            "rows": [
              [
                "Índice de qualidade",
                "0 — 100",
                "Índice composto de programação, matemática, raciocínio e seguimento de instruções"
              ],
              [
                "Velocidade de saída",
                "10 — 300+ tok/s",
                "Velocidade mediana de geração contínua em tarefas reais"
              ],
              [
                "Janela de contexto",
                "4K — 2M+ tokens",
                "Contexto de entrada máximo suportado pela arquitetura do modelo"
              ],
              [
                "Preço por milhão de tokens",
                "$0.05 — $60.00",
                "Custo combinado estimado por milhão de tokens de entrada e saída"
              ]
            ]
          }
        }
      ],
      "badge": "Testes de desempenho"
    },
    {
      "id": "model-limits",
      "title": "Limites e Cotas de API",
      "group": "models",
      "description": "Controle de taxa em dois níveis: proteja contas upstream com limites de RPM/TPM por credencial e regule clientes.",
      "subsections": [
        {
          "title": "Controle de Limites em Duas Camadas",
          "table": {
            "headers": [
              "Camada",
              "Alvo",
              "Parâmetros configuráveis",
              "Comportamento ao atingir o limite"
            ],
            "rows": [
              [
                "Camada do provedor",
                "Credencial do provedor",
                "Limite RPM, limite TPM e concorrência máxima",
                "Ignora a chave ocupada e usa a próxima chave válida disponível"
              ],
              [
                "Camada cliente do roteador",
                "Chave API do roteador",
                "RPM, TPM, cota total de requisições e expiração",
                "Retorna HTTP 429 (requisições demais) ao aplicativo cliente"
              ]
            ]
          }
        }
      ],
      "badge": "Cotas e RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Níveis de Raciocínio (CoT)",
      "group": "routing",
      "description": "Parâmetro universal reasoning_effort com tradução bidirecional entre OpenAI, Anthropic, Google Gemini e Groq.",
      "subsections": [
        {
          "title": "Exemplo de Parâmetro de Raciocínio",
          "code": {
            "title": "Requisição de raciocínio com cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Matriz de Tradução entre Provedores",
          "table": {
            "headers": [
              "Parâmetro padrão",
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
      "badge": "Esforço de raciocínio"
    },
    {
      "id": "direct-routing",
      "title": "Roteamento Direto (Direct)",
      "group": "routing",
      "description": "Roteamento direto ultrarrápido para um modelo específico com balanceamento round-robin e failover automático de chaves.",
      "subsections": [
        {
          "title": "Exemplo de Roteamento Direto",
          "code": {
            "title": "Requisições de roteamento direto",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Baixa latência"
    },
    {
      "id": "priority-fallback",
      "title": "Cadeias de Fallback e Prioridade",
      "group": "routing",
      "description": "Filas de alternância em vários níveis em erros 429 ou 5xx, com suporte a perfis aninhados e grupos de chaves.",
      "subsections": [
        {
          "title": "Mecânica do Fallback",
          "table": {
            "headers": [
              "Recurso",
              "Configuração",
              "Vantagem"
            ],
            "rows": [
              [
                "Ordem dos candidatos",
                "Lista ordenada (candidato 1 -> 2 -> 3)",
                "Tenta primeiro modelos econômicos antes de alternativas caras"
              ],
              [
                "Perfis aninhados",
                "candidate_type: 'profile'",
                "Permite compartilhar filas base, como route/standard dentro de route/premium"
              ],
              [
                "Grupos de credenciais",
                "credential_group: 'folder_name' or 'all'",
                "Restringe a alternativa às chaves da equipe ou usa todo o conjunto do provedor"
              ],
              [
                "Substituições",
                "temperature, context_length, reasoning",
                "Ajusta cada etapa alternativa independentemente da requisição"
              ]
            ]
          }
        }
      ],
      "badge": "Cadeias aninhadas"
    },
    {
      "id": "fusion",
      "title": "Fusão de Modelos (Ensembles)",
      "group": "routing",
      "description": "Execute múltiplos LLMs em paralelo e sintetize a resposta ideal usando um modelo Juiz com streaming de raciocínio em tempo real.",
      "subsections": [
        {
          "title": "Exemplo de Deliberação em Streaming",
          "code": {
            "title": "Fluxo de fusão SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Estratégias de Avaliação do Juiz",
          "table": {
            "headers": [
              "Estratégia",
              "ID",
              "Funcionamento"
            ],
            "rows": [
              [
                "Melhor de N",
                "best_of_n",
                "Compara todos os rascunhos e escolhe a resposta completa mais bem avaliada"
              ],
              [
                "Consenso",
                "consensus",
                "Sintetiza uma resposta unificada combinando os melhores pontos e resolvendo divergências"
              ],
              [
                "Crítica e reescrita",
                "critique_and_rewrite",
                "Analisa as fraquezas de cada rascunho e escreve uma resposta completa melhor"
              ]
            ]
          }
        }
      ],
      "badge": "Conjuntos de IA"
    },
    {
      "id": "jev-systemone",
      "title": "Motor de Decisões Jev (System One)",
      "group": "routing",
      "description": "Motor ultrarrápido de decisões System One para agentes autônomos, classificação, guardrails e avaliação estruturada com distribuições de probabilidade calibradas.",
      "subsections": [
        {
          "title": "Primitivas de Decisão e Rubricas",
          "table": {
            "headers": [
              "Primitiva",
              "Tipo",
              "Estrutura de saída",
              "Descrição e uso"
            ],
            "rows": [
              [
                "choice",
                "Categórico",
                "probabilities: {option: float}, choice: string",
                "Calcula probabilidades calibradas entre opções discretas, como intenção, prioridade e sentimento."
              ],
              [
                "score",
                "Numérico",
                "score: float, confidence: float",
                "Calcula uma pontuação em uma faixa definida, como risco 0.0-1.0 ou qualidade 1-5."
              ],
              [
                "noul",
                "Booleano",
                "value: bool, confidence: float",
                "Avalia uma afirmação booleana ou condição de segurança com sua confiança."
              ]
            ]
          }
        },
        {
          "title": "Especificação da API REST (POST /v1/systemone)",
          "code": {
            "title": "Requisição de decisão System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Execução Nativa vs Emulação Inteligente",
          "bullets": [
            "Roteamento nativo sem latência: Provedores especializados (drex.nace, experientiallabs, typesafe.ai) recebem requisições diretas com o menor tempo de resposta.",
            "Emulação estruturada universal: Quando um modelo convencional (ex: gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama) tem model_type='jev', o MyAIrouter gera automaticamente prompts JSON estruturados e valida as probabilidades.",
            "Compatibilidade transparente com Chat API: O endpoint POST /v1/chat/completions aceita cargas úteis Jev e retorna os dados de decisão correspondentes.",
            "Suporte a alias: POST /v1/systemone e POST /v1/decisions são intercambiáveis e oferecem a mesma funcionalidade."
          ]
        },
        {
          "title": "Estúdio no Playground e Predefinições Visuais",
          "bullets": [
            "Modo de estúdio dedicado: Aba '⚡ Jev (System One)' no console web (/playground) para testar modelos de decisão interativamente.",
            "Editor de contexto State: Forneça contextos completos (perfis de usuário, logs de auditoria, diffs de código, transações ou políticas).",
            "Construtor visual de perguntas: Adicione perguntas, selecione tipos de primitivas (choice, score, noul) e defina opções com validação em tempo real.",
            "4 predefinições integradas: Cenários prontos para escalonamento de suporte, moderação de conteúdo, revisão de código e risco de fraude.",
            "Gráficos e exportação de código: Gráficos de barras de probabilidade calibrada, medidores de confiança e exportação de código cURL, Python e Node.js."
          ]
        }
      ],
      "badge": "⚡ Decisões System One",
      "highlights": [
        "Motor de decisões System One: Classificação instantânea e avaliação por rubricas com probabilidades calibradas",
        "3 primitivas de decisão: Choice (distribuição categórica), Score (métrica quantitativa) e Noul (afirmação binária)",
        "Endpoints dedicados: POST /v1/systemone, POST /v1/decisions e compatibilidade transparente com POST /v1/chat/completions",
        "Roteamento nativo sem latência para provedores Jev + emulação JSON estruturada inteligente para qualquer LLM",
        "Estúdio interativo no Playground: contexto State, Visual Builder, 4 predefinições, gráficos de probabilidade e exportação de código"
      ]
    },
    {
      "id": "providers",
      "title": "Provedores Suportados e Modo Keyless",
      "group": "management",
      "description": "Integração nativa com mais de 12 provedores de LLM na nuvem e runtimes locais, com modo Keyless para instâncias do Ollama.",
      "subsections": [
        {
          "title": "Matriz de Recursos dos Provedores",
          "table": {
            "headers": [
              "Provedor",
              "ID",
              "URL base padrão",
              "Sem chave",
              "Transmissão contínua"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Ollama (local)",
                "ollama",
                "http://localhost:11434",
                "Sim",
                "Sim (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Não",
                "Sim (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Não",
                "Sim (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Configurando Ollama Local em Modo Keyless",
          "code": {
            "title": "Adicionar Ollama pela API ou interface",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Vários provedores",
      "highlights": [
        "Suporte total a OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Modo Keyless: conecte o Ollama local (http://localhost:11434) sem necessidade de chaves falsas",
        "Suporte a Base URL personalizada para vLLM, LM Studio e gateways corporativos",
        "Vinculação dedicada de proxy HTTP/SOCKS5 por credencial de provedor"
      ]
    },
    {
      "id": "credentials",
      "title": "Credenciais Upstream e Cofre de Chaves",
      "group": "management",
      "description": "Armazenamento criptografado de nível bancário para chaves API com verificações de integridade e organização em grupos.",
      "subsections": [
        {
          "title": "Disparando Verificação de Integridade",
          "code": {
            "title": "Endpoint de verificação de saúde",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Cofre criptografado",
      "highlights": [
        "Criptografia simétrica AES-128-CBC Fernet: chaves criptografadas antes da gravação",
        "Mascaramento de chaves: os segredos nunca são exibidos na interface (ex: sk-ant...7a9f)",
        "Verificações ativas de integridade: testes automáticos de conectividade e cotas",
        "Grupos de credenciais: organize chaves em pastas (Produção, Staging, Backup)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Chaves API do Router e Permissões",
      "group": "management",
      "description": "Emita, monitore e revogue tokens de clientes (sk-router-...) com limites individuais de taxa e listas de modelos permitidos.",
      "subsections": [
        {
          "title": "Parâmetros da Chave do Cliente",
          "table": {
            "headers": [
              "Campo",
              "Tipo",
              "Padrão",
              "Descrição"
            ],
            "rows": [
              [
                "name",
                "string",
                "Obrigatório",
                "Rótulo legível do cliente ou aplicativo"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (sem limite)",
                "Máximo de requisições HTTP por janela de 60 segundos"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (sem limite)",
                "Total máximo de tokens por janela de 60 segundos"
              ],
              [
                "allowed_models",
                "string[]",
                "null (todos os modelos)",
                "Lista de identificadores de modelos permitidos para inferência"
              ],
              [
                "expires_at",
                "String ISO",
                "null (nunca)",
                "Data UTC após a qual as requisições retornam HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Gestão de acesso",
      "highlights": [
        "Hash unidirecional SHA-256: chaves secretas nunca são salvas em texto simples no banco",
        "Limitação de taxa: controle granular de requisições por minuto (RPM) e tokens por minuto (TPM)",
        "Whitelist de modelos: restrinja chaves a modelos ou perfis de roteamento específicos",
        "Expiração automática: defina prazos de validade para acessos temporários de equipe"
      ]
    },
    {
      "id": "proxies",
      "title": "Gerenciamento de Proxies e Geo-Tagging",
      "group": "management",
      "description": "Roteie o tráfego upstream através de proxies HTTP e SOCKS5 autenticados com medição de latência e tags regionais.",
      "subsections": [
        {
          "title": "Exemplos de Formato de Proxy",
          "code": {
            "title": "Formatos URI de proxy suportados",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Tráfego de saída e geografia",
      "highlights": [
        "Suporte completo a protocolos: HTTP, HTTPS e SOCKS5 (socks5://user:pass@host:port)",
        "Tags de país: atribua códigos ISO (US, DE, SG, JP) para cumprir requisitos regionais",
        "Benchmarking de latência: teste de tempo de ida e volta (RTT) em tempo real",
        "Isolamento por credencial: associe proxies dedicados a chaves ou provedores específicos"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Backup Criptografado e Recuperação",
      "group": "system",
      "description": "Exporte ou importe provedores, suas credenciais e, opcionalmente, proxies em JSON criptografado.",
      "subsections": [
        {
          "title": "Exportando Backup via API",
          "code": {
            "title": "Endpoint de backup criptografado",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Recuperação de desastres",
      "highlights": [
        "Criptografia Fernet com chave derivada por PBKDF2-HMAC-SHA256 e salt aleatório de 16 bytes.",
        "O backup não inclui perfis de roteamento nem chaves de API do roteador.",
        "Confira a prévia da importação antes de mesclar os dados no servidor de destino.",
        "Sem dependência de fornecedor: migre facilmente entre instâncias VPS e contêineres Docker"
      ]
    },
    {
      "id": "analytics",
      "title": "Análise, Logs e Inspetor de Rastreamento",
      "group": "system",
      "description": "Telemetria de tráfego de ponta a ponta com contabilidade de tokens, estimativa de custos, gráficos de latência e inspeção Waterfall.",
      "subsections": [
        {
          "title": "Esquema da Entrada de Log",
          "table": {
            "headers": [
              "Campo",
              "Tipo",
              "Descrição"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Identificador único da requisição de inferência"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Hora UTC do recebimento da requisição"
              ],
              [
                "client_key_id",
                "string",
                "ID da chave API autorizadora, ou 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Parâmetro model original recebido do cliente"
              ],
              [
                "model_resolved",
                "string",
                "Identificador canônico do modelo e provedor que atendeu à requisição"
              ],
              [
                "status_code",
                "integer",
                "Status HTTP final retornado ao cliente, como 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Duração total da resposta em milissegundos"
              ],
              [
                "prompt_tokens",
                "integer",
                "Número de tokens das mensagens de entrada"
              ],
              [
                "completion_tokens",
                "integer",
                "Tokens da resposta, incluindo raciocínio"
              ],
              [
                "cost_usd",
                "float",
                "Custo calculado conforme as tarifas de tokens do provedor"
              ]
            ]
          }
        }
      ],
      "badge": "Observabilidade",
      "highlights": [
        "Contabilidade tripla de tokens: rastreamento independente de prompt, completion e raciocínio",
        "Inspetor Waterfall: detalhamento visual passo a passo de cada salto, timeout e tentativa de fallback",
        "Medidor de gastos: estimativa de custo em USD em tempo real com base nos preços dos provedores",
        "Logs de auditoria exportáveis: filtre e baixe registros por código de status, cliente ou data"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker e Isolamento de Falhas",
      "group": "system",
      "description": "Máquina de estados finitos que bloqueia tráfego para provedores com falhas, protegendo clientes contra timeouts em cascata.",
      "subsections": [
        {
          "title": "Ciclo de Vida do FSM",
          "table": {
            "headers": [
              "Transição",
              "Condição",
              "Ação realizada"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 falhas consecutivas (5xx / tempo limite)",
                "Abrir o circuito, marcar a credencial indisponível e iniciar espera de 30 s"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Termina a espera de 30 s",
                "Permitir uma requisição de teste para verificar o provedor"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Teste bem-sucedido com HTTP 200",
                "Zerar falhas e devolver a credencial ao conjunto ativo"
              ],
              [
                "HALF-OPEN -> OPEN",
                "O teste falha ou excede o tempo",
                "Reiniciar a espera de 30 s e manter a credencial isolada"
              ]
            ]
          }
        }
      ],
      "badge": "Motor de resiliência",
      "highlights": [
        "3 estados operacionais: CLOSED (saudável), OPEN (isolado, tráfego desviado), HALF-OPEN (testando recuperação)",
        "Condição de disparo: ativa-se após 5 erros 5xx consecutivos ou tempos limite de rede",
        "Período de resfriamento: mantém o tráfego afastado por 30 segundos antes de enviar um probe de teste",
        "Transparente para o cliente: o próximo candidato no Fallback assume sem erros visíveis"
      ]
    },
    {
      "id": "api-reference",
      "title": "Referência Completa de Endpoints da API",
      "group": "system",
      "description": "Índice abrangente de todos os endpoints REST públicos de inferência e administração do MyAIrouter.",
      "subsections": [
        {
          "title": "Tabela de Endpoints Públicos e Administrativos",
          "table": {
            "headers": [
              "Método",
              "Caminho",
              "Esquema de autenticação",
              "Finalidade"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Chat de texto e visão compatível com OpenAI, com streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Envie model e input em JSON. A resposta contém áudio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Envie model e file em um formulário multipart. A resposta padrão é JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Motor Jev System One: avalia estados com critérios discretos (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Alias do endpoint de avaliação /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Lista modelos ativos, aliases, rotas alternativas e júris de fusão"
              ],
              [
                "GET",
                "/api/tags",
                "Opcional / nenhuma",
                "Protocolo Ollama: lista modelos locais e roteados"
              ],
              [
                "POST",
                "/api/show",
                "Opcional / nenhuma",
                "Protocolo Ollama: inspeciona arquitetura, parâmetros e licença"
              ],
              [
                "GET",
                "/api/version",
                "Nenhum",
                "Protocolo Ollama: retorna a tag de versão compatível"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Sessão de administrador / token",
                "Lista credenciais criptografadas dos provedores com métricas de saúde"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Sessão de administrador / token",
                "Criar uma rota Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Sessão de administrador / token",
                "Criar um perfil Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Sessão de administrador / token",
                "Obtém volume de tokens, distribuição de latência e custos em tempo real"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Sessão de administrador / token",
                "Gera um arquivo JSON de backup criptografado e protegido por frase secreta"
              ]
            ]
          }
        },
        {
          "title": "Síntese de voz",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Transcrição de áudio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Referência REST",
      "highlights": [
        "Entrada OpenAI: /v1/chat/completions, /v1/models (compatibilidade direta com qualquer SDK)",
        "Decisões Jev System One: /v1/systemone, /v1/decisions (avaliação discreta e probabilidades calibradas)",
        "Protocolo Ollama: /api/tags, /api/show, /api/version",
        "Gerenciamento principal: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Sistema e integridade: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Códigos de Erro HTTP e Resolução de Problemas",
      "group": "system",
      "description": "Detalhamento dos códigos de status HTTP retornados pelo router, especificações do JSON de erro e passos para solução de problemas.",
      "subsections": [
        {
          "title": "Catálogo de Códigos de Status HTTP",
          "table": {
            "headers": [
              "Status",
              "Nome do erro",
              "Causa provável",
              "Solução"
            ],
            "rows": [
              [
                "400",
                "Requisição inválida",
                "Corpo JSON malformado ou tipo de parâmetro inválido",
                "Verifique a sintaxe JSON e os tipos conforme a especificação da API"
              ],
              [
                "401",
                "Não autenticado",
                "Chave API Bearer sk-router-... ausente ou inválida",
                "Gere uma chave API válida na interface administrativa e envie no cabeçalho Authorization"
              ],
              [
                "403",
                "Acesso proibido",
                "A chave existe, mas o modelo solicitado não é permitido",
                "Adicione o modelo a allowed_models nas configurações da chave cliente"
              ],
              [
                "404",
                "Não encontrado",
                "O identificador do modelo não existe no banco do roteador",
                "Verifique /v1/models ou crie um mapeamento de modelo ou rota alternativa"
              ],
              [
                "422",
                "Dados não processáveis",
                "A validação Pydantic dos campos falhou",
                "Veja os detalhes do erro para identificar o campo e o tipo incorretos"
              ],
              [
                "429",
                "Limite de requisições excedido",
                "O cliente excedeu a cota RPM ou TPM, ou o provedor retornou 429",
                "Reduza as requisições simultâneas ou aumente os limites RPM/TPM da chave"
              ],
              [
                "502",
                "Erro de gateway",
                "Todos os provedores candidatos falharam ou retornaram erros",
                "Verifique as chaves API, a rede e as configurações de proxy do roteador"
              ],
              [
                "504",
                "Tempo limite do gateway excedido",
                "O provedor excedeu o tempo limite",
                "Aumente o tempo limite ou configure uma rota alternativa para um provedor mais rápido (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Solução de problemas",
      "highlights": [
        "Esquema de erro padrão OpenAI: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Distinção clara: diferencia erros do cliente (4xx) de falhas nos provedores upstream (502/504)",
        "Diagnósticos acionáveis: mensagens específicas indicando se a falha foi cota, autenticação ou modelo",
        "Controle de taxa: respostas 429 fornecem orientações claras de espera para limites RPM e TPM"
      ]
    },
    {
      "id": "env-config",
      "title": "Variáveis de Ambiente e Implantação",
      "group": "system",
      "description": "Opções de configuração para hospedar o MyAIrouter em produção com Docker, PostgreSQL, systemd e configurações de segurança.",
      "subsections": [
        {
          "title": "Principais Variáveis de Ambiente",
          "table": {
            "headers": [
              "Variável",
              "Padrão",
              "Obrigatório",
              "Descrição"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(gerada na primeira execução)",
                "Recomendado",
                "Chave Base64 de 32 bytes para criptografar todos os segredos API com Fernet"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Não",
                "String de conexão assíncrona SQLAlchemy, como postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Não",
                "IP da interface onde o servidor HTTP escuta"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Não",
                "Porta TCP para tráfego de inferência e administração"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Não",
                "Nível de registro: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Não",
                "Espera padrão em segundos antes de usar outro provedor"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Não",
                "Origens permitidas para cabeçalhos CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Não",
                "URL do host para descobrir e rotear modelos Ollama locais"
              ]
            ]
          }
        },
        {
          "title": "Exemplo de Docker Compose para Produção",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Implantação",
      "highlights": [
        "ROUTER_MASTER_KEY: Chave base64 de 32 bytes crítica para criptografar credenciais em repouso",
        "DATABASE_URL: Mude do SQLite padrão para PostgreSQL para alta concorrência",
        "CORS_ORIGINS: Lista de origens permitidas separadas por vírgula para acesso seguro à web",
        "OLLAMA_BASE_URL: URL padrão para o serviço Ollama (padrão: http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Endpoints estendidos de API e administração",
      "group": "models",
      "description": "Novos endpoints de inferência, contabilização e administração do plano Sub2API. Operações não suportadas são rejeitadas explicitamente antes de chegar ao provedor.",
      "badge": "Endpoints estendidos de API e administração",
      "highlights": [
        "Novos endpoints de inferência, contabilização e administração do plano Sub2API. Operações não suportadas são rejeitadas explicitamente antes de chegar ao provedor.",
        "Endpoints estendidos de API e administração (1)",
        "Endpoints estendidos de API e administração (2)",
        "Endpoints estendidos de API e administração (3)"
      ],
      "subsections": [
        {
          "title": "Endpoints estendidos de API e administração",
          "table": {
            "headers": [
              "Endpoint",
              "Acesso",
              "Campos suportados",
              "Erros / observações"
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
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Descrição localizada detalhada das condições de resposta e limites"
              ]
            ]
          }
        },
        {
          "title": "Endpoints estendidos de API e administração",
          "table": {
            "headers": [
              "Endpoint",
              "Campos suportados",
              "Erros / observações"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Descrição localizada detalhada das condições de resposta e limites",
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "POST /api/admin/routes/preview",
                "Descrição localizada detalhada das condições de resposta e limites",
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Descrição localizada detalhada das condições de resposta e limites",
                "Descrição localizada detalhada das condições de resposta e limites"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Descrição localizada detalhada das condições de resposta e limites"
              ]
            ]
          }
        },
        {
          "title": "Endpoints estendidos de API e administração",
          "bullets": [
            "Novos endpoints de inferência, contabilização e administração do plano Sub2API. Operações não suportadas são rejeitadas explicitamente antes de chegar ao provedor.",
            "Endpoints estendidos de API e administração — Descrição localizada detalhada das condições de resposta e limites (1).",
            "Endpoints estendidos de API e administração — Descrição localizada detalhada das condições de resposta e limites (2).",
            "Endpoints estendidos de API e administração — Descrição localizada detalhada das condições de resposta e limites (3).",
            "Endpoints estendidos de API e administração — Descrição localizada detalhada das condições de resposta e limites (4)."
          ]
        }
      ]
    }
  ]
};
