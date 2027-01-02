import { examples } from "./examples";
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
      "description": "Escolha um modelo ou perfil de roteamento. A disponibilidade depende dos provedores e das permissões da chave de API.",
      "subsections": [
        {
          "title": "Comparação dos Modos de Roteamento",
          "table": {
            "headers": [
              "Modo",
              "model / API",
              "Destino"
            ],
            "rows": [
              [
                "Roteamento direto",
                "provider/model",
                "Modelo de um provedor"
              ],
              [
                "Alternativa priorizada",
                "route/*",
                "Cadeia ordenada de modelos e perfis"
              ],
              [
                "Fusão de Modelos",
                "fusion/*",
                "Conjunto de modelos e avaliador"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "Primitivas de decisão discretas"
              ],
              [
                "Roteador avaliador",
                "judge/*",
                "Um juiz seleciona um candidato antes da geração."
              ],
              [
                "Instrução salva",
                "prompt/*",
                "Aplica uma instrução salva ao destino configurado."
              ]
            ]
          }
        }
      ],
      "badge": "Arquitetura central",
      "highlights": [
        "Segurança avançada: criptografia AES-128-CBC Fernet usando ROUTER_MASTER_KEY"
      ]
    },
    {
      "id": "quickstart",
      "title": "Início Rápido",
      "group": "intro",
      "description": "Crie uma chave de API do roteador. Substitua <ROUTER_API_KEY> pela chave e <MODEL_ID> por um ID de GET /v1/models. A solicitação pode consumir a cota do provedor.",
      "subsections": [
        {
          "title": "1. Início rápido com cURL",
          "code": {
            "title": "Resposta de chat com cURL",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Cliente Python (fluxo contínuo)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Cliente OpenAI em TypeScript",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "ID do modelo",
                "openai/gpt-oss-20b",
                "Use o ID completo de /v1/models para escolher um provedor. Um ID curto pode corresponder a vários provedores."
              ],
              [
                "Com provedor explícito",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "Roteador avaliador",
                "judge/<slug>",
                "Um juiz seleciona um candidato antes da geração."
              ],
              [
                "Instrução salva",
                "prompt/<slug>",
                "Aplica uma instrução salva ao destino configurado."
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
      "badge": "Endereçamento"
    },
    {
      "id": "ollama",
      "title": "Compatibilidade com Ollama API",
      "group": "models",
      "description": "Liste e inspecione modelos pelos endpoints compatíveis com Ollama. Para inferência, use a API compatível com OpenAI.",
      "subsections": [
        {
          "title": "cURL · Chave do roteador ou sessão de administrador",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "Classificações e Benchmarks",
      "group": "models",
      "description": "As pontuações e os preços dependem dos dados disponíveis. Um valor ausente não significa zero.",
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
                "Índice de qualidade",
                "intelligence_index",
                "Índice composto de programação, matemática, raciocínio e seguimento de instruções"
              ],
              [
                "Velocidade de saída",
                "speed_tokens_per_sec",
                "Velocidade mediana de geração contínua em tarefas reais"
              ],
              [
                "Janela de contexto",
                "context_length",
                "Contexto de entrada máximo suportado pela arquitetura do modelo"
              ],
              [
                "Preço por milhão de tokens",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "Quando o adaptador exige um orçamento de tokens, o roteador calcula o valor com base em reasoning_effort. O suporte varia por modelo.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "Requisição de raciocínio com cURL",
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
      "badge": "Esforço de raciocínio"
    },
    {
      "id": "direct-routing",
      "title": "Roteamento Direto (Direct)",
      "group": "routing",
      "description": "Use o ID completo de /v1/models para escolher um provedor. Um ID curto pode corresponder a vários provedores.",
      "subsections": [
        {
          "title": "Exemplo de Roteamento Direto",
          "code": {
            "title": "Requisições de roteamento direto",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "Adaptive escolhe o perfil menos ocupado dentro da mesma prioridade."
              ],
              [
                "Perfis aninhados",
                "candidate_type=\"profile\", target_profile_id",
                "Permite compartilhar filas base, como route/standard dentro de route/premium"
              ],
              [
                "Grupos de credenciais",
                "credential_group=\"team\"",
                "Restringe a alternativa às chaves da equipe ou usa todo o conjunto do provedor"
              ],
              [
                "Substituições",
                "temperature, thinking_effort",
                "Ajusta cada etapa alternativa independentemente da requisição"
              ]
            ]
          },
          "description": "Estratégias de roteamento (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "Cadeias aninhadas"
    },
    {
      "id": "fusion",
      "title": "Fusão de Modelos (Ensembles)",
      "group": "routing",
      "description": "O juiz combina ou escolhe respostas. Uma solicitação pode gerar várias chamadas a provedores.",
      "subsections": [
        {
          "title": "Exemplo de Deliberação em Streaming",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "Fusão de Modelos",
                "synthesize",
                "O juiz combina ou escolhe respostas. Uma solicitação pode gerar várias chamadas a provedores."
              ],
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
      "description": "Envie state e um objeto questions com os IDs das perguntas como chaves. Leia os resultados em answers com os mesmos IDs. A execução pode ser nativa ou emulada.",
      "subsections": [
        {
          "title": "Primitivas de Decisão e Rubricas",
          "table": {
            "headers": [
              "Primitiva",
              "Tipo",
              "Estrutura de saída"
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
          "title": "Especificação da API REST (POST /v1/systemone)",
          "code": {
            "title": "Requisição de decisão System One",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Estúdio no Playground e Predefinições Visuais",
          "bullets": [
            "Editor de contexto State: Forneça contextos completos (perfis de usuário, logs de auditoria, diffs de código, transações ou políticas).",
            "Construtor visual de perguntas: Adicione perguntas, selecione tipos de primitivas (choice, score, noul) e defina opções com validação em tempo real."
          ]
        }
      ],
      "badge": "⚡ Decisões System One",
      "highlights": [
        "3 primitivas de decisão: Choice (distribuição categórica), Score (métrica quantitativa) e Noul (afirmação binária)"
      ]
    },
    {
      "id": "providers",
      "title": "Provedores Suportados e Modo Keyless",
      "group": "management",
      "description": "Suporte a Base URL personalizada para vLLM, LM Studio e gateways corporativos",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "Não",
                "Sim (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "Provedores",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "Vários provedores",
      "highlights": [
        "Modo Keyless: conecte o Ollama local (http://localhost:11434) sem necessidade de chaves falsas",
        "Vinculação dedicada de proxy HTTP/SOCKS5 por credencial de provedor"
      ]
    },
    {
      "id": "credentials",
      "title": "Credenciais Upstream e Cofre de Chaves",
      "group": "management",
      "description": "As credenciais são criptografadas com ROUTER_MASTER_KEY. Um teste de perfil pode enviar uma solicitação ao provedor.",
      "subsections": [
        {
          "title": "Credenciais",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "A verificação do perfil remove apenas INVALID; limites de taxa permanecem."
          ]
        }
      ],
      "badge": "Cofre criptografado",
      "highlights": [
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
                "[\"*\"]",
                "Lista de identificadores de modelos permitidos para inferência"
              ],
              [
                "expiration_date",
                "String ISO",
                "null (nunca)",
                "Data UTC após a qual as requisições retornam HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "Alternativa priorizada"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "Fusão de Modelos"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "Roteador avaliador"
              ]
            ]
          }
        }
      ],
      "badge": "Gestão de acesso",
      "highlights": [
        "Limitação de taxa: controle granular de requisições por minuto (RPM) e tokens por minuto (TPM)",
        "Expiração automática: defina prazos de validade para acessos temporários de equipe"
      ]
    },
    {
      "id": "proxies",
      "title": "Gerenciamento de Proxies e Geo-Tagging",
      "group": "management",
      "description": "Vinculação dedicada de proxy HTTP/SOCKS5 por credencial de provedor",
      "subsections": [
        {
          "title": "Exemplos de Formato de Proxy",
          "code": {
            "title": "Formatos URI de proxy suportados",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "Tráfego de saída e geografia",
      "highlights": [
        "Suporte completo a protocolos: HTTP, HTTPS e SOCKS5 (socks5://user:pass@host:port)",
        "Tags de país: atribua códigos ISO (US, DE, SG, JP) para cumprir requisitos regionais"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "Recuperação de desastres",
      "highlights": [
        "Criptografia Fernet com chave derivada por PBKDF2-HMAC-SHA256 e salt aleatório de 16 bytes.",
        "O backup não inclui perfis de roteamento nem chaves de API do roteador.",
        "Confira a prévia da importação antes de mesclar os dados no servidor de destino."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "Análise",
      "description": "Na análise, filtre por provedor, modelo e modo de transmissão. Abra os registros filtrados para examinar cada tentativa.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "Confira erros e uso no console. Estimativas não são faturas; o registro de conteúdo fica desativado por padrão.",
          "table": {
            "headers": [
              "Campo",
              "Significado"
            ],
            "rows": [
              [
                "request_id",
                "ID da solicitação"
              ],
              [
                "requested_model",
                "Modelo solicitado"
              ],
              [
                "status",
                "Estado do resultado"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "Latência em milissegundos"
              ],
              [
                "input_tokens + output_tokens",
                "Total de tokens"
              ],
              [
                "estimated_cost_usd",
                "Custo estimado em USD"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "Disjuntor",
      "description": "A disponibilidade depende dos limites da credencial, modelo, projeto e proxy.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "Após a espera é possível tentar novamente; o sucesso restaura o estado normal. Padrão: 3 erros recuperáveis e 60 segundos.",
          "table": {
            "headers": [
              "Estado",
              "Significado"
            ],
            "rows": [
              [
                "HEALTHY",
                "Disponível após solicitações bem-sucedidas"
              ],
              [
                "DEGRADED",
                "Erros detectados"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "Espera temporária ou limite de taxa"
              ],
              [
                "INVALID",
                "Falha de autenticação; corrija as credenciais"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "Referência da API",
      "group": "system",
      "description": "Acesse /openapi.json neste servidor para consultar o esquema HTTP completo.",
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
                "Chave do roteador ou sessão de administrador",
                "Chat de texto e visão compatível com OpenAI, com streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Chave do roteador ou sessão de administrador",
                "Envie model e input em JSON. A resposta contém áudio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Chave do roteador ou sessão de administrador",
                "Envie model e file em um formulário multipart. A resposta padrão é JSON."
              ],
              [
                "POST",
                "/v1/systemone",
                "Chave do roteador ou sessão de administrador",
                "Motor Jev System One: avalia estados com critérios discretos (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Chave do roteador ou sessão de administrador",
                "Alias do endpoint de avaliação /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Chave do roteador ou sessão de administrador",
                "Lista modelos ativos, aliases, rotas alternativas e júris de fusão"
              ],
              [
                "POST",
                "/v1/messages",
                "Chave do roteador ou sessão de administrador",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "Chave do roteador ou sessão de administrador",
                "Entrada inválida ou modelo não suportado: 400; vetores não são registrados."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "Chave do roteador ou sessão de administrador",
                "Retorna uma estimativa de input_tokens sem chamar o provedor."
              ],
              [
                "GET",
                "/v1/usage",
                "Chave do roteador obrigatória",
                "Somente totais desta chave; fuso horário obrigatório, máximo de 366 dias."
              ],
              [
                "POST",
                "/v1/responses",
                "Chave do roteador ou sessão de administrador",
                "Opções com estado são rejeitadas; reenvie toda a entrada."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Chave Bearer do roteador obrigatória",
                "Chave inválida encerra com 4401; desconexão não repete a geração."
              ],
              [
                "GET / POST",
                "/api/tags",
                "Chave do roteador ou sessão de administrador",
                "Retorna todos os modelos ativos e perfis de rota como tags Ollama"
              ],
              [
                "POST",
                "/api/show",
                "Chave do roteador ou sessão de administrador",
                "Retorna parâmetros detalhados do modelo, informações do template e tamanho do contexto"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "Nenhum",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "Síntese de voz",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "Transcrição de áudio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "Referência REST",
      "highlights": [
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
                "503",
                "Serviço indisponível",
                "Nenhum candidato disponível",
                "Confira a disponibilidade dos perfis e tente novamente após a pausa."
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
        "Diagnósticos acionáveis: mensagens específicas indicando se a falha foi cota, autenticação ou modelo"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "Ambiente",
      "description": "Configure .env na raiz do projeto e proteja os segredos.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "Variável",
              "Finalidade"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "Chave de criptografia; mantenha uma cópia"
              ],
              [
                "ADMIN_PASSWORD",
                "Senha do administrador (mínimo de 12 caracteres)"
              ],
              [
                "JWT_SECRET",
                "Segredo JWT (mínimo de 32 caracteres)"
              ],
              [
                "FINGERPRINT_SALT",
                "Salt único de impressões digitais (mínimo de 16 caracteres)"
              ],
              [
                "DATABASE_URL",
                "URL do banco; caminhos SQLite relativos dependem do diretório de trabalho"
              ],
              [
                "COOKIE_SECURE",
                "Cookies seguros; false somente para HTTP local"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Endpoints estendidos",
      "group": "system",
      "description": "Inferência, uso e diagnóstico administrativo.",
      "subsections": [
        {
          "title": "Inferência",
          "table": {
            "headers": [
              "Endpoint",
              "Autenticação",
              "Campos",
              "Notas"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Chave do roteador ou sessão de administrador",
                "model, input, encoding_format=float, dimensions, user",
                "Entrada inválida ou modelo não suportado: 400; vetores não são registrados."
              ],
              [
                "POST /v1/messages/count_tokens",
                "Chave do roteador ou sessão de administrador",
                "model, max_tokens, messages, system, tools",
                "Retorna uma estimativa de input_tokens sem chamar o provedor."
              ],
              [
                "GET /v1/usage",
                "Chave do roteador obrigatória",
                "start, end (ISO-8601)",
                "Somente totais desta chave; fuso horário obrigatório, máximo de 366 dias."
              ],
              [
                "POST /v1/responses",
                "Chave do roteador ou sessão de administrador",
                "model, input, tools, store=false, stream",
                "Opções com estado são rejeitadas; reenvie toda a entrada."
              ],
              [
                "WebSocket /v1/responses",
                "Chave Bearer do roteador obrigatória",
                "ResponsesRequest, response.cancel",
                "Chave inválida encerra com 4401; desconexão não repete a geração."
              ]
            ]
          }
        },
        {
          "title": "Diagnóstico administrativo",
          "table": {
            "headers": [
              "Endpoint",
              "Finalidade",
              "Efeito"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Verificar recursos de um perfil",
                "Consome cota do provedor; não altera acesso ao modelo"
              ],
              [
                "POST /api/admin/routes/preview",
                "Visualizar candidatos e motivos de exclusão",
                "Retrato somente de leitura; sem chamadas ou reservas"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Saúde dos provedores e TTFT",
                "Lê apenas logs armazenados"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Períodos de espera do proxy",
                "Visualização somente de leitura"
              ]
            ]
          }
        },
        {
          "title": "Roteamento",
          "bullets": [
            "A verificação do perfil remove apenas INVALID; limites de taxa permanecem.",
            "Limites ativos do circuit breaker persistem após reinicialização.",
            "Adaptive escolhe o perfil menos ocupado dentro da mesma prioridade.",
            "A afinidade por prompt_cache_key não ignora a disponibilidade.",
            "A fila é opcional; MYAIROUTER_ADMISSION_QUEUE_SECONDS é 0 por padrão."
          ]
        }
      ]
    }
  ]
};
