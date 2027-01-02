import { examples } from "./examples";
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
      "description": "Wählen Sie ein Modell oder ein Routingprofil. Die Verfügbarkeit hängt von den Anbietern und den Rechten des API-Schlüssels ab.",
      "subsections": [
        {
          "title": "Vergleich der Routing-Modi",
          "table": {
            "headers": [
              "Modus",
              "model / API",
              "Ziel"
            ],
            "rows": [
              [
                "Direktes Routing",
                "provider/model",
                "Modell eines Anbieters"
              ],
              [
                "Priorisierter Ausweichpfad",
                "route/*",
                "Geordnete Modell-/Profilkette"
              ],
              [
                "Modell-Fusion",
                "fusion/*",
                "Modellensemble mit Bewerter"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "Diskrete Entscheidungsbausteine"
              ],
              [
                "Bewertungs-Router",
                "judge/*",
                "Ein Bewertungsmodell wählt vor der Generierung einen Kandidaten aus."
              ],
              [
                "Gespeicherte Anweisung",
                "prompt/*",
                "Wendet eine gespeicherte Anweisung auf das konfigurierte Ziel an."
              ]
            ]
          }
        }
      ],
      "badge": "Kernarchitektur",
      "highlights": [
        "Sichere Schlüsselverwaltung: AES-128-CBC Fernet-Verschlüsselung mit ROUTER_MASTER_KEY"
      ]
    },
    {
      "id": "quickstart",
      "title": "Schnellstart-Anleitung",
      "group": "intro",
      "description": "Erstellen Sie einen API-Schlüssel für den Router. Ersetzen Sie <ROUTER_API_KEY> durch diesen Schlüssel und <MODEL_ID> durch eine ID aus GET /v1/models. Die Anfrage kann das Anbieterkontingent belasten.",
      "subsections": [
        {
          "title": "1. cURL Schnellstart",
          "code": {
            "title": "Chatantwort per cURL",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python-Client (Streaming)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "OpenAI-Client in TypeScript",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "Modell-ID",
                "openai/gpt-oss-20b",
                "Wählen Sie den Anbieter über die vollständige ID aus /v1/models. Eine kurze Modell-ID kann bei mehreren Anbietern vorkommen."
              ],
              [
                "Mit Anbieterkennung",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "Bewertungs-Router",
                "judge/<slug>",
                "Ein Bewertungsmodell wählt vor der Generierung einen Kandidaten aus."
              ],
              [
                "Gespeicherte Anweisung",
                "prompt/<slug>",
                "Wendet eine gespeicherte Anweisung auf das konfigurierte Ziel an."
              ]
            ]
          }
        },
        {
          "title": "Modelltypen",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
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
          "title": "cURL · Router-Schlüssel oder Admin-Sitzung",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "Bewertungen & Benchmarks",
      "group": "models",
      "description": "Bewertungen und Preise hängen von den verfügbaren Daten ab. Fehlende Werte bedeuten nicht null.",
      "subsections": [
        {
          "title": "Benchmark-Metriken",
          "table": {
            "headers": [
              "Messgröße",
              "Feld",
              "Bedeutung"
            ],
            "rows": [
              [
                "Qualitätsindex",
                "intelligence_index",
                "Gesamtindex für Programmierung, Mathematik, Schlussfolgern und Anweisungsbefolgung"
              ],
              [
                "Ausgabegeschwindigkeit",
                "speed_tokens_per_sec",
                "Mediane Streaming-Geschwindigkeit bei realen Aufgaben"
              ],
              [
                "Kontextfenster",
                "context_length",
                "Maximaler von der Modellarchitektur unterstützter Eingabekontext"
              ],
              [
                "Preis je 1 Mio. Tokens",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "Benötigt der Adapter ein Tokenbudget, berechnet der Router es aus reasoning_effort. Die Unterstützung hängt vom Modell ab.",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "Denk-Anfrage per cURL",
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
      "badge": "Denkaufwand"
    },
    {
      "id": "direct-routing",
      "title": "Direct-Routing-Engine",
      "group": "routing",
      "description": "Wählen Sie den Anbieter über die vollständige ID aus /v1/models. Eine kurze Modell-ID kann bei mehreren Anbietern vorkommen.",
      "subsections": [
        {
          "title": "Direct-Routing Codebeispiel",
          "code": {
            "title": "Anfragen mit direktem Routing",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "Adaptive wählt das am wenigsten ausgelastete Profil innerhalb einer Priorität."
              ],
              [
                "Verschachtelte Profile",
                "candidate_type=\"profile\", target_profile_id",
                "Erlaubt gemeinsame Basiswarteschlangen, z. B. route/standard in route/premium"
              ],
              [
                "Zugangsdaten-Gruppen",
                "credential_group=\"team\"",
                "Beschränkt Alternativen auf Teamschlüssel oder nutzt den gesamten Anbieterpool"
              ],
              [
                "Überschreibungen",
                "temperature, thinking_effort",
                "Passt jeden Ausweichschritt unabhängig von der Anfrage an"
              ]
            ]
          },
          "description": "Routingstrategien (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "Verschachtelte Ketten"
    },
    {
      "id": "fusion",
      "title": "Modell-Fusion (KI-Ensembles)",
      "group": "routing",
      "description": "Das Bewertungsmodell kombiniert oder wählt Entwürfe aus. Eine Anfrage kann mehrere Anbieteraufrufe auslösen.",
      "subsections": [
        {
          "title": "Streaming-Deliberation Beispiel",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "Modell-Fusion",
                "synthesize",
                "Das Bewertungsmodell kombiniert oder wählt Entwürfe aus. Eine Anfrage kann mehrere Anbieteraufrufe auslösen."
              ],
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
      "description": "Senden Sie state und ein questions-Objekt mit den Frage-IDs als Schlüssel. Die Ergebnisse stehen unter denselben IDs in answers. Die Ausführung kann nativ oder emuliert sein.",
      "subsections": [
        {
          "title": "Entscheidungsprimitive & Bewertungsrubriken",
          "table": {
            "headers": [
              "Grundbaustein",
              "Typ",
              "Ausgabestruktur"
            ],
            "rows": [
              [
                "choice",
                "Kategorial",
                "choice, probabilities"
              ],
              [
                "score",
                "Numerisch",
                "score, probabilities"
              ],
              [
                "noul",
                "Boolesch",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "REST-API-Spezifikation (POST /v1/systemone)",
          "code": {
            "title": "System-One-Entscheidungsanfrage",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Playground-Studio & Visuelle Presets",
          "bullets": [
            "State-Kontext-Editor: Bereitstellung von Kontextdaten (Benutzerprofile, Audit-Logs, Code-Diffs, Finanztransaktionen oder Richtlinientexte).",
            "Visueller Fragen-Builder: Fragen hinzufügen, Primitive (choice, score, noul) auswählen und Optionen konfigurieren oder direkt im Raw JSON editieren."
          ]
        }
      ],
      "badge": "⚡ System-One-Entscheidungen",
      "highlights": [
        "3 Entscheidungsprimitive: Choice (kategoriale Verteilung), Score (quantitative Metrik) und Noul (binäre Aussage)"
      ]
    },
    {
      "id": "providers",
      "title": "Unterstützte Provider & Keyless-Modus",
      "group": "management",
      "description": "Benutzerdefinierte Base-URLs für vLLM, LM Studio und OpenAI-kompatible Gateways",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "Nein",
                "Ja (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "Anbieter",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "Mehrere Anbieter",
      "highlights": [
        "Keyless-Modus: Lokale Ollama (http://localhost:11434) ohne Schein-API-Schlüssel verbinden",
        "Dedizierte HTTP/SOCKS5-Proxy-Bindung pro Provider-Anmeldedaten"
      ]
    },
    {
      "id": "credentials",
      "title": "Upstream-Anmeldedaten & Key-Vault",
      "group": "management",
      "description": "Zugangsdaten werden mit ROUTER_MASTER_KEY verschlüsselt. Ein Profiltest kann den Anbieter kontaktieren.",
      "subsections": [
        {
          "title": "Zugangsdaten",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "Profilprüfungen löschen nur INVALID; Ratenlimits bleiben bestehen."
          ]
        }
      ],
      "badge": "Verschlüsselter Tresor",
      "highlights": [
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
                "[\"*\"]",
                "Liste der für Inferenz erlaubten Modellkennungen"
              ],
              [
                "expiration_date",
                "ISO-Zeichenfolge",
                "null (nie)",
                "UTC-Zeitpunkt, ab dem Anfragen HTTP 401 zurückgeben"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "Priorisierter Ausweichpfad"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "Modell-Fusion"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "Bewertungs-Router"
              ]
            ]
          }
        }
      ],
      "badge": "Zugriffsverwaltung",
      "highlights": [
        "Ratenbegrenzung: Granulare Limits für Anfragen pro Minute (RPM) und Tokens pro Minute (TPM)",
        "Automatischer Ablauf: Festlegen von Ablaufdaten für temporäre Test- oder Team-Schlüssel"
      ]
    },
    {
      "id": "proxies",
      "title": "Proxy-Verwaltung & Geo-Tagging",
      "group": "management",
      "description": "Dedizierte HTTP/SOCKS5-Proxy-Bindung pro Provider-Anmeldedaten",
      "subsections": [
        {
          "title": "Proxy-Format-Beispiele",
          "code": {
            "title": "Unterstützte Proxy-URI-Formate",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "Ausgangsverkehr und Geografie",
      "highlights": [
        "Vollständige Protokollunterstützung: HTTP, HTTPS und SOCKS5 (socks5://user:pass@host:port)",
        "Länder-Tags: ISO-Codes (US, DE, SG, JP) zuweisen, um regionale Anforderungen zu erfüllen"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "Notfallwiederherstellung",
      "highlights": [
        "Fernet-Verschlüsselung mit PBKDF2-HMAC-SHA256-Schlüssel und einem zufälligen 16-Byte-Salt.",
        "Routing-Profile und Router-API-Schlüssel sind nicht in der Sicherung enthalten.",
        "Den Import vor dem Zusammenführen auf dem Zielserver in der Vorschau prüfen."
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "Analyse",
      "description": "Filtern Sie in der Analyse nach Anbieter, Modell und Streaming-Modus. Öffnen Sie die gefilterten Protokolle, um die einzelnen Versuche zu prüfen.",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "Prüfen Sie Fehler und Nutzung in der Konsole. Schätzungen sind keine Abrechnung; Inhaltsprotokollierung ist standardmäßig aus.",
          "table": {
            "headers": [
              "Feld",
              "Bedeutung"
            ],
            "rows": [
              [
                "request_id",
                "Anfrage-ID"
              ],
              [
                "requested_model",
                "Angefordertes Modell"
              ],
              [
                "status",
                "Ergebnisstatus"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "Latenz in Millisekunden"
              ],
              [
                "input_tokens + output_tokens",
                "Token insgesamt"
              ],
              [
                "estimated_cost_usd",
                "Geschätzte Kosten in USD"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "Circuit Breaker",
      "description": "Die Verfügbarkeit hängt von Limits für Zugangsdaten, Modell, Projekt und Proxy ab.",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "Nach Ablauf ist ein erneuter Versuch möglich; Erfolg stellt den Normalzustand wieder her. Standard: 3 wiederholbare Fehler, 60 Sekunden Sperre.",
          "table": {
            "headers": [
              "Status",
              "Bedeutung"
            ],
            "rows": [
              [
                "HEALTHY",
                "Nach erfolgreichen Anfragen verfügbar"
              ],
              [
                "DEGRADED",
                "Fehler erkannt"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "Zeitweilige Sperre oder Ratenbegrenzung"
              ],
              [
                "INVALID",
                "Authentifizierung fehlgeschlagen; Zugangsdaten korrigieren"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "API-Referenz",
      "group": "system",
      "description": "Das vollständige HTTP-Schema finden Sie auf diesem Server unter /openapi.json.",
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
                "Router-Schlüssel oder Admin-Sitzung",
                "OpenAI-kompatible Text- und Bild-Chatantworten mit Streaming"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Router-Schlüssel oder Admin-Sitzung",
                "model und input als JSON senden. Die Antwort enthält Audio."
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Router-Schlüssel oder Admin-Sitzung",
                "model und file als Multipart-Formular senden. Standardmäßig wird JSON zurückgegeben."
              ],
              [
                "POST",
                "/v1/systemone",
                "Router-Schlüssel oder Admin-Sitzung",
                "Jev System One: Zustand anhand diskreter Kriterien bewerten (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Router-Schlüssel oder Admin-Sitzung",
                "Alias für den Entscheidungsendpunkt /v1/systemone"
              ],
              [
                "GET",
                "/v1/models",
                "Router-Schlüssel oder Admin-Sitzung",
                "Alle aktiven Modelle, Aliasse, Ausweichrouten und Modelljurys auflisten"
              ],
              [
                "POST",
                "/v1/messages",
                "Router-Schlüssel oder Admin-Sitzung",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "Router-Schlüssel oder Admin-Sitzung",
                "Ungültige Eingaben oder nicht unterstützte Modelle: 400; Vektoren werden nicht protokolliert."
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "Router-Schlüssel oder Admin-Sitzung",
                "Liefert geschätzte input_tokens ohne Provider-Aufruf."
              ],
              [
                "GET",
                "/v1/usage",
                "Router-Schlüssel erforderlich",
                "Nur Summen dieses Schlüssels; Zeitzone erforderlich, höchstens 366 Tage."
              ],
              [
                "POST",
                "/v1/responses",
                "Router-Schlüssel oder Admin-Sitzung",
                "Zustandsbehaftete Optionen werden abgelehnt; vollständige Eingabe erneut senden."
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Bearer-Router-Schlüssel erforderlich",
                "Ungültiger Schlüssel schließt mit 4401; ein Verbindungsabbruch wiederholt die Generierung nicht."
              ],
              [
                "GET / POST",
                "/api/tags",
                "Router-Schlüssel oder Admin-Sitzung",
                "Gibt alle aktiven Modelle und Routingprofile als Ollama-Tags zurück"
              ],
              [
                "POST",
                "/api/show",
                "Router-Schlüssel oder Admin-Sitzung",
                "Gibt Modellparameter, Vorlageninformationen und Kontextlänge zurück"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "Keine",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "Sprachsynthese",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "Audiotranskription",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "REST-Referenz",
      "highlights": [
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
                "503",
                "Dienst nicht verfügbar",
                "Kein Kandidat verfügbar",
                "Prüfen Sie die Verfügbarkeit der Profile und versuchen Sie es nach der Wartezeit erneut."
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
        "Handlungsorientierte Diagnose: Präzise Meldungen zeigen, ob Quote, Authentifizierung oder Modell fehlten"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "Umgebung",
      "description": "Konfigurieren Sie .env im Projektverzeichnis und schützen Sie Geheimnisse.",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "Variable",
              "Zweck"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "Verschlüsselungsschlüssel; Sicherung aufbewahren"
              ],
              [
                "ADMIN_PASSWORD",
                "Admin-Passwort (mindestens 12 Zeichen)"
              ],
              [
                "JWT_SECRET",
                "JWT-Geheimnis (mindestens 32 Zeichen)"
              ],
              [
                "FINGERPRINT_SALT",
                "Eindeutiger Fingerprint-Salt (mindestens 16 Zeichen)"
              ],
              [
                "DATABASE_URL",
                "Datenbank-URL; relative SQLite-Pfade hängen vom Arbeitsverzeichnis ab"
              ],
              [
                "COOKIE_SECURE",
                "Sichere Cookies; false nur für lokales HTTP"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "Erweiterte Endpunkte",
      "group": "system",
      "description": "Inferenz, Nutzung und Administrator-Diagnose.",
      "subsections": [
        {
          "title": "Inferenz",
          "table": {
            "headers": [
              "Endpunkt",
              "Authentifizierung",
              "Felder",
              "Hinweise"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "Router-Schlüssel oder Admin-Sitzung",
                "model, input, encoding_format=float, dimensions, user",
                "Ungültige Eingaben oder nicht unterstützte Modelle: 400; Vektoren werden nicht protokolliert."
              ],
              [
                "POST /v1/messages/count_tokens",
                "Router-Schlüssel oder Admin-Sitzung",
                "model, max_tokens, messages, system, tools",
                "Liefert geschätzte input_tokens ohne Provider-Aufruf."
              ],
              [
                "GET /v1/usage",
                "Router-Schlüssel erforderlich",
                "start, end (ISO-8601)",
                "Nur Summen dieses Schlüssels; Zeitzone erforderlich, höchstens 366 Tage."
              ],
              [
                "POST /v1/responses",
                "Router-Schlüssel oder Admin-Sitzung",
                "model, input, tools, store=false, stream",
                "Zustandsbehaftete Optionen werden abgelehnt; vollständige Eingabe erneut senden."
              ],
              [
                "WebSocket /v1/responses",
                "Bearer-Router-Schlüssel erforderlich",
                "ResponsesRequest, response.cancel",
                "Ungültiger Schlüssel schließt mit 4401; ein Verbindungsabbruch wiederholt die Generierung nicht."
              ]
            ]
          }
        },
        {
          "title": "Admin-Diagnose",
          "table": {
            "headers": [
              "Endpunkt",
              "Zweck",
              "Wirkung"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "Fähigkeiten eines Profils prüfen",
                "Verbraucht Provider-Kontingent; ändert keinen Modellzugriff"
              ],
              [
                "POST /api/admin/routes/preview",
                "Kandidaten und Ausschlussgründe anzeigen",
                "Schreibgeschützter Schnappschuss; keine Provider-Aufrufe oder Reservierungen"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "Provider-Zustand und TTFT",
                "Liest nur gespeicherte Logs"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Proxy-Abklingzeiten",
                "Schreibgeschützte Ansicht"
              ]
            ]
          }
        },
        {
          "title": "Routing",
          "bullets": [
            "Profilprüfungen löschen nur INVALID; Ratenlimits bleiben bestehen.",
            "Aktive Circuit-Breaker-Limits überstehen Neustarts.",
            "Adaptive wählt das am wenigsten ausgelastete Profil innerhalb einer Priorität.",
            "Affinität über prompt_cache_key übergeht die Verfügbarkeit nicht.",
            "Die Warteschlange ist optional; MYAIROUTER_ADMISSION_QUEUE_SECONDS ist standardmäßig 0."
          ]
        }
      ]
    }
  ]
};
