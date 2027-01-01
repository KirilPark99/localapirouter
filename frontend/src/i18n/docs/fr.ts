import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const fr: DocContent = {
  "ui": {
    "searchPlaceholder": "Rechercher dans la documentation (ex. Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Aucune section correspondante trouvée.",
    "prevSection": "Section précédente",
    "nextSection": "Section suivante",
    "copied": "Copié !",
    "copy": "Copier le code",
    "endpoints": "Points de terminaison",
    "tocTitle": "Sommaire"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Présentation du système",
      "group": "intro",
      "description": "Passerelle LLM auto-hébergée universelle avec moteurs Direct, Repli prioritaire, Fusion et décisions Jev System One, mutualisation de clés et compatibilité Ollama.",
      "subsections": [
        {
          "title": "Comparaison des modes de routage",
          "table": {
            "headers": [
              "Mode",
              "Préfixe d’identifiant",
              "Cible",
              "Stratégie",
              "Latence"
            ],
            "rows": [
              [
                "Routage direct",
                "sans préfixe ou provider/",
                "Modèle d’un fournisseur",
                "Rotation entre identifiants valides",
                "Minimale (un saut)"
              ],
              [
                "Secours prioritaire",
                "route/*",
                "Chaîne ordonnée de modèles et profils",
                "Essaie le candidat suivant en cas d’erreur 429 / 5xx",
                "Rapide au premier essai, résilient en cas d’échec"
              ],
              [
                "Fusion de modèles",
                "fusion/*",
                "Ensemble de modèles et arbitre",
                "Exécution parallèle avec synthèse consensuelle",
                "Plus élevée (modèles et délibération)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Primitives de décision discrètes",
                "Évaluation rapide des critères et choix avec probabilités calibrées",
                "Très faible / instantané"
              ]
            ]
          }
        }
      ],
      "badge": "Architecture centrale",
      "highlights": [
        "4 moteurs de routage : Direct, Repli prioritaire (imbriqué), Fusion de modèles et Décisions Jev System One",
        "Compatibilité directe avec l'API OpenAI (/v1/chat/completions) et Ollama (/api/tags)",
        "Sécurité renforcée : chiffrement AES-128-CBC Fernet via ROUTER_MASTER_KEY",
        "Disjoncteur automatique (Circuit Breaker) avec auto-guérison et liaison proxy"
      ]
    },
    {
      "id": "quickstart",
      "title": "Démarrage rapide",
      "group": "intro",
      "description": "Connectez n'importe quelle bibliothèque OpenAI, cURL ou client Ollama à MyAIrouter en quelques secondes.",
      "subsections": [
        {
          "title": "1. Appel rapide avec cURL",
          "code": {
            "title": "Réponse de chat avec cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. SDK Python OpenAI",
          "code": {
            "title": "Client Python (diffusion continue)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Client OpenAI en TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Installation en 2 minutes"
    },
    {
      "id": "models",
      "title": "Adressage et résolution des modèles",
      "group": "models",
      "description": "Adressage flexible à plusieurs niveaux : slugs canoniques, identifiants qualifiés par fournisseur, routes de repli et jurys de fusion.",
      "subsections": [
        {
          "title": "Hiérarchie d'adressage",
          "table": {
            "headers": [
              "Type d’adressage",
              "Exemple de requête",
              "Comportement du routage"
            ],
            "rows": [
              [
                "Identifiant canonique",
                "gemini-2.5-flash",
                "Sélectionne le fournisseur prioritaire disposant d’identifiants valides"
              ],
              [
                "Qualifié par fournisseur",
                "openrouter/meta-llama/llama-3.3-70b",
                "Impose l’exécution par le fournisseur indiqué"
              ],
              [
                "Profil de routage",
                "route/coding-fallback",
                "Exécute une chaîne de secours priorisée à plusieurs niveaux en cas d’erreur 429/5xx"
              ],
              [
                "Profil de fusion",
                "fusion/code-jury",
                "Exécution parallèle de modèles avec synthèse par un modèle arbitre"
              ]
            ]
          }
        },
        {
          "title": "Types de modèles : Compatible OpenAI vs ⚡ Jev (System One)",
          "description": "MyAIrouter permet de configurer le mode d'exécution de chaque modèle du catalogue : compatible OpenAI par défaut ou moteur de décision rapide Jev System One.",
          "bullets": [
            "Type par défaut ('openai') : Génération de texte standard, jetons de raisonnement et streaming (OpenAI, Gemini, Anthropic, Ollama, etc.).",
            "Mode Jev ('jev') : Évaluation rapide de décisions System One selon des rubriques discrètes (choice, score, noul) avec probabilités calibrées.",
            "Exécution native vs Émulation : Les fournisseurs natifs (drex.nace, experientiallabs) reçoivent des requêtes directes sans surcoût ; les LLM généraux (GPT, Claude, Gemini, Groq) sont émulés via JSON structuré.",
            "Gestion du catalogue : Filtres rapides ('All Types', 'OpenAI', '⚡ Jev'), édition unitaire et mise à jour groupée ('Set Model Type') dans l'interface.",
            "Support API : Le champ model_type ('openai' | 'jev') est retourné par GET /v1/models et GET /v1/models/{id}."
          ]
        }
      ],
      "badge": "Adressage"
    },
    {
      "id": "ollama",
      "title": "Compatibilité API Ollama",
      "group": "models",
      "description": "Listez et inspectez les modèles via les endpoints compatibles Ollama. Pour l’inférence, utilisez l’API compatible OpenAI.",
      "subsections": [
        {
          "title": "Intégration Ollama CLI",
          "code": {
            "title": "Bash / terminal",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Points de terminaison Ollama pris en charge",
          "table": {
            "headers": [
              "Point de terminaison",
              "Méthode",
              "Description"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Renvoie tous les modèles actifs et profils de routage au format des tags Ollama"
              ],
              [
                "/api/show",
                "POST",
                "Renvoie les paramètres détaillés du modèle, son modèle de prompt et sa longueur de contexte"
              ],
              [
                "/api/version",
                "GET",
                "Renvoie la version de compatibilité de la passerelle"
              ]
            ]
          }
        }
      ],
      "badge": "Compatibilité directe Ollama"
    },
    {
      "id": "intelligence-ratings",
      "title": "Notes et bancs d'essai",
      "group": "models",
      "description": "Métriques intégrées d'Artificial Analysis : Indice de qualité (0-100), vitesse de génération, tarification et contexte.",
      "subsections": [
        {
          "title": "Indicateurs d'évaluation",
          "table": {
            "headers": [
              "Métrique",
              "Plage",
              "Signification"
            ],
            "rows": [
              [
                "Indice de qualité",
                "0 — 100",
                "Indice composite basé sur le code, les mathématiques, le raisonnement et le suivi des consignes"
              ],
              [
                "Vitesse de sortie",
                "10 — 300+ tok/s",
                "Vitesse médiane de génération en continu sur des charges réelles"
              ],
              [
                "Fenêtre de contexte",
                "4K — 2M+ jetons",
                "Contexte d’entrée maximal pris en charge par l’architecture du modèle"
              ],
              [
                "Tarif par million de jetons",
                "$0.05 — $60.00",
                "Coût combiné estimé par million de jetons d’entrée et de sortie"
              ]
            ]
          }
        }
      ],
      "badge": "Tests de performance"
    },
    {
      "id": "model-limits",
      "title": "Limites et quotas d'API",
      "group": "models",
      "description": "Limitation de débit à deux niveaux : protégez les comptes amont via des limites RPM/TPM par clé et gérez les quotas clients.",
      "subsections": [
        {
          "title": "Contrôle des limites à double niveau",
          "table": {
            "headers": [
              "Couche",
              "Objet ciblé",
              "Paramètres configurables",
              "Comportement à la limite"
            ],
            "rows": [
              [
                "Couche fournisseur",
                "Identifiant du fournisseur",
                "Limite RPM, limite TPM, concurrence maximale",
                "Ignore la clé occupée et utilise la prochaine clé disponible et valide"
              ],
              [
                "Couche cliente du routeur",
                "Clé API du routeur",
                "RPM, TPM, quota total de requêtes, expiration",
                "Renvoie HTTP 429 (trop de requêtes) à l’application cliente"
              ]
            ]
          }
        }
      ],
      "badge": "Quotas et RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Niveaux de raisonnement (CoT)",
      "group": "routing",
      "description": "Paramètre universel reasoning_effort avec conversion transparente entre OpenAI, Anthropic, Google Gemini et Groq.",
      "subsections": [
        {
          "title": "Exemple de paramètre de raisonnement",
          "code": {
            "title": "Requête de raisonnement avec cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Matrice de conversion des fournisseurs",
          "table": {
            "headers": [
              "Paramètre standard",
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
      "badge": "Effort de raisonnement"
    },
    {
      "id": "direct-routing",
      "title": "Moteur de routage direct",
      "group": "routing",
      "description": "Routage direct ultra-rapide vers un modèle spécifique avec équilibrage round-robin et basculement automatique de clé.",
      "subsections": [
        {
          "title": "Exemple d'appel direct",
          "code": {
            "title": "Requêtes de routage direct",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Faible latence"
    },
    {
      "id": "priority-fallback",
      "title": "Chaînes de repli prioritaire",
      "group": "routing",
      "description": "Files d'attente multi-niveaux en cas de quota 429 ou d'erreur 5xx, avec profils imbriqués et groupes de clés.",
      "subsections": [
        {
          "title": "Mécanisme de basculement",
          "table": {
            "headers": [
              "Fonctionnalité",
              "Configuration",
              "Avantage"
            ],
            "rows": [
              [
                "Ordre des candidats",
                "Liste ordonnée (candidat 1 -> 2 -> 3)",
                "Essaie les modèles principaux économiques avant les solutions de secours coûteuses"
              ],
              [
                "Profils imbriqués",
                "candidate_type: 'profile'",
                "Permet de partager des files de base, par exemple route/standard dans route/premium"
              ],
              [
                "Groupes d’identifiants",
                "credential_group: 'folder_name' or 'all'",
                "Limite un candidat aux clés de l’équipe ou utilise tout le pool du fournisseur"
              ],
              [
                "Remplacements",
                "temperature, context_length, reasoning",
                "Ajuste chaque étape de secours indépendamment de la requête"
              ]
            ]
          }
        }
      ],
      "badge": "Chaînes imbriquées"
    },
    {
      "id": "fusion",
      "title": "Fusion de modèles (Ensembles IA)",
      "group": "routing",
      "description": "Exécutez plusieurs LLM en parallèle et synthétisez la réponse optimale grâce à un modèle Juge avec streaming des réflexions.",
      "subsections": [
        {
          "title": "Exemple de délibération en streaming",
          "code": {
            "title": "Flux de fusion SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Stratégies d'arbitrage du Juge",
          "table": {
            "headers": [
              "Stratégie",
              "ID",
              "Fonctionnement"
            ],
            "rows": [
              [
                "Meilleur parmi N",
                "best_of_n",
                "Compare tous les brouillons et choisit la réponse complète la mieux notée"
              ],
              [
                "Consensus",
                "consensus",
                "Synthétise une réponse unifiée en combinant les meilleurs points et en résolvant les divergences"
              ],
              [
                "Critique et réécriture",
                "critique_and_rewrite",
                "Critique les faiblesses de chaque brouillon et rédige une meilleure réponse complète"
              ]
            ]
          }
        }
      ],
      "badge": "Ensembles d’IA"
    },
    {
      "id": "jev-systemone",
      "title": "Moteur de décisions Jev (System One)",
      "group": "routing",
      "description": "Moteur de décisions System One ultra-rapide pour agents autonomes, classification, garde-fous et évaluation structurée avec probabilités calibrées.",
      "subsections": [
        {
          "title": "Primitives de décision et grilles",
          "table": {
            "headers": [
              "Primitive",
              "Type",
              "Structure de sortie",
              "Description et utilisation"
            ],
            "rows": [
              [
                "choice",
                "Catégoriel",
                "probabilities: {option: float}, choice: string",
                "Calcule des probabilités calibrées entre options discrètes, par exemple pour l’intention, la priorité et le sentiment."
              ],
              [
                "score",
                "Numérique",
                "score: float, confidence: float",
                "Calcule un score dans une plage définie, par exemple risque 0.0-1.0 ou qualité 1-5."
              ],
              [
                "noul",
                "Booléen",
                "value: bool, confidence: float",
                "Évalue une assertion booléenne stricte ou une condition de sécurité avec un niveau de confiance."
              ]
            ]
          }
        },
        {
          "title": "Spécification de l'API REST (POST /v1/systemone)",
          "code": {
            "title": "Requête de décision System One",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Exécution native vs Émulation intelligente",
          "bullets": [
            "Routage natif sans délai : Les fournisseurs spécialisés (drex.nace, experientiallabs, typesafe.ai) reçoivent les requêtes directes System One sans surcoût de latence.",
            "Émulation JSON structurée universelle : Si un modèle généraliste (ex. gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama) est configuré avec model_type='jev', MyAIrouter génère un prompt JSON strict et normalise la réponse.",
            "Compatibilité transparente avec Chat API : Le point de terminaison POST /v1/chat/completions accepte les charges utiles Jev et renvoie la structure de décision standard.",
            "Prise en charge d'alias : POST /v1/systemone et POST /v1/decisions sont totalement interchangeables."
          ]
        },
        {
          "title": "Studio Playground et préréglages visuels",
          "bullets": [
            "Mode studio dédié : Onglet '⚡ Jev (System One)' dans la console (/playground) pour tester interactivement les modèles de décision.",
            "Éditeur de contexte State : Renseignez le contexte à évaluer (profil client, logs d'audit, diffs de code, transactions bancaires, politiques de sécurité).",
            "Générateur visuel de questions : Ajoutez des questions, sélectionnez les types (choice, score, noul) et définissez les options avec bascule en JSON brut.",
            "4 préréglages prêts à l'emploi : Modèles pour l'escalade du support, la modération de contenu, la revue de code PR et le risque de fraude financière.",
            "Graphiques et export de code : Diagrammes de probabilité calibrés, jauges de confiance et export de code pour cURL, Python et Node.js."
          ]
        }
      ],
      "badge": "⚡ Décisions System One",
      "highlights": [
        "Moteur de décisions System One : Classification instantanée et évaluation selon des grilles avec probabilités calibrées",
        "3 primitives de décision : Choice (distribution catégorielle), Score (note quantitative) et Noul (assertion binaire)",
        "Points de terminaison dédiés : POST /v1/systemone, POST /v1/decisions et compatibilité transparente avec POST /v1/chat/completions",
        "Routage natif sans délai pour les fournisseurs Jev + émulation JSON structurée intelligente pour tout LLM",
        "Studio interactif dans Playground : contexte State, Visual Builder, 4 préréglages, graphiques de probabilité et export de code"
      ]
    },
    {
      "id": "providers",
      "title": "Fournisseurs pris en charge et mode sans clé",
      "group": "management",
      "description": "Intégration native avec plus de 12 fournisseurs de LLM cloud et moteurs locaux, avec mode sans clé pour les instances Ollama.",
      "subsections": [
        {
          "title": "Matrice des capacités des fournisseurs",
          "table": {
            "headers": [
              "Fournisseur",
              "ID",
              "URL de base par défaut",
              "Sans clé",
              "Diffusion en continu"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Ollama (local)",
                "ollama",
                "http://localhost:11434",
                "Oui",
                "Oui (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Non",
                "Oui (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Non",
                "Oui (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Configuration d'Ollama local sans clé",
          "code": {
            "title": "Ajouter Ollama par API ou interface",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Plusieurs fournisseurs",
      "highlights": [
        "Prise en charge d'OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Mode sans clé : connectez Ollama local (http://localhost:11434) sans fausses clés API",
        "URL de base personnalisée pour vLLM, LM Studio et passerelles d'entreprise compatibles OpenAI",
        "Liaison de proxy HTTP/SOCKS5 dédiée par identifiant de fournisseur"
      ]
    },
    {
      "id": "credentials",
      "title": "Identifiants amont et coffre-fort de clés",
      "group": "management",
      "description": "Stockage chiffré de niveau bancaire pour les clés API des fournisseurs, avec vérification de santé et balisage par groupe.",
      "subsections": [
        {
          "title": "Vérification manuelle des identifiants",
          "code": {
            "title": "Point de contrôle de santé",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Coffre chiffré",
      "highlights": [
        "Chiffrement symétrique AES-128-CBC Fernet : clés chiffrées avant insertion SQLite",
        "Masquage des clés : les secrets ne sont jamais exposés dans l'interface (ex. sk-ant...7a9f)",
        "Contrôles de santé proactifs : tests de connectivité réguliers auprès des fournisseurs",
        "Groupes d'identifiants : organisez les clés en dossiers logiques (Prod, Staging, Backup)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Clés API du routeur et autorisations",
      "group": "management",
      "description": "Émettez, surveillez et révoquez des jetons clients (sk-router-...) avec limites de débit par clé et listes blanches de modèles.",
      "subsections": [
        {
          "title": "Paramètres des clés clientes",
          "table": {
            "headers": [
              "Champ",
              "Type",
              "Par défaut",
              "Description"
            ],
            "rows": [
              [
                "name",
                "string",
                "Obligatoire",
                "Libellé lisible du client ou de l’application"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (illimité)",
                "Nombre maximal de requêtes HTTP par fenêtre de 60 secondes"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (illimité)",
                "Nombre total maximal de jetons par fenêtre de 60 secondes"
              ],
              [
                "allowed_models",
                "string[]",
                "null (tous les modèles)",
                "Tableau des identifiants de modèles autorisés pour l’inférence"
              ],
              [
                "expires_at",
                "Chaîne ISO",
                "null (jamais)",
                "Date UTC après laquelle les requêtes renvoient HTTP 401"
              ]
            ]
          }
        }
      ],
      "badge": "Gestion des accès",
      "highlights": [
        "Hachage SHA-256 unidirectionnel : les clés secrètes ne sont jamais enregistrées en clair",
        "Limites de débit : contrôle précis des requêtes par minute (RPM) et tokens par minute (TPM)",
        "Liste blanche de modèles : restreignez l'accès à des modèles ou profils spécifiques",
        "Expiration automatique : définissez des dates de fin de validité pour les accès temporaires"
      ]
    },
    {
      "id": "proxies",
      "title": "Gestion des proxys et étiquetage géographique",
      "group": "management",
      "description": "Acheminez le trafic amont via des proxys HTTP et SOCKS5 avec authentification, suivi de latence et drapeaux géographiques.",
      "subsections": [
        {
          "title": "Exemples de format de proxy",
          "code": {
            "title": "Formats URI de proxy pris en charge",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Trafic sortant et géographie",
      "highlights": [
        "Prise en charge complète : HTTP, HTTPS et SOCKS5 (socks5://user:pass@host:port)",
        "Drapeaux géographiques : associez des codes ISO (US, DE, SG, JP) pour contourner les blocages",
        "Mesure de latence : test du temps d'aller-retour (RTT) en temps réel à chaque vérification",
        "Isolation par identifiant : assignez un proxy dédié à une clé ou un fournisseur spécifique"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Sauvegarde chiffrée et reprise après sinistre",
      "group": "system",
      "description": "Exportez ou importez les fournisseurs, leurs identifiants et, au besoin, les proxys en JSON chiffré.",
      "subsections": [
        {
          "title": "Exporter la sauvegarde via API",
          "code": {
            "title": "Point de sauvegarde chiffrée",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Reprise après sinistre",
      "highlights": [
        "Chiffrement Fernet avec une clé dérivée par PBKDF2-HMAC-SHA256 et un sel aléatoire de 16 octets.",
        "La sauvegarde ne contient ni les profils de routage ni les clés API du routeur.",
        "Prévisualisez l’importation avant de fusionner les données sur le serveur cible.",
        "Zéro dépendance : migration facile entre serveurs VPS, conteneurs Docker ou régions cloud"
      ]
    },
    {
      "id": "analytics",
      "title": "Analytique, journaux et inspecteur de traces",
      "group": "system",
      "description": "Télémétrie complète du trafic avec comptabilisation des tokens, estimation des coûts, graphiques de latence et inspection Waterfall.",
      "subsections": [
        {
          "title": "Schéma des entrées du journal",
          "table": {
            "headers": [
              "Champ",
              "Type",
              "Description"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Identifiant unique de la transaction d’inférence"
              ],
              [
                "timestamp",
                "ISO 8601",
                "Heure UTC de réception de la requête cliente"
              ],
              [
                "client_key_id",
                "string",
                "ID de la clé API cliente autorisant l’accès, ou 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Paramètre model brut reçu dans la requête cliente"
              ],
              [
                "model_resolved",
                "string",
                "Identifiant canonique du modèle et fournisseur ayant traité la requête"
              ],
              [
                "status_code",
                "integer",
                "Statut HTTP final renvoyé au client, par exemple 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Durée totale de réponse en millisecondes"
              ],
              [
                "prompt_tokens",
                "integer",
                "Nombre de jetons des messages d’entrée"
              ],
              [
                "completion_tokens",
                "integer",
                "Nombre de jetons de la réponse, raisonnement compris"
              ],
              [
                "cost_usd",
                "float",
                "Coût calculé selon les tarifs des jetons du fournisseur"
              ]
            ]
          }
        }
      ],
      "badge": "Observabilité",
      "highlights": [
        "Comptabilisation triple des tokens : suivi indépendant des tokens de prompt, complétion et raisonnement",
        "Inspecteur Waterfall : décomposition visuelle étape par étape de chaque saut, délai et tentative",
        "Calcul des coûts : estimation financière en USD en temps réel selon les barèmes des fournisseurs",
        "Journaux d'audit exportables : filtrez et téléchargez les journaux par code d'état, clé ou modèle"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Disjoncteur et isolation des pannes",
      "group": "system",
      "description": "Machine à états finis qui bloque le trafic vers les fournisseurs défaillants ou surchargés, évitant les expirations en cascade.",
      "subsections": [
        {
          "title": "Cycle de vie des états FSM",
          "table": {
            "headers": [
              "Transition",
              "Condition",
              "Action effectuée"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 échecs consécutifs (5xx / délai dépassé)",
                "Déclencher le coupe-circuit ; désactiver l’identifiant ; lancer un délai de 30 s"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Délai de récupération de 30 s écoulé",
                "Autoriser une requête de test pour vérifier la disponibilité du fournisseur"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Test réussi avec HTTP 200",
                "Remettre le compteur à 0 ; réintégrer l’identifiant au pool actif"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Échec ou expiration du test",
                "Relancer le délai de 30 s ; maintenir l’identifiant isolé"
              ]
            ]
          }
        }
      ],
      "badge": "Moteur de résilience",
      "highlights": [
        "3 états opérationnels : CLOSED (sain), OPEN (isolé, trafic dévié), HALF-OPEN (test de reprise)",
        "Déclenchement automatique : bascule après 5 erreurs 5xx consécutives ou délais d'attente réseau",
        "Période de refroidissement : bloque le trafic pendant 30 secondes avant d'envoyer une sonde de test",
        "Transparence totale pour le client : le modèle suivant dans la chaîne de repli prend le relais sans erreur"
      ]
    },
    {
      "id": "api-reference",
      "title": "Référence complète des points de terminaison",
      "group": "system",
      "description": "Index exhaustif de tous les points de terminaison REST publics d'inférence et d'administration de MyAIrouter.",
      "subsections": [
        {
          "title": "Tableau des points de terminaison publics et admin",
          "table": {
            "headers": [
              "Méthode",
              "Chemin",
              "Schéma d’authentification",
              "Usage"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "Réponses de chat texte et vision compatibles OpenAI, avec diffusion en continu"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "Envoyez model et input en JSON. La réponse contient l’audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "Envoyez model et file dans un formulaire multipart. La réponse est en JSON par défaut."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Moteur Jev System One : évaluer l’état selon des critères discrets (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Alias du point de terminaison d’évaluation /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Lister les modèles actifs, alias, routes de secours et jurys de fusion"
              ],
              [
                "GET",
                "/api/tags",
                "Facultatif / aucun",
                "Protocole Ollama : lister les modèles locaux et routés"
              ],
              [
                "POST",
                "/api/show",
                "Facultatif / aucun",
                "Protocole Ollama : examiner l’architecture, les paramètres et la licence"
              ],
              [
                "GET",
                "/api/version",
                "Aucun",
                "Protocole Ollama : renvoie le tag de version compatible"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Session administrateur / jeton",
                "Lister les identifiants chiffrés des fournisseurs avec leurs métriques de santé"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Session administrateur / jeton",
                "Créer une route Priority Fallback"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Session administrateur / jeton",
                "Créer un profil Model Fusion"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Session administrateur / jeton",
                "Obtenir les volumes de jetons, distributions de latence et coûts en temps réel"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Session administrateur / jeton",
                "Générer une archive de sauvegarde JSON chiffrée protégée par phrase secrète"
              ]
            ]
          }
        },
        {
          "title": "Synthèse vocale",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Transcription audio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "Référence REST",
      "highlights": [
        "Ingestion OpenAI : /v1/chat/completions, /v1/models (remplacement direct pour tout client)",
        "Décisions Jev System One : /v1/systemone, /v1/decisions (évaluation discrète et probabilités calibrées)",
        "Protocole Ollama : /api/tags, /api/show, /api/version",
        "Gestion principale : /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "Système et santé : /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "Codes d'erreur HTTP et dépannage",
      "group": "system",
      "description": "Détail des codes d'état HTTP retournés par le routeur, spécifications des erreurs JSON et étapes de dépannage.",
      "subsections": [
        {
          "title": "Catalogue des codes d'état HTTP",
          "table": {
            "headers": [
              "Statut",
              "Nom de l’erreur",
              "Cause probable",
              "Solution"
            ],
            "rows": [
              [
                "400",
                "Requête incorrecte",
                "Corps JSON mal formé ou type de paramètre invalide",
                "Vérifiez la syntaxe JSON et les types selon la spécification API"
              ],
              [
                "401",
                "Non authentifié",
                "Clé API Bearer sk-router-... absente ou invalide",
                "Créez une clé API cliente valide dans l’interface administrateur et transmettez-la dans l’en-tête Authorization"
              ],
              [
                "403",
                "Accès interdit",
                "La clé cliente existe mais le modèle demandé n’est pas autorisé",
                "Ajoutez le modèle à allowed_models dans les paramètres de la clé cliente"
              ],
              [
                "404",
                "Introuvable",
                "L’identifiant du modèle demandé n’existe pas dans la base du routeur",
                "Vérifiez /v1/models ou créez une correspondance de modèle ou une route de secours"
              ],
              [
                "422",
                "Données non traitables",
                "Échec de validation Pydantic des champs de la requête",
                "Consultez les détails de l’erreur pour repérer le champ et le type incorrects"
              ],
              [
                "429",
                "Limite de requêtes dépassée",
                "Quota RPM ou TPM dépassé par le client, ou erreur 429 du fournisseur",
                "Réduisez les requêtes simultanées ou augmentez les seuils RPM/TPM de la clé cliente"
              ],
              [
                "502",
                "Erreur de passerelle",
                "Tous les fournisseurs candidats ont échoué ou renvoyé des erreurs",
                "Vérifiez les clés API des fournisseurs, le réseau et les paramètres des proxys"
              ],
              [
                "504",
                "Délai de passerelle dépassé",
                "Le fournisseur a dépassé le délai d’attente",
                "Augmentez le délai du modèle ou configurez une route de secours vers un fournisseur plus rapide (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Dépannage",
      "highlights": [
        "Schéma d'erreur standard OpenAI : {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Distinction claire : sépare les erreurs client (4xx) des défaillances de fournisseurs amont (502/504)",
        "Diagnostics exploitables : messages précis indiquant si la panne est due au quota, à l'auth ou au modèle",
        "Gestion des limites : les réponses 429 fournissent des indications claires de temporisation"
      ]
    },
    {
      "id": "env-config",
      "title": "Variables d'environnement et déploiement",
      "group": "system",
      "description": "Options de configuration pour héberger MyAIrouter en production avec Docker, PostgreSQL, systemd et sécurité renforcée.",
      "subsections": [
        {
          "title": "Variables d'environnement clés",
          "table": {
            "headers": [
              "Variable",
              "Par défaut",
              "Obligatoire",
              "Description"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(générée au premier démarrage)",
                "Recommandé",
                "Clé Base64 de 32 octets pour chiffrer tous les secrets API avec Fernet"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Non",
                "Chaîne de connexion SQLAlchemy asynchrone, par exemple postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Non",
                "Adresse IP de l’interface d’écoute du serveur HTTP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Non",
                "Port TCP de réception du trafic d’inférence et d’administration"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Non",
                "Niveau de journalisation : DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Non",
                "Délai par défaut en secondes avant le basculement vers un autre fournisseur"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Non",
                "Origines autorisées pour les en-têtes CORS"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Non",
                "URL de l’hôte pour découvrir et router les modèles Ollama locaux"
              ]
            ]
          }
        },
        {
          "title": "Exemple Docker Compose pour production",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Déploiement",
      "highlights": [
        "ROUTER_MASTER_KEY : Clé base64 critique de 32 octets pour chiffrer les identifiants au repos",
        "DATABASE_URL : Basculez du SQLite par défaut vers un PostgreSQL haute performance",
        "CORS_ORIGINS : Liste d'origines autorisées séparées par des virgules pour sécuriser le web",
        "OLLAMA_BASE_URL : URL de détection pour le démon Ollama (par défaut http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Endpoints API et administration étendus",
      "group": "models",
      "description": "Nouveaux endpoints d'inférence, de facturation et d'administration du plan Sub2API. Les opérations non prises en charge sont refusées explicitement avant d'atteindre le fournisseur.",
      "badge": "Endpoints API et administration étendus",
      "highlights": [
        "Nouveaux endpoints d'inférence, de facturation et d'administration du plan Sub2API. Les opérations non prises en charge sont refusées explicitement avant d'atteindre le fournisseur.",
        "Endpoints API et administration étendus (1)",
        "Endpoints API et administration étendus (2)",
        "Endpoints API et administration étendus (3)"
      ],
      "subsections": [
        {
          "title": "Endpoints API et administration étendus",
          "table": {
            "headers": [
              "Endpoint",
              "Accès",
              "Champs pris en charge",
              "Erreurs / remarques"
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
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ]
            ]
          }
        },
        {
          "title": "Endpoints API et administration étendus",
          "table": {
            "headers": [
              "Endpoint",
              "Champs pris en charge",
              "Erreurs / remarques"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Description localisée détaillée des conditions de réponse et limites applicables",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "POST /api/admin/routes/preview",
                "Description localisée détaillée des conditions de réponse et limites applicables",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Description localisée détaillée des conditions de réponse et limites applicables",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Description localisée détaillée des conditions de réponse et limites applicables"
              ]
            ]
          }
        },
        {
          "title": "Endpoints API et administration étendus",
          "bullets": [
            "Nouveaux endpoints d'inférence, de facturation et d'administration du plan Sub2API. Les opérations non prises en charge sont refusées explicitement avant d'atteindre le fournisseur.",
            "Endpoints API et administration étendus — Description localisée détaillée des conditions de réponse et limites applicables (1).",
            "Endpoints API et administration étendus — Description localisée détaillée des conditions de réponse et limites applicables (2).",
            "Endpoints API et administration étendus — Description localisée détaillée des conditions de réponse et limites applicables (3).",
            "Endpoints API et administration étendus — Description localisée détaillée des conditions de réponse et limites applicables (4)."
          ]
        }
      ]
    }
  ]
};
