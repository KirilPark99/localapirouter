import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const de: DocContent = {
  "ui": {
    "searchPlaceholder": "Dokumentation durchsuchen (z. B. Ollama, Fallback, Fusion)...",
    "noSectionsFound": "Keine passenden Abschnitte gefunden.",
    "prevSection": "Vorheriger Abschnitt",
    "nextSection": "Nächster Abschnitt",
    "copied": "Kopiert!",
    "copy": "Code kopieren",
    "endpoints": "Endpunkte",
    "tocTitle": "Inhaltsverzeichnis"
  },
  "sections": [
    {
      "id": "overview",
      "title": "Systemübersicht",
      "group": "intro",
      "description": "Universelles, selbst gehostetes LLM-Gateway mit Direct-, Priority-Fallback-, Fusion- und Jev System One Entscheidungs-Engines, Key-Pooling und Ollama-Kompatibilität.",
      "subsections": [
        {
          "title": "Vergleich der Routing-Modi",
          "table": {
            "headers": [
              "Modus",
              "Kennungspräfix",
              "Ziel",
              "Strategie",
              "Latenz"
            ],
            "rows": [
              [
                "Direktes Routing",
                "ohne Präfix oder provider/",
                "Modell eines Anbieters",
                "Reihum über gültige Zugangsdaten",
                "Minimal (ein Schritt)"
              ],
              [
                "Priorisierter Ausweichpfad",
                "route/*",
                "Geordnete Modell-/Profilkette",
                "Versucht bei 429 / 5xx nacheinander den nächsten Kandidaten",
                "Schnell beim ersten Versuch, robust bei Fehlern"
              ],
              [
                "Modell-Fusion",
                "fusion/*",
                "Modellensemble mit Bewerter",
                "Parallele Ausführung mit Konsensbildung",
                "Höher (mehrere Modelle und Bewertung)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "Diskrete Entscheidungsbausteine",
                "Schnelle Kriterien- und Auswahlbewertung mit kalibrierten Wahrscheinlichkeiten",
                "Sehr niedrig / sofort"
              ]
            ]
          }
        }
      ],
      "badge": "Kernarchitektur",
      "highlights": [
        "4 Routing-Engines: Direkt, Prioritäts-Fallback (verschachtelt), Modell-Fusion und Jev System One Decisions",
        "Kompatibel mit OpenAI-API (/v1/chat/completions) und Ollama (/api/tags, /api/show)",
        "Sichere Schlüsselverwaltung: AES-128-CBC Fernet-Verschlüsselung mit ROUTER_MASTER_KEY",
        "Circuit Breaker zur automatischen Fehlerisolation mit Geo-Proxy-Unterstützung"
      ]
    },
    {
      "id": "quickstart",
      "title": "Schnellstart-Anleitung",
      "group": "intro",
      "description": "Verbinden Sie jedes OpenAI-SDK, cURL oder lokale Ollama-Clients in Sekundenschnelle mit MyAIrouter.",
      "subsections": [
        {
          "title": "1. cURL Schnellstart",
          "code": {
            "title": "Chatantwort per cURL",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python-Client (Streaming)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "OpenAI-Client in TypeScript",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "Einrichtung in 2 Minuten"
    },
    {
      "id": "models",
      "title": "Modell-Adressierung & Auflösung",
      "group": "models",
      "description": "Flexibles mehrstufiges Modell-Adressierungssystem: kanonische Slugs, Provider-Präfixe, Fallback-Routen und Fusion-Jurys.",
      "subsections": [
        {
          "title": "Adressierungshierarchie",
          "table": {
            "headers": [
              "Adressierungsart",
              "Beispielanfrage",
              "Routingverhalten"
            ],
            "rows": [
              [
                "Kanonische Kennung",
                "gemini-2.5-flash",
                "Wählt den höchstpriorisierten Anbieter mit gültigen Zugangsdaten"
              ],
              [
                "Mit Anbieterkennung",
                "openrouter/meta-llama/llama-3.3-70b",
                "Erzwingt die Ausführung über den angegebenen Anbieter"
              ],
              [
                "Routingprofil",
                "route/coding-fallback",
                "Führt bei 429/5xx eine mehrstufige priorisierte Ausweichkette aus"
              ],
              [
                "Fusionsprofil",
                "fusion/code-jury",
                "Parallele Modellausführung mit Zusammenführung durch ein Bewertungsmodell"
              ]
            ]
          }
        },
        {
          "title": "Modelltypen: OpenAI-kompatibel vs. ⚡ Jev (System One)",
          "description": "MyAIrouter ermöglicht die Konfiguration des Ausführungsmodus für jedes Modell im Katalog: standardmäßig OpenAI-kompatibel oder als schnelle Jev System One Entscheidungs-Engine.",
          "bullets": [
            "Standard-Modelltyp ('openai'): Konventionelle Textgenerierung, Reasoning-Tokens und Streaming für OpenAI, Gemini, Anthropic, Ollama usw.",
            "Jev-Modus ('jev'): Schnelle System One Entscheidungsbewertung anhand diskreter Kriterien (choice, score, noul) mit kalibrierten Wahrscheinlichkeiten.",
            "Native Ausführung vs. Emulation: Native Provider (drex.nace, experientiallabs) erhalten direkte Payloads ohne Latenz; Standard-LLMs (GPT, Claude, Gemini, Groq) werden über strukturiertes JSON emuliert.",
            "Katalogverwaltung: Filter-Chips ('All Types', 'OpenAI', '⚡ Jev'), Einzelbearbeitung und Stapelaktualisierung ('Set Model Type') im Webinterface.",
            "API-Unterstützung: Das Feld model_type ('openai' | 'jev') wird in GET /v1/models und GET /v1/models/{id} zurückgegeben."
          ]
        }
      ],
      "badge": "Adressierung"
    },
    {
      "id": "ollama",
      "title": "Ollama API-Kompatibilität",
      "group": "models",
      "description": "Modelle über Ollama-kompatible Endpunkte auflisten und prüfen. Für Inferenz die OpenAI-kompatible API verwenden.",
      "subsections": [
        {
          "title": "Ollama-CLI-Integration",
          "code": {
            "title": "Bash / Terminal",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "Unterstützte Ollama-Endpunkte",
          "table": {
            "headers": [
              "Endpunkt",
              "Methode",
              "Beschreibung"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "Gibt alle aktiven Modelle und Routingprofile als Ollama-Tags zurück"
              ],
              [
                "/api/show",
                "POST",
                "Gibt Modellparameter, Vorlageninformationen und Kontextlänge zurück"
              ],
              [
                "/api/version",
                "GET",
                "Gibt die Kompatibilitätsversion des Gateways zurück"
              ]
            ]
          }
        }
      ],
      "badge": "Direkt mit Ollama kompatibel"
    },
    {
      "id": "intelligence-ratings",
      "title": "Bewertungen & Benchmarks",
      "group": "models",
      "description": "Automatische Artificial Analysis-Metriken: Qualitätsindex (0-100), Generierungsgeschwindigkeit, Preise und Kontextfenster.",
      "subsections": [
        {
          "title": "Benchmark-Metriken",
          "table": {
            "headers": [
              "Messgröße",
              "Bereich",
              "Bedeutung"
            ],
            "rows": [
              [
                "Qualitätsindex",
                "0 — 100",
                "Gesamtindex für Programmierung, Mathematik, Schlussfolgern und Anweisungsbefolgung"
              ],
              [
                "Ausgabegeschwindigkeit",
                "10 — 300+ tok/s",
                "Mediane Streaming-Geschwindigkeit bei realen Aufgaben"
              ],
              [
                "Kontextfenster",
                "4K — 2M+ Tokens",
                "Maximaler von der Modellarchitektur unterstützter Eingabekontext"
              ],
              [
                "Preis je 1 Mio. Tokens",
                "$0.05 — $60.00",
                "Geschätzte Mischkosten je Million Eingabe- und Ausgabetokens"
              ]
            ]
          }
        }
      ],
      "badge": "Leistungstests"
    },
    {
      "id": "model-limits",
      "title": "API-Limits & Kontingente",
      "group": "models",
      "description": "Zweistufige Ratenbegrenzung: Schützen Sie Upstream-Konten mit RPM/TPM-Grenzen und steuern Sie Client-Kontingente.",
      "subsections": [
        {
          "title": "Zweistufige Limitüberwachung",
          "table": {
            "headers": [
              "Ebene",
              "Zielobjekt",
              "Konfigurierbare Parameter",
              "Verhalten bei Grenzwertüberschreitung"
            ],
            "rows": [
              [
                "Anbieterebene",
                "Anbieter-Zugangsdaten",
                "RPM-Limit, TPM-Limit, maximale Parallelität",
                "Überspringt belegte Schlüssel und wählt den nächsten verfügbaren funktionsfähigen Schlüssel"
              ],
              [
                "Client-Router-Ebene",
                "Router-API-Schlüssel",
                "RPM, TPM, Gesamtanfragekontingent, Ablaufdatum",
                "Gibt HTTP 429 (zu viele Anfragen) an die Client-Anwendung zurück"
              ]
            ]
          }
        }
      ],
      "badge": "Kontingente und RPM"
    },
    {
      "id": "thinking-cot",
      "title": "Denkstufen & CoT",
      "group": "routing",
      "description": "Universeller Parameter reasoning_effort mit automatischer Übersetzung zwischen OpenAI, Anthropic, Google Gemini und Groq.",
      "subsections": [
        {
          "title": "Beispiel für Denkparameter",
          "code": {
            "title": "Denk-Anfrage per cURL",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "Provider-Übersetzungsmatrix",
          "table": {
            "headers": [
              "Standardparameter",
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
      "badge": "Denkaufwand"
    },
    {
      "id": "direct-routing",
      "title": "Direct-Routing-Engine",
      "group": "routing",
      "description": "Ultraschnelles Direct-Routing zu einem bestimmten Modell mit Round-Robin-Key-Balancing und automatischem Schlüssel-Failover.",
      "subsections": [
        {
          "title": "Direct-Routing Codebeispiel",
          "code": {
            "title": "Anfragen mit direktem Routing",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "Geringe Latenz"
    },
    {
      "id": "priority-fallback",
      "title": "Prioritäts- & Fallback-Ketten",
      "group": "routing",
      "description": "Mehrstufige Ausfallwarteschlangen bei 429-Quotenüberschreitungen oder 5xx-Fehlern, mit verschachtelten Profilen und Schlüsselgruppen.",
      "subsections": [
        {
          "title": "Fallback-Funktionsweise",
          "table": {
            "headers": [
              "Funktion",
              "Konfiguration",
              "Vorteil"
            ],
            "rows": [
              [
                "Kandidatenreihenfolge",
                "Geordnete Liste (Kandidat 1 -> 2 -> 3)",
                "Versucht zuerst günstige Hauptmodelle, danach teure Alternativen"
              ],
              [
                "Verschachtelte Profile",
                "candidate_type: 'profile'",
                "Erlaubt gemeinsame Basiswarteschlangen, z. B. route/standard in route/premium"
              ],
              [
                "Zugangsdaten-Gruppen",
                "credential_group: 'folder_name' or 'all'",
                "Beschränkt Alternativen auf Teamschlüssel oder nutzt den gesamten Anbieterpool"
              ],
              [
                "Überschreibungen",
                "temperature, context_length, reasoning",
                "Passt jeden Ausweichschritt unabhängig von der Anfrage an"
              ]
            ]
          }
        }
      ],
      "badge": "Verschachtelte Ketten"
    },
    {
      "id": "fusion",
      "title": "Modell-Fusion (KI-Ensembles)",
      "group": "routing",
      "description": "Führen Sie mehrere LLMs parallel aus und synthetisieren Sie die beste Antwort mit einem Judge-Modell inklusive Echtzeit-Deliberations-Streaming.",
      "subsections": [
        {
          "title": "Streaming-Deliberation Beispiel",
          "code": {
            "title": "Fusions-Stream per SSE",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "Judge-Strategien",
          "table": {
            "headers": [
              "Strategie",
              "ID",
              "Funktionsweise"
            ],
            "rows": [
              [
                "Bester aus N",
                "best_of_n",
                "Vergleicht alle Entwürfe und wählt die vollständigste Antwort mit der höchsten Bewertung"
              ],
              [
                "Konsens",
                "consensus",
                "Führt die besten Punkte zusammen und löst Widersprüche in einer Antwort auf"
              ],
              [
                "Kritik und Neufassung",
                "critique_and_rewrite",
                "Prüft Schwächen jedes Entwurfs und schreibt eine bessere umfassende Antwort"
              ]
            ]
          }
        }
      ],
      "badge": "KI-Ensembles"
    },
    {
      "id": "jev-systemone",
      "title": "Jev (System One) Entscheidungs-Engine",
      "group": "routing",
      "description": "Ultraschnelle System One Entscheidungs-Engine für autonome Agenten, Klassifizierung, Guardrails und strukturierte Kriterienbewertung mit kalibrierten Wahrscheinlichkeiten.",
      "subsections": [
        {
          "title": "Entscheidungsprimitive & Bewertungsrubriken",
          "table": {
            "headers": [
              "Grundbaustein",
              "Typ",
              "Ausgabestruktur",
              "Beschreibung und Verwendung"
            ],
            "rows": [
              [
                "choice",
                "Kategorial",
                "probabilities: {option: float}, choice: string",
                "Berechnet kalibrierte Wahrscheinlichkeiten diskreter Optionen, etwa für Absichten, Priorisierung und Stimmung."
              ],
              [
                "score",
                "Numerisch",
                "score: float, confidence: float",
                "Berechnet einen Zahlenwert im festgelegten Bewertungsbereich, etwa Risiko 0.0-1.0 oder Qualität 1-5."
              ],
              [
                "noul",
                "Boolesch",
                "value: bool, confidence: float",
                "Bewertet eine boolesche Aussage oder Sicherheitsbedingung samt Konfidenz."
              ]
            ]
          }
        },
        {
          "title": "REST-API-Spezifikation (POST /v1/systemone)",
          "code": {
            "title": "System-One-Entscheidungsanfrage",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "Native Ausführung vs. Intelligente Emulation",
          "bullets": [
            "Natives Routing ohne Verzögerung: Spezialisierte Anbieter (drex.nace, experientiallabs, typesafe.ai) erhalten direkte Durchleitungen mit minimaler Latenz.",
            "Universelle strukturierte JSON-Emulation: Wenn ein Standard-LLM (z. B. gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama) auf model_type='jev' gesetzt ist, erzeugt MyAIrouter automatisch einen strengen JSON-Prompt und normalisiert die Antwort.",
            "Transparente Chat-API-Kompatibilität: Der Endpunkt POST /v1/chat/completions verarbeitet Jev-Anfragen transparent und liefert konforme Entscheidungsobjekte.",
            "Alias-Unterstützung: Sowohl POST /v1/systemone als auch POST /v1/decisions sind öffentlich verfügbar und funktional identisch."
          ]
        },
        {
          "title": "Playground-Studio & Visuelle Presets",
          "bullets": [
            "Dedizierter Studio-Modus: Eigener Tab '⚡ Jev (System One)' im Playground (/playground) zur interaktiven Evaluierung diskreter Entscheidungen.",
            "State-Kontext-Editor: Bereitstellung von Kontextdaten (Benutzerprofile, Audit-Logs, Code-Diffs, Finanztransaktionen oder Richtlinientexte).",
            "Visueller Fragen-Builder: Fragen hinzufügen, Primitive (choice, score, noul) auswählen und Optionen konfigurieren oder direkt im Raw JSON editieren.",
            "4 integrierte Vorlagen: Vordefinierte Szenarien für Support-Eskalation, Content-Moderation, PR-Code-Review und Betrugserkennung.",
            "Live-Visualisierung & Code-Export: Wahrscheinlichkeitsbalken, Konfidenzanzeigen und Ein-Klick-Code-Generierung für cURL, Python und Node.js."
          ]
        }
      ],
      "badge": "⚡ System-One-Entscheidungen",
      "highlights": [
        "System One Entscheidungs-Engine: Sekundenschnelle Rubriken- und Klassifizierungsbewertung mit kalibrierten Wahrscheinlichkeiten",
        "3 Entscheidungsprimitive: Choice (kategoriale Verteilung), Score (quantitative Metrik) und Noul (binäre Aussage)",
        "Dedizierte Endpunkte: POST /v1/systemone, POST /v1/decisions und transparente Unterstützung von POST /v1/chat/completions",
        "Natives Routing ohne Latenz für Jev-Provider + intelligente strukturierte JSON-Emulation für jedes LLM",
        "Interaktives Playground-Studio: State-Kontext, Visual Builder, 4 Presets, Wahrscheinlichkeitsdiagramme und Code-Export"
      ]
    },
    {
      "id": "providers",
      "title": "Unterstützte Provider & Keyless-Modus",
      "group": "management",
      "description": "Native Integration von über 12 Cloud-LLM-Providern und lokalen Runtimes, inklusive Keyless-Modus für lokale Ollama-Instanzen.",
      "subsections": [
        {
          "title": "Provider-Leistungsmatrix",
          "table": {
            "headers": [
              "Anbieter",
              "ID",
              "Standard-Basis-URL",
              "Ohne Schlüssel",
              "Streaming-Ausgabe"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Ollama (lokal)",
                "ollama",
                "http://localhost:11434",
                "Ja",
                "Ja (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "Nein",
                "Ja (SSE)"
              ]
            ]
          }
        },
        {
          "title": "Lokalen Ollama Keyless-Modus konfigurieren",
          "code": {
            "title": "Ollama per API oder Oberfläche hinzufügen",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "Mehrere Anbieter",
      "highlights": [
        "Vollständige Unterstützung für OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter",
        "Keyless-Modus: Lokale Ollama (http://localhost:11434) ohne Schein-API-Schlüssel verbinden",
        "Benutzerdefinierte Base-URLs für vLLM, LM Studio und OpenAI-kompatible Gateways",
        "Dedizierte HTTP/SOCKS5-Proxy-Bindung pro Provider-Anmeldedaten"
      ]
    },
    {
      "id": "credentials",
      "title": "Upstream-Anmeldedaten & Key-Vault",
      "group": "management",
      "description": "Bankenkonforme, verschlüsselte Speicherung für Upstream-API-Schlüssel mit Health-Checks, Auto-Disable und Gruppenverwaltung.",
      "subsections": [
        {
          "title": "Manuelle Health-Überprüfung anstoßen",
          "code": {
            "title": "Endpunkt zur Zustandsprüfung",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "Verschlüsselter Tresor",
      "highlights": [
        "Symmetrische AES-128-CBC Fernet-Verschlüsselung vor dem Speichern in SQLite",
        "Schlüssel-Maskierung: Rohe Schlüssel werden niemals in UI oder Logs angezeigt (z. B. sk-ant...7a9f)",
        "Proaktive Health-Checks: Regelmäßige Überprüfung der Gültigkeit und Quoten bei Providern",
        "Anmeldedaten-Gruppen: Strukturierung in logische Ordner (Produktion, Staging, Backup)"
      ]
    },
    {
      "id": "api-keys",
      "title": "Router-API-Schlüssel & Berechtigungen",
      "group": "management",
      "description": "Erstellen, überwachen und widerrufen Sie Client-Token (sk-router-...) mit individuellen RPM/TPM-Limits und Modell-Whitelists.",
      "subsections": [
        {
          "title": "Client-Schlüssel Parameter",
          "table": {
            "headers": [
              "Feld",
              "Typ",
              "Standard",
              "Beschreibung"
            ],
            "rows": [
              [
                "name",
                "string",
                "Erforderlich",
                "Lesbare Bezeichnung für den Client oder die Anwendung"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (unbegrenzt)",
                "Maximal erlaubte HTTP-Anfragen je 60 Sekunden"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (unbegrenzt)",
                "Maximale Gesamtzahl an Tokens je 60 Sekunden"
              ],
              [
                "allowed_models",
                "string[]",
                "null (alle Modelle)",
                "Liste der für Inferenz erlaubten Modellkennungen"
              ],
              [
                "expires_at",
                "ISO-Zeichenfolge",
                "null (nie)",
                "UTC-Zeitpunkt, ab dem Anfragen HTTP 401 zurückgeben"
              ]
            ]
          }
        }
      ],
      "badge": "Zugriffsverwaltung",
      "highlights": [
        "SHA-256 One-Way-Hash: Geheime Schlüssel werden niemals im Klartext in der Datenbank gespeichert",
        "Ratenbegrenzung: Granulare Limits für Anfragen pro Minute (RPM) und Tokens pro Minute (TPM)",
        "Modell-Whitelist: Beschränken Sie Schlüssel auf ausgewählte Modelle oder Routing-Profile",
        "Automatischer Ablauf: Festlegen von Ablaufdaten für temporäre Test- oder Team-Schlüssel"
      ]
    },
    {
      "id": "proxies",
      "title": "Proxy-Verwaltung & Geo-Tagging",
      "group": "management",
      "description": "Leiten Sie Upstream-Traffic über authentifizierte HTTP- und SOCKS5-Proxies mit Latenz-Benchmarks und Geo-Länder-Tags.",
      "subsections": [
        {
          "title": "Proxy-Format-Beispiele",
          "code": {
            "title": "Unterstützte Proxy-URI-Formate",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "Ausgangsverkehr und Geografie",
      "highlights": [
        "Vollständige Protokollunterstützung: HTTP, HTTPS und SOCKS5 (socks5://user:pass@host:port)",
        "Länder-Tags: ISO-Codes (US, DE, SG, JP) zuweisen, um regionale Anforderungen zu erfüllen",
        "Latenz-Messung: Echtzeit-RTT-Test beim Speichern und bei periodischen Health-Checks",
        "Isolierung pro Anmeldedaten: Dedizierte Proxies einzelnen Schlüsseln oder Providern zuweisen"
      ]
    },
    {
      "id": "backup-restore",
      "title": "Verschlüsseltes Backup & Disaster Recovery",
      "group": "system",
      "description": "Anbieter, ihre Zugangsdaten und optional Proxys als verschlüsseltes JSON exportieren oder importieren.",
      "subsections": [
        {
          "title": "Backup per API exportieren",
          "code": {
            "title": "Endpunkt für verschlüsselte Sicherungen",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "Notfallwiederherstellung",
      "highlights": [
        "Fernet-Verschlüsselung mit PBKDF2-HMAC-SHA256-Schlüssel und einem zufälligen 16-Byte-Salt.",
        "Routing-Profile und Router-API-Schlüssel sind nicht in der Sicherung enthalten.",
        "Den Import vor dem Zusammenführen auf dem Zielserver in der Vorschau prüfen.",
        "Kein Vendor-Lock-in: Nahtlose Migration zwischen VPS-Instanzen, Docker-Containern und Cloud-Zonen"
      ]
    },
    {
      "id": "analytics",
      "title": "Analytik, Logs & Trace-Inspektor",
      "group": "system",
      "description": "Vollständige Traffic-Telemetrie mit Token-Abrechnung, Kostenschätzung, Latenzdiagrammen und interaktiver Waterfall-Trace-Analyse.",
      "subsections": [
        {
          "title": "Log-Eintrags-Schema",
          "table": {
            "headers": [
              "Feld",
              "Typ",
              "Beschreibung"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "Eindeutige Kennung der Inferenzanfrage"
              ],
              [
                "timestamp",
                "ISO 8601",
                "UTC-Zeitpunkt des Anfrageeingangs"
              ],
              [
                "client_key_id",
                "string",
                "ID des autorisierenden Client-API-Schlüssels oder 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "Unveränderter model-Parameter aus der Client-Anfrage"
              ],
              [
                "model_resolved",
                "string",
                "Kanonische Modellkennung und ausführender Anbieter"
              ],
              [
                "status_code",
                "integer",
                "Endgültiger HTTP-Status an den Client, z. B. 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "Gesamte Antwortdauer in Millisekunden"
              ],
              [
                "prompt_tokens",
                "integer",
                "Tokenanzahl der Eingabenachrichten"
              ],
              [
                "completion_tokens",
                "integer",
                "Tokenanzahl der Antwort einschließlich Schlussfolgern"
              ],
              [
                "cost_usd",
                "float",
                "Berechnete Kosten anhand der Tokenpreise des Anbieters"
              ]
            ]
          }
        }
      ],
      "badge": "Beobachtbarkeit",
      "highlights": [
        "Dreifache Token-Abrechnung: Separate Erfassung von Prompt-, Completion- und Reasoning-Tokens",
        "Waterfall-Failover-Inspektor: Schrittweise visuelle Analyse jedes Hops, Timeouts und Wiederholungsversuchs",
        "Kostenschätzung: Echtzeit-Berechnung in USD basierend auf aktuellen Provider-Preisen",
        "Exportierbares Audit-Protokoll: Filtern und Herunterladen von Logs nach Statuscode, Client-Key oder Datum"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "Circuit Breaker & Fehlerisolation",
      "group": "system",
      "description": "Finite-State-Machine, die Anfragen an fehlerhafte oder überlastete Provider stoppt und Clients vor Kaskaden-Timeouts schützt.",
      "subsections": [
        {
          "title": "FSM-Zustandslebenszyklus",
          "table": {
            "headers": [
              "Übergang",
              "Bedingung",
              "Ausgeführte Aktion"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 aufeinanderfolgende Fehler (5xx / Zeitüberschreitung)",
                "Schutzschalter auslösen; Zugangsdaten sperren; 30-Sekunden-Timer starten"
              ],
              [
                "OPEN -> HALF-OPEN",
                "Abkühlzeit von 30 Sekunden abgelaufen",
                "Eine Testanfrage zur Verfügbarkeitsprüfung zulassen"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "Testanfrage erfolgreich mit HTTP 200",
                "Fehlerzähler auf 0 setzen; Zugangsdaten wieder im aktiven Pool verwenden"
              ],
              [
                "HALF-OPEN -> OPEN",
                "Testanfrage fehlgeschlagen oder Zeitlimit überschritten",
                "30-Sekunden-Abkühlzeit neu starten; Zugangsdaten isoliert lassen"
              ]
            ]
          }
        }
      ],
      "badge": "Ausfallsicherheitsmechanismus",
      "highlights": [
        "3 Betriebszustände: CLOSED (gesund), OPEN (isoliert, Traffic umgeleitet), HALF-OPEN (Erholungstest)",
        "Auslösebedingung: Aktivierung nach 5 aufeinanderfolgenden 5xx-Fehlern oder Timeouts",
        "Abkühlphase: Leitet Anfragen für 30 Sekunden um, bevor eine einzelne Probe-Anfrage gesendet wird",
        "Transparent für Clients: Nächster Kandidat in der Fallback-Kette übernimmt sofort ohne Client-Fehler"
      ]
    },
    {
      "id": "api-reference",
      "title": "Vollständige API-Endpunkt-Referenz",
      "group": "system",
      "description": "Vollständiger Index aller öffentlichen Inferenz- und Administrations-REST-Endpunkte des MyAIrouter-Servers.",
      "subsections": [
        {
          "title": "Tabelle öffentlicher und administrativer Endpunkte",
          "table": {
            "headers": [
              "Methode",
              "Pfad",
              "Authentifizierungsschema",
              "Zweck"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "OpenAI-kompatible Text- und Bild-Chatantworten mit Streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "model und input als JSON senden. Die Antwort enthält Audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "model und file als Multipart-Formular senden. Standardmäßig wird JSON zurückgegeben."
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One: Zustand anhand diskreter Kriterien bewerten (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "Alias für den Entscheidungsendpunkt /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "Alle aktiven Modelle, Aliasse, Ausweichrouten und Modelljurys auflisten"
              ],
              [
                "GET",
                "/api/tags",
                "Optional / keine",
                "Ollama-Protokoll: lokale und geroutete Modelle auflisten"
              ],
              [
                "POST",
                "/api/show",
                "Optional / keine",
                "Ollama-Protokoll: Modellarchitektur, Parameter und Lizenz prüfen"
              ],
              [
                "GET",
                "/api/version",
                "Keine",
                "Ollama-Protokoll: gibt das Kompatibilitätsversions-Tag zurück"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "Administratorsitzung / Token",
                "Verschlüsselte Anbieter-Zugangsdaten mit Zustandsmetriken auflisten"
              ],
              [
                "POST",
                "/api/admin/routes",
                "Administratorsitzung / Token",
                "Priority-Fallback-Route erstellen"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "Administratorsitzung / Token",
                "Model-Fusion-Profil erstellen"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "Administratorsitzung / Token",
                "Tokenmengen, Latenzverteilungen und Kosten in Echtzeit abrufen"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "Administratorsitzung / Token",
                "Verschlüsseltes passphrasengeschütztes JSON-Sicherungsarchiv erstellen"
              ]
            ]
          }
        },
        {
          "title": "Sprachsynthese",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "Audiotranskription",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST-Referenz",
      "highlights": [
        "OpenAI-Eingang: /v1/chat/completions, /v1/models (vollständig kompatibel mit allen OpenAI-Clients)",
        "Jev System One Decisions: /v1/systemone, /v1/decisions (diskrete Bewertung & kalibrierte Wahrscheinlichkeiten)",
        "Ollama-Protokoll: /api/tags, /api/show, /api/version",
        "Kernverwaltung: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "System & Gesundheit: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import, /api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "HTTP-Fehlercodes & Fehlerbehebung",
      "group": "system",
      "description": "Detaillierte Aufschlüsselung der vom Router zurückgegebenen HTTP-Statuscodes, JSON-Fehlerformate und Fehlerbehebungsschritte.",
      "subsections": [
        {
          "title": "Katalog der HTTP-Statuscodes",
          "table": {
            "headers": [
              "Status",
              "Fehlername",
              "Wahrscheinliche Ursache",
              "Behebung"
            ],
            "rows": [
              [
                "400",
                "Fehlerhafte Anfrage",
                "Fehlerhafter JSON-Inhalt oder ungültiger Parametertyp",
                "Prüfen Sie JSON-Syntax und Datentypen anhand der API-Spezifikation"
              ],
              [
                "401",
                "Nicht authentifiziert",
                "Fehlender oder ungültiger API-Schlüssel Bearer sk-router-...",
                "Erstellen Sie einen gültigen Client-API-Schlüssel in der Verwaltung und übergeben Sie ihn im Authorization-Header"
              ],
              [
                "403",
                "Zugriff verweigert",
                "Client-Schlüssel vorhanden, aber angefordertes Modell nicht freigegeben",
                "Fügen Sie das Modell zu allowed_models in den Client-Schlüsseleinstellungen hinzu"
              ],
              [
                "404",
                "Nicht gefunden",
                "Die angeforderte Modellkennung fehlt in der Router-Datenbank",
                "Prüfen Sie /v1/models oder erstellen Sie eine Modellzuordnung bzw. Ausweichroute"
              ],
              [
                "422",
                "Nicht verarbeitbare Daten",
                "Pydantic-Validierung der Nutzdatenfelder fehlgeschlagen",
                "Prüfen Sie die Fehlerdetails auf das fehlerhafte Feld und den Typkonflikt"
              ],
              [
                "429",
                "Anfragelimit überschritten",
                "Client überschritt RPM-/TPM-Kontingent oder Anbieter meldete 429",
                "Verringern Sie parallele Anfragen oder erhöhen Sie RPM-/TPM-Grenzen in den Schlüsseleinstellungen"
              ],
              [
                "502",
                "Gateway-Fehler",
                "Alle vorgelagerten Anbieter sind ausgefallen oder lieferten Fehler",
                "Prüfen Sie Anbieter-API-Schlüssel, Netzwerkverbindung und Proxy-Einstellungen"
              ],
              [
                "504",
                "Gateway-Zeitüberschreitung",
                "Der vorgelagerte Anbieter überschritt das Zeitlimit",
                "Erhöhen Sie das Modell-Zeitlimit oder konfigurieren Sie eine Ausweichroute zu einem schnelleren Anbieter (Groq/Cerebras)"
              ]
            ]
          }
        }
      ],
      "badge": "Fehlerbehebung",
      "highlights": [
        "Standardisiertes OpenAI-Fehlerschema: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "Klare Unterscheidung: Trennt Client-Fehler (4xx) sauber von Upstream-Provider-Ausfällen (502/504)",
        "Handlungsorientierte Diagnose: Präzise Meldungen zeigen, ob Quote, Authentifizierung oder Modell fehlten",
        "Ratenlimit-Hinweise: 429-Antworten liefern klare Informationen zur Wiederholung nach RPM/TPM-Überschreitung"
      ]
    },
    {
      "id": "env-config",
      "title": "Umgebungsvariablen & Deployment",
      "group": "system",
      "description": "Konfigurationsoptionen für den produktiven Betrieb von MyAIrouter mit Docker, PostgreSQL, systemd und Sicherheitsrichtlinien.",
      "subsections": [
        {
          "title": "Wichtige Umgebungsvariablen",
          "table": {
            "headers": [
              "Variable",
              "Standard",
              "Erforderlich",
              "Beschreibung"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(beim ersten Start erstellt)",
                "Empfohlen",
                "32-Byte-Base64-Schlüssel zur symmetrischen Fernet-Verschlüsselung aller API-Geheimnisse"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "Nein",
                "Asynchrone SQLAlchemy-Verbindungszeichenfolge, z. B. postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "Nein",
                "IP der Netzwerkschnittstelle für den HTTP-Listener"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "Nein",
                "TCP-Port für Inferenz- und Verwaltungsverkehr"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "Nein",
                "Protokollstufe: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "Nein",
                "Standardwartezeit in Sekunden vor dem Wechsel zum Ersatzanbieter"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "Nein",
                "Erlaubte Ursprünge für CORS-Header"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "Nein",
                "Ziel-URL zur Erkennung und Ansteuerung lokaler Ollama-Modelle"
              ]
            ]
          }
        },
        {
          "title": "Produktions-Docker-Compose-Beispiel",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "Bereitstellung",
      "highlights": [
        "ROUTER_MASTER_KEY: Kritischer 32-Byte-Base64-Schlüssel zur Verschlüsselung aller Anmeldedaten",
        "DATABASE_URL: Wechsel von Standard-SQLite zu hochverfügbarem PostgreSQL",
        "CORS_ORIGINS: Kommagetrennte Liste erlaubter Origins für sicheren Web-Frontend-Zugriff",
        "OLLAMA_BASE_URL: Standard-Erkennungs-URL für den Ollama-Dienst (Standard: http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Erweiterte API- und Admin-Endpunkte",
      "group": "models",
      "description": "Neue Inferenz-, Abrechnungs- und Admin-Endpunkte aus dem Sub2API-Integrationsplan. Nicht unterstützte Vorgänge werden ausdrücklich abgelehnt, bevor sie den Anbieter erreichen.",
      "badge": "Erweiterte API- und Admin-Endpunkte",
      "highlights": [
        "Neue Inferenz-, Abrechnungs- und Admin-Endpunkte aus dem Sub2API-Integrationsplan. Nicht unterstützte Vorgänge werden ausdrücklich abgelehnt, bevor sie den Anbieter erreichen.",
        "Erweiterte API- und Admin-Endpunkte (1)",
        "Erweiterte API- und Admin-Endpunkte (2)",
        "Erweiterte API- und Admin-Endpunkte (3)"
      ],
      "subsections": [
        {
          "title": "Erweiterte API- und Admin-Endpunkte",
          "table": {
            "headers": [
              "Endpunkt",
              "Zugriff",
              "Unterstützte Felder",
              "Fehler / Hinweise"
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
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ]
            ]
          }
        },
        {
          "title": "Erweiterte API- und Admin-Endpunkte",
          "table": {
            "headers": [
              "Endpunkt",
              "Unterstützte Felder",
              "Fehler / Hinweise"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "POST /api/admin/routes/preview",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits"
              ]
            ]
          }
        },
        {
          "title": "Erweiterte API- und Admin-Endpunkte",
          "bullets": [
            "Neue Inferenz-, Abrechnungs- und Admin-Endpunkte aus dem Sub2API-Integrationsplan. Nicht unterstützte Vorgänge werden ausdrücklich abgelehnt, bevor sie den Anbieter erreichen.",
            "Erweiterte API- und Admin-Endpunkte — Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits (1).",
            "Erweiterte API- und Admin-Endpunkte — Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits (2).",
            "Erweiterte API- und Admin-Endpunkte — Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits (3).",
            "Erweiterte API- und Admin-Endpunkte — Detaillierte lokalisierte Beschreibung der Antwortbedingungen und Limits (4)."
          ]
        }
      ]
    }
  ]
};
