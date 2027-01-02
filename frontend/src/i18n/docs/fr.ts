import { examples } from "./examples";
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
      "description": "Choisissez un modèle ou un profil de routage. La disponibilité dépend des fournisseurs et des droits de la clé API.",
      "subsections": [
        {
          "title": "Comparaison des modes de routage",
          "table": {
            "headers": [
              "Mode",
              "model / API",
              "Cible"
            ],
            "rows": [
              [
                "Routage direct",
                "provider/model",
                "Modèle d’un fournisseur"
              ],
              [
                "Secours prioritaire",
                "route/*",
                "Chaîne ordonnée de modèles et profils"
              ],
              [
                "Fusion de modèles",
                "fusion/*",
                "Ensemble de modèles et arbitre"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "Primitives de décision discrètes"
              ],
              [
                "Routeur arbitre",
                "judge/*",
                "Un modèle arbitre choisit un candidat avant la génération."
              ],
              [
                "Consigne enregistrée",
                "prompt/*",
                "Applique une consigne enregistrée à la cible configurée."
              ]
            ]
          }
        }
      ],
      "badge": "Architecture centrale",
      "highlights": [
        "Sécurité renforcée : chiffrement AES-128-CBC Fernet via ROUTER_MASTER_KEY"
      ]
    },
    {
      "id": "quickstart",
      "title": "Démarrage rapide",
      "group": "intro",
      "description": "Créez une clé API du routeur. Remplacez <ROUTER_API_KEY> par cette clé et <MODEL_ID> par un identifiant renvoyé par GET /v1/models. La requête peut consommer le quota du fournisseur.",
      "subsections": [
        {
          "title": "1. Appel rapide avec cURL",
          "code": {
            "title": "Réponse de chat avec cURL",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. SDK Python OpenAI",
          "code": {
            "title": "Client Python (diffusion continue)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "Client OpenAI en TypeScript",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "Identifiant du modèle",
                "openai/gpt-oss-20b",
                "Utilisez l’identifiant complet de /v1/models pour choisir un fournisseur. Plusieurs fournisseurs peuvent partager un identifiant court."
              ],
              [
                "Qualifié par fournisseur",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "Routeur arbitre",
                "judge/<slug>",
                "Un modèle arbitre choisit un candidat avant la génération."
              ],
              [
                "Consigne enregistrée",
                "prompt/<slug>",
                "Applique une consigne enregistrée à la cible configurée."
              ]
            ]
          }
        },
        {
          "title": "Types de modèles",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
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
          "title": "cURL · Clé du routeur ou session administrateur",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "Notes et bancs d'essai",
      "group": "models",
      "description": "Les scores et tarifs dépendent des données disponibles. Une valeur absente ne signifie pas zéro.",
      "subsections": [
        {
          "title": "Indicateurs d'évaluation",
          "table": {
            "headers": [
              "Métrique",
              "Champ",
              "Signification"
            ],
            "rows": [
              [
                "Indice de qualité",
                "intelligence_index",
                "Indice composite basé sur le code, les mathématiques, le raisonnement et le suivi des consignes"
              ],
              [
                "Vitesse de sortie",
                "speed_tokens_per_sec",
                "Vitesse médiane de génération en continu sur des charges réelles"
              ],
              [
                "Fenêtre de contexte",
                "context_length",
                "Contexte d’entrée maximal pris en charge par l’architecture du modèle"
              ],
              [
                "Tarif par million de jetons",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "Si l’adaptateur exige un budget de jetons, le routeur le calcule à partir de reasoning_effort. La prise en charge dépend du modèle.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "Requête de raisonnement avec cURL",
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
      "badge": "Effort de raisonnement"
    },
    {
      "id": "direct-routing",
      "title": "Moteur de routage direct",
      "group": "routing",
      "description": "Utilisez l’identifiant complet de /v1/models pour choisir un fournisseur. Plusieurs fournisseurs peuvent partager un identifiant court.",
      "subsections": [
        {
          "title": "Exemple d'appel direct",
          "code": {
            "title": "Requêtes de routage direct",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "Adaptive choisit le profil le moins occupé dans une même priorité."
              ],
              [
                "Profils imbriqués",
                "candidate_type=\"profile\", target_profile_id",
                "Permet de partager des files de base, par exemple route/standard dans route/premium"
              ],
              [
                "Groupes d’identifiants",
                "credential_group=\"team\"",
                "Limite un candidat aux clés de l’équipe ou utilise tout le pool du fournisseur"
              ],
              [
                "Remplacements",
                "temperature, thinking_effort",
                "Ajuste chaque étape de secours indépendamment de la requête"
              ]
            ]
          },
          "description": "Stratégies de routage (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "Chaînes imbriquées"
    },
    {
      "id": "fusion",
      "title": "Fusion de modèles (Ensembles IA)",
      "group": "routing",
      "description": "L’arbitre combine les propositions ou en choisit une. Une requête peut entraîner plusieurs appels aux fournisseurs.",
      "subsections": [
        {
          "title": "Exemple de délibération en streaming",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "Fusion de modèles",
                "synthesize",
                "L’arbitre combine les propositions ou en choisit une. Une requête peut entraîner plusieurs appels aux fournisseurs."
              ],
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
      "description": "Envoyez state et un objet questions indexé par identifiant de question. Retrouvez les résultats dans answers avec les mêmes identifiants. L’exécution peut être native ou émulée.",
      "subsections": [
        {
          "title": "Primitives de décision et grilles",
          "table": {
            "headers": [
              "Primitive",
              "Type",
              "Structure de sortie"
            ],
            "rows": [
              [
                "choice",
                "Catégoriel",
                "choice, probabilities"
              ],
              [
                "score",
                "Numérique",
                "score, probabilities"
              ],
              [
                "noul",
                "Booléen",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "Spécification de l'API REST (POST /v1/systemone)",
          "code": {
            "title": "Requête de décision System One",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Studio Playground et préréglages visuels",
          "bullets": [
            "Éditeur de contexte State : Renseignez le contexte à évaluer (profil client, logs d'audit, diffs de code, transactions bancaires, politiques de sécurité).",
            "Générateur visuel de questions : Ajoutez des questions, sélectionnez les types (choice, score, noul) et définissez les options avec bascule en JSON brut."
          ]
        }
      ],
      "badge": "⚡ Décisions System One",
      "highlights": [
        "3 primitives de décision : Choice (distribution catégorielle), Score (note quantitative) et Noul (assertion binaire)"
      ]
    },
    {
      "id": "providers",
      "title": "Fournisseurs pris en charge et mode sans clé",
      "group": "management",
      "description": "URL de base personnalisée pour vLLM, LM Studio et passerelles d'entreprise compatibles OpenAI",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "Non",
                "Oui (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "Fournisseurs",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "Plusieurs fournisseurs",
      "highlights": [
        "Mode sans clé : connectez Ollama local (http://localhost:11434) sans fausses clés API",
        "Liaison de proxy HTTP/SOCKS5 dédiée par identifiant de fournisseur"
      ]
    },
    {
      "id": "credentials",
      "title": "Identifiants amont et coffre-fort de clés",
      "group": "management",
      "description": "Les identifiants sont chiffrés avec ROUTER_MASTER_KEY. Un test de profil peut contacter le fournisseur.",
      "subsections": [
        {
          "title": "Identifiants",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "La vérification du profil efface uniquement INVALID ; les limites de débit restent actives."
          ]
        }
      ],
      "badge": "Coffre chiffré",
      "highlights": [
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
                "[\"*\"]",
                "Tableau des identifiants de modèles autorisés pour l’inférence"
              ],
              [
                "expiration_date",
                "Chaîne ISO",
                "null (jamais)",
                "Date UTC après laquelle les requêtes renvoient HTTP 401"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "Secours prioritaire"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "Fusion de modèles"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "Routeur arbitre"
              ]
            ]
          }
        }
      ],
      "badge": "Gestion des accès",
      "highlights": [
        "Limites de débit : contrôle précis des requêtes par minute (RPM) et tokens par minute (TPM)",
        "Expiration automatique : définissez des dates de fin de validité pour les accès temporaires"
      ]
    },
    {
      "id": "proxies",
      "title": "Gestion des proxys et étiquetage géographique",
      "group": "management",
      "description": "Liaison de proxy HTTP/SOCKS5 dédiée par identifiant de fournisseur",
      "subsections": [
        {
          "title": "Exemples de format de proxy",
          "code": {
            "title": "Formats URI de proxy pris en charge",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "Trafic sortant et géographie",
      "highlights": [
        "Prise en charge complète : HTTP, HTTPS et SOCKS5 (socks5://user:pass@host:port)",
        "Drapeaux géographiques : associez des codes ISO (US, DE, SG, JP) pour contourner les blocages"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "Reprise après sinistre",
      "highlights": [
        "Chiffrement Fernet avec une clé dérivée par PBKDF2-HMAC-SHA256 et un sel aléatoire de 16 octets.",
        "La sauvegarde ne contient ni les profils de routage ni les clés API du routeur.",
        "Prévisualisez l’importation avant de fusionner les données sur le serveur cible."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "Analytique",
      "description": "Dans les analyses, filtrez par fournisseur, modèle et mode de diffusion. Ouvrez les journaux filtrés pour examiner chaque tentative.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "Consultez les erreurs et l’utilisation dans la console. Les estimations ne sont pas des factures ; la journalisation du contenu est désactivée par défaut.",
          "table": {
            "headers": [
              "Champ",
              "Signification"
            ],
            "rows": [
              [
                "request_id",
                "Identifiant de requête"
              ],
              [
                "requested_model",
                "Modèle demandé"
              ],
              [
                "status",
                "État du résultat"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "Latence en millisecondes"
              ],
              [
                "input_tokens + output_tokens",
                "Total des jetons"
              ],
              [
                "estimated_cost_usd",
                "Coût estimé en USD"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "Disjoncteur",
      "description": "La disponibilité dépend des limites des identifiants, du modèle, du projet et du proxy.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "Après la pause, une nouvelle tentative est possible ; un succès rétablit l’état normal. Valeurs par défaut : 3 erreurs réessayables et 60 secondes.",
          "table": {
            "headers": [
              "État",
              "Signification"
            ],
            "rows": [
              [
                "HEALTHY",
                "Disponible après des requêtes réussies"
              ],
              [
                "DEGRADED",
                "Erreurs détectées"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "Pause temporaire ou limitation de débit"
              ],
              [
                "INVALID",
                "Échec d’authentification ; corrigez les identifiants"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "Référence de l’API",
      "group": "system",
      "description": "Consultez /openapi.json sur ce serveur pour le schéma HTTP complet.",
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
                "Clé du routeur ou session administrateur",
                "Réponses de chat texte et vision compatibles OpenAI, avec diffusion en continu"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Clé du routeur ou session administrateur",
                "Envoyez model et input en JSON. La réponse contient l’audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Clé du routeur ou session administrateur",
                "Envoyez model et file dans un formulaire multipart. La réponse est en JSON par défaut."
              ],
              [
                "POST",
                "/v1/systemone",
                "Clé du routeur ou session administrateur",
                "Moteur Jev System One : évaluer l’état selon des critères discrets (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Clé du routeur ou session administrateur",
                "Alias du point de terminaison d’évaluation /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Clé du routeur ou session administrateur",
                "Lister les modèles actifs, alias, routes de secours et jurys de fusion"
              ],
              [
                "POST",
                "/v1/messages",
                "Clé du routeur ou session administrateur",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "Clé du routeur ou session administrateur",
                "Entrée invalide ou modèle non pris en charge : 400 ; les vecteurs ne sont pas journalisés."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "Clé du routeur ou session administrateur",
                "Renvoie une estimation input_tokens sans appel au fournisseur."
              ],
              [
                "GET",
                "/v1/usage",
                "Clé du routeur requise",
                "Totaux de cette clé uniquement ; fuseau requis, 366 jours maximum."
              ],
              [
                "POST",
                "/v1/responses",
                "Clé du routeur ou session administrateur",
                "Les options avec état sont refusées ; renvoyez toute l’entrée."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Clé Bearer du routeur requise",
                "Une clé invalide ferme la connexion avec 4401 ; une déconnexion ne relance pas la génération."
              ],
              [
                "GET / POST",
                "/api/tags",
                "Clé du routeur ou session administrateur",
                "Renvoie tous les modèles actifs et profils de routage au format des tags Ollama"
              ],
              [
                "POST",
                "/api/show",
                "Clé du routeur ou session administrateur",
                "Renvoie les paramètres détaillés du modèle, son modèle de prompt et sa longueur de contexte"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "Aucun",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "Synthèse vocale",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "Transcription audio",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "Référence REST",
      "highlights": [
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
                "503",
                "Service indisponible",
                "Aucun candidat disponible",
                "Vérifiez la disponibilité des profils et réessayez après le délai d’attente."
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
        "Diagnostics exploitables : messages précis indiquant si la panne est due au quota, à l'auth ou au modèle"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "Environnement",
      "description": "Configurez .env à la racine du projet et protégez les secrets.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "Variable",
              "Usage"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "Clé de chiffrement ; conservez une sauvegarde"
              ],
              [
                "ADMIN_PASSWORD",
                "Mot de passe administrateur (12 caractères minimum)"
              ],
              [
                "JWT_SECRET",
                "Secret JWT (32 caractères minimum)"
              ],
              [
                "FINGERPRINT_SALT",
                "Sel unique des empreintes (16 caractères minimum)"
              ],
              [
                "DATABASE_URL",
                "URL de base ; les chemins SQLite relatifs dépendent du répertoire de travail"
              ],
              [
                "COOKIE_SECURE",
                "Cookies sécurisés ; false uniquement pour HTTP local"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Points de terminaison étendus",
      "group": "system",
      "description": "Inférence, utilisation et diagnostic administrateur.",
      "subsections": [
        {
          "title": "Inférence",
          "table": {
            "headers": [
              "Point de terminaison",
              "Authentification",
              "Champs",
              "Notes"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Clé du routeur ou session administrateur",
                "model, input, encoding_format=float, dimensions, user",
                "Entrée invalide ou modèle non pris en charge : 400 ; les vecteurs ne sont pas journalisés."
              ],
              [
                "POST /v1/messages/count_tokens",
                "Clé du routeur ou session administrateur",
                "model, max_tokens, messages, system, tools",
                "Renvoie une estimation input_tokens sans appel au fournisseur."
              ],
              [
                "GET /v1/usage",
                "Clé du routeur requise",
                "start, end (ISO-8601)",
                "Totaux de cette clé uniquement ; fuseau requis, 366 jours maximum."
              ],
              [
                "POST /v1/responses",
                "Clé du routeur ou session administrateur",
                "model, input, tools, store=false, stream",
                "Les options avec état sont refusées ; renvoyez toute l’entrée."
              ],
              [
                "WebSocket /v1/responses",
                "Clé Bearer du routeur requise",
                "ResponsesRequest, response.cancel",
                "Une clé invalide ferme la connexion avec 4401 ; une déconnexion ne relance pas la génération."
              ]
            ]
          }
        },
        {
          "title": "Diagnostic administrateur",
          "table": {
            "headers": [
              "Point de terminaison",
              "But",
              "Effet"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Vérifier les capacités d’un profil",
                "Consomme le quota du fournisseur ; ne modifie pas l’accès au modèle"
              ],
              [
                "POST /api/admin/routes/preview",
                "Prévisualiser les candidats et motifs d’exclusion",
                "Instantané en lecture seule ; aucun appel ni réservation"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "État des fournisseurs et TTFT",
                "Lit uniquement les journaux enregistrés"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Délais de récupération des proxys",
                "Vue en lecture seule"
              ]
            ]
          }
        },
        {
          "title": "Routage",
          "bullets": [
            "La vérification du profil efface uniquement INVALID ; les limites de débit restent actives.",
            "Les limites actives du circuit breaker persistent après redémarrage.",
            "Adaptive choisit le profil le moins occupé dans une même priorité.",
            "L’affinité par prompt_cache_key ne contourne pas la disponibilité.",
            "La file est facultative ; MYAIROUTER_ADMISSION_QUEUE_SECONDS vaut 0 par défaut."
          ]
        }
      ]
    }
  ]
};
