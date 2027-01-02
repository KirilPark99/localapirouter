import { examples } from "./examples";
import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const ja: DocContent = {
  "ui": {
    "searchPlaceholder": "ドキュメントを検索（例: Ollama、Fallback、Fusion、APIキー）...",
    "noSectionsFound": "一致するセクションが見つかりません。",
    "prevSection": "前のセクション",
    "nextSection": "次のセクション",
    "copied": "コピー完了！",
    "copy": "コードをコピー",
    "endpoints": "エンドポイント",
    "tocTitle": "目次"
  },
  "sections": [
    {
      "id": "overview",
      "title": "システム概要",
      "group": "intro",
      "description": "モデルまたはルーティングプロファイルを選択します。利用できる機能はプロバイダーと API キーの権限によって異なります。",
      "subsections": [
        {
          "title": "ルーティングモードの比較",
          "table": {
            "headers": [
              "モード",
              "model / API",
              "対象"
            ],
            "rows": [
              [
                "直接ルーティング",
                "provider/model",
                "単一プロバイダーのモデル"
              ],
              [
                "優先フォールバック",
                "route/*",
                "モデル／プロファイルの順序付きチェーン"
              ],
              [
                "モデル融合 (Fusion)",
                "fusion/*",
                "複数モデル＋評価モデル"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "離散的な決定プリミティブ"
              ],
              [
                "評価ルーター",
                "judge/*",
                "生成前に判定モデルが候補を選びます。"
              ],
              [
                "保存済みプロンプト",
                "prompt/*",
                "設定した対象に保存済みのプロンプトを適用します。"
              ]
            ]
          }
        }
      ],
      "badge": "基本構成",
      "highlights": [
        "強固なセキュリティ：ROUTER_MASTER_KEY による AES-128-CBC 暗号化"
      ]
    },
    {
      "id": "quickstart",
      "title": "クイックスタート",
      "group": "intro",
      "description": "ルーターの API キーを作成し、<ROUTER_API_KEY> をそのキーで、<MODEL_ID> を GET /v1/models で取得した ID で置き換えます。リクエストによりプロバイダーの利用枠を消費する場合があります。",
      "subsections": [
        {
          "title": "1. cURL クイックスタート",
          "code": {
            "title": "cURL によるチャット生成",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python クライアント（ストリーミング）",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript の OpenAI クライアント",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
    },
    {
      "id": "models",
      "title": "モデルのアドレッシングと解決",
      "group": "models",
      "description": "柔軟なマルチモードアドレッシング：正規スラッグ、プロバイダー修飾子、フォールバックルート、フュージョン審査団。",
      "subsections": [
        {
          "title": "アドレッシングの階層",
          "table": {
            "headers": [
              "指定方法",
              "リクエスト例",
              "ルーティング動作"
            ],
            "rows": [
              [
                "モデル ID",
                "openai/gpt-oss-20b",
                "プロバイダーを指定するには /v1/models の完全な ID を使います。短いモデル ID は複数のプロバイダーで共通の場合があります。"
              ],
              [
                "プロバイダー指定",
                "groq/openai/gpt-oss-20b",
                "指定した上流プロバイダーでのみ実行します"
              ],
              [
                "ルートプロファイル",
                "route/coding-fallback",
                "429/5xx エラー時に多段階の優先フォールバックを実行します"
              ],
              [
                "融合プロファイル",
                "fusion/code-jury",
                "複数モデルを並列実行し、評価モデルが結果を統合します"
              ],
              [
                "評価ルーター",
                "judge/<slug>",
                "生成前に判定モデルが候補を選びます。"
              ],
              [
                "保存済みプロンプト",
                "prompt/<slug>",
                "設定した対象に保存済みのプロンプトを適用します。"
              ]
            ]
          }
        },
        {
          "title": "モデルの種類",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
          ]
        }
      ],
      "badge": "指定方法"
    },
    {
      "id": "ollama",
      "title": "Ollama API 互換性",
      "group": "models",
      "description": "Ollama 互換のエンドポイントでモデルの一覧や詳細を取得できます。推論には OpenAI 互換 API を使用してください。",
      "subsections": [
        {
          "title": "cURL · ルーターキーまたは管理者セッション",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
          }
        },
        {
          "title": "サポートされる Ollama エンドポイント",
          "table": {
            "headers": [
              "エンドポイント",
              "メソッド",
              "説明"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "有効な全モデルとルーティングプロファイルを Ollama タグ形式で返します"
              ],
              [
                "/api/show",
                "POST",
                "モデルの詳細パラメーター、テンプレート情報、コンテキスト長を返します"
              ],
              [
                "/api/version",
                "GET",
                "ゲートウェイの互換バージョン情報を返します"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "レーティングとベンチマーク",
      "group": "models",
      "description": "評価と料金は利用可能なデータに基づきます。値がない場合はゼロとは限りません。",
      "subsections": [
        {
          "title": "ベンチマーク指標",
          "table": {
            "headers": [
              "指標",
              "フィールド",
              "意味"
            ],
            "rows": [
              [
                "品質指標",
                "intelligence_index",
                "コーディング、数学、推論、指示遵守に基づく総合知能指標"
              ],
              [
                "出力速度",
                "speed_tokens_per_sec",
                "実際の負荷で測定したストリーミング生成速度の中央値"
              ],
              [
                "コンテキスト長",
                "context_length",
                "モデルの構造が対応する入力コンテキストの最大長"
              ],
              [
                "100万トークンの料金",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
              ]
            ]
          }
        }
      ],
      "badge": "ベンチマーク"
    },
    {
      "id": "model-limits",
      "title": "API 制限とクォータ",
      "group": "models",
      "description": "2層構造のレート制限：認証情報ごとのRPM/TPM制限で上流アカウントを保護し、クライアント利用を細かく制御。",
      "subsections": [
        {
          "title": "2層制限の仕組み",
          "table": {
            "headers": [
              "層",
              "対象",
              "設定可能なパラメーター",
              "制限到達時の動作"
            ],
            "rows": [
              [
                "上流層",
                "プロバイダー認証情報",
                "RPM 制限、TPM 制限、最大同時実行数",
                "使用中のキーをスキップし、次の正常で利用可能なキーへ転送します"
              ],
              [
                "クライアントルーター層",
                "ルーター API キー",
                "RPM、TPM、総リクエスト割当、有効期限",
                "クライアントへ HTTP 429（リクエスト過多）を返します"
              ]
            ]
          }
        }
      ],
      "badge": "割当と RPM"
    },
    {
      "id": "thinking-cot",
      "title": "思考レベル (CoT)",
      "group": "routing",
      "description": "必要に応じてルーターが reasoning_effort をトークン予算に換算します。対応状況はモデルによって異なります。",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "cURL による推論リクエスト",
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
      "badge": "推論の強度"
    },
    {
      "id": "direct-routing",
      "title": "ダイレクトルーティング",
      "group": "routing",
      "description": "プロバイダーを指定するには /v1/models の完全な ID を使います。短いモデル ID は複数のプロバイダーで共通の場合があります。",
      "subsections": [
        {
          "title": "ダイレクト指定のコード例",
          "code": {
            "title": "直接ルーティングのリクエスト",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
    },
    {
      "id": "priority-fallback",
      "title": "優先度とフォールバックチェーン",
      "group": "routing",
      "description": "429 レート制限や 5xx 障害発生時に自動切り替えを行う多層フォールバックキュー。入れ子プロファイルやキーグループに対応。",
      "subsections": [
        {
          "title": "フォールバックの動作原理",
          "table": {
            "headers": [
              "機能",
              "設定",
              "利点"
            ],
            "rows": [
              [
                "候補の順序",
                "priority_order",
                "Adaptive は同じ優先度の中で最も空いているプロファイルを選びます。"
              ],
              [
                "入れ子のプロファイル",
                "candidate_type=\"profile\", target_profile_id",
                "基本キューを共有できます（例：route/premium 内に route/standard を組み込む）"
              ],
              [
                "認証情報グループ",
                "credential_group=\"team\"",
                "代替候補をチームのキーに限定するか、プロバイダーの全プールを使います"
              ],
              [
                "上書き設定",
                "temperature, thinking_effort",
                "リクエストとは独立して各フォールバック段階の動作を調整します"
              ]
            ]
          },
          "description": "ルーティング戦略 (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "入れ子のチェーン"
    },
    {
      "id": "fusion",
      "title": "モデル融合 (Model Fusion)",
      "group": "routing",
      "description": "判定モデルが回答案を統合または選択します。1 件のリクエストでプロバイダーが複数回呼び出される場合があります。",
      "subsections": [
        {
          "title": "審査思考ストリーミングの例",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
          }
        },
        {
          "title": "Judge 戦略の比較",
          "table": {
            "headers": [
              "戦略",
              "ID",
              "動作原理"
            ],
            "rows": [
              [
                "モデル融合 (Fusion)",
                "synthesize",
                "判定モデルが回答案を統合または選択します。1 件のリクエストでプロバイダーが複数回呼び出される場合があります。"
              ],
              [
                "N件から最良を選択",
                "best_of_n",
                "候補の草稿を比較し、最高評価の完全な回答を選びます"
              ],
              [
                "合意",
                "consensus",
                "優れた点を組み合わせ、相違を解消して統一した回答を作ります"
              ],
              [
                "批評と書き直し",
                "critique_and_rewrite",
                "各草稿の弱点を評価し、より優れた包括的な回答を作ります"
              ]
            ]
          }
        }
      ],
      "badge": "AI アンサンブル"
    },
    {
      "id": "jev-systemone",
      "title": "Jev（System One）意思決定エンジン",
      "group": "routing",
      "description": "state と質問 ID をキーにした questions オブジェクトを送信します。answers から同じ ID で結果を取得します。実行方式はネイティブまたはエミュレーションです。",
      "subsections": [
        {
          "title": "意思決定プリミティブと評価ルーブリック",
          "table": {
            "headers": [
              "プリミティブ",
              "種別",
              "出力構造"
            ],
            "rows": [
              [
                "choice",
                "カテゴリ型",
                "choice, probabilities"
              ],
              [
                "score",
                "数値型",
                "score, probabilities"
              ],
              [
                "noul",
                "真偽値型",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "REST API 仕様 (POST /v1/systemone)",
          "code": {
            "title": "System One 決定リクエスト",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "Playground スタジオとプリセット機能",
          "bullets": [
            "Stateコンテキスト入力：ユーザー履歴、監査ログ、コード差分、金融取引情報、セキュリティ規約などの文脈を柔軟に入力。",
            "ビジュアル質問ビルダー：質問項目の追加、プリミティブ型（choice、score、noul）の選択、選択肢の設定をGUIで行え、Raw JSONの直接編集も可能。"
          ]
        }
      ],
      "badge": "⚡ System One の決定",
      "highlights": [
        "3つの意思決定プリミティブ：Choice（カテゴリカル確率分布）、Score（定量的評価点）、Noul（ブール判定）"
      ]
    },
    {
      "id": "providers",
      "title": "対応プロバイダーとKeylessモード",
      "group": "management",
      "description": "vLLM、LM Studio、OpenAI互換の企業内エンドポイント向けのカスタムBase URL設定",
      "subsections": [
        {
          "title": "プロバイダー機能マトリクス",
          "table": {
            "headers": [
              "プロバイダー",
              "ID",
              "既定のベース URL",
              "キー不要",
              "ストリーミング"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Google Gemini",
                "google",
                "https://generativelanguage.googleapis.com",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "いいえ",
                "はい (SSE)"
              ]
            ]
          }
        },
        {
          "title": "プロバイダー",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "複数プロバイダー",
      "highlights": [
        "Keylessモード：ローカルOllama（http://localhost:11434）をダミーキー不要で直接連携",
        "プロバイダー認証情報ごとに専用のHTTP/SOCKS5プロキシを設定可能"
      ]
    },
    {
      "id": "credentials",
      "title": "上流プロバイダー認証情報と暗号化保管庫",
      "group": "management",
      "description": "認証情報は ROUTER_MASTER_KEY で暗号化されます。プロファイルのテスト時にプロバイダーへ接続する場合があります。",
      "subsections": [
        {
          "title": "認証情報・キー",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "プロファイル確認で解除されるのは INVALID のみで、レート制限は残ります。"
          ]
        }
      ],
      "badge": "暗号化保管庫",
      "highlights": [
        "認証情報グループ：本番環境、ステージング、バックアッププールなどのフォルダ分類"
      ]
    },
    {
      "id": "api-keys",
      "title": "クライアントAPIキーとアクセス権限",
      "group": "management",
      "description": "クライアント用アクセストークン（sk-router-...）の発行・監視・失効管理。キーごとのRPM/TPM制限やモデル許可リストを設定可能。",
      "subsections": [
        {
          "title": "クライアントキー パラメータ仕様",
          "table": {
            "headers": [
              "フィールド",
              "種別",
              "既定",
              "説明"
            ],
            "rows": [
              [
                "name",
                "string",
                "必須",
                "クライアントまたはアプリの分かりやすい名前"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null（無制限）",
                "60 秒間に許可する HTTP リクエストの上限"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null（無制限）",
                "60 秒間に許可するトークン総数の上限"
              ],
              [
                "allowed_models",
                "string[]",
                "[\"*\"]",
                "推論を許可するモデル識別子の配列"
              ],
              [
                "expiration_date",
                "ISO 文字列",
                "null（期限なし）",
                "以降のリクエストが HTTP 401 になる UTC 時刻"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "優先フォールバック"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "モデル融合 (Fusion)"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "評価ルーター"
              ]
            ]
          }
        }
      ],
      "badge": "アクセス管理",
      "highlights": [
        "レート制限：分あたりリクエスト数（RPM）と分あたりトークン数（TPM）を個別制御",
        "有効期限（TTL）：一時的な開発チームやデモ用に自動失効日時を設定可能"
      ]
    },
    {
      "id": "proxies",
      "title": "プロキシ管理と地域タグルーティング",
      "group": "management",
      "description": "プロバイダー認証情報ごとに専用のHTTP/SOCKS5プロキシを設定可能",
      "subsections": [
        {
          "title": "プロキシ接続文字列の形式例",
          "code": {
            "title": "対応するプロキシ URI 形式",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "送信経路と地域",
      "highlights": [
        "全プロトコル対応：HTTP、HTTPS、SOCKS5（socks5://user:pass@host:port）を完全サポート",
        "国・地域タグ設定：ISO国コード（US, DE, SG, JP）を指定して各社の地域制限をスマートに回避"
      ]
    },
    {
      "id": "backup-restore",
      "title": "暗号化バックアップとディザスタリカバリ",
      "group": "system",
      "description": "プロバイダー、上流の認証情報、必要に応じてプロキシを暗号化 JSON でエクスポート・インポートできます。",
      "subsections": [
        {
          "title": "API経由でのバックアップ暗号化エクスポート",
          "code": {
            "title": "暗号化バックアップのエンドポイント",
            "lang": "bash",
            "content": examples.backup
          }
        }
      ],
      "badge": "災害復旧",
      "highlights": [
        "ランダムな16バイトのソルトと PBKDF2-HMAC-SHA256 で鍵を導出し、Fernet で暗号化します。",
        "ルーティングプロファイルとルーターの API キーはバックアップに含まれません。",
        "対象サーバーに取り込む前に、インポート内容をプレビューできます。"
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "分析",
      "description": "分析画面でプロバイダー、モデル、ストリーミングの有無を指定し、絞り込んだログを開くと各試行の詳細を確認できます。",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "コンソールでエラーと使用量を確認してください。推定値は請求額ではなく、内容の記録は既定で無効です。",
          "table": {
            "headers": [
              "項目",
              "意味"
            ],
            "rows": [
              [
                "request_id",
                "リクエスト ID"
              ],
              [
                "requested_model",
                "要求されたモデル"
              ],
              [
                "status",
                "結果の状態"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "遅延（ミリ秒）"
              ],
              [
                "input_tokens + output_tokens",
                "トークン合計"
              ],
              [
                "estimated_cost_usd",
                "推定費用（USD）"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "サーキットブレーカー",
      "description": "利用可否は認証情報、モデル、プロジェクト、プロキシの制限に依存します。",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "待機終了後に再試行でき、成功すると正常状態に戻ります。既定値は再試行可能エラー3回、待機60秒です。",
          "table": {
            "headers": [
              "状態",
              "意味"
            ],
            "rows": [
              [
                "HEALTHY",
                "リクエスト成功後に利用可能"
              ],
              [
                "DEGRADED",
                "エラーを検出"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "一時的な待機またはレート制限"
              ],
              [
                "INVALID",
                "認証失敗。認証情報を修正"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "API リファレンス",
      "group": "system",
      "description": "このサーバーの /openapi.json で HTTP スキーマ全体を確認できます。",
      "subsections": [
        {
          "title": "公開および管理者向けエンドポイント仕様表",
          "table": {
            "headers": [
              "メソッド",
              "パス",
              "認証方式",
              "用途"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "ルーターキーまたは管理者セッション",
                "OpenAI 互換のテキスト・画像チャット生成（ストリーミング対応）"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "ルーターキーまたは管理者セッション",
                "model と input を JSON で送信します。応答は音声データです。"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "ルーターキーまたは管理者セッション",
                "model と file を multipart フォームで送信します。既定の応答形式は JSON です。"
              ],
              [
                "POST",
                "/v1/systemone",
                "ルーターキーまたは管理者セッション",
                "Jev System One 決定エンジン：離散基準で状態を評価（choice、score、noul）"
              ],
              [
                "POST",
                "/v1/decisions",
                "ルーターキーまたは管理者セッション",
                "決定評価エンドポイント /v1/systemone の別名"
              ],
              [
                "GET",
                "/v1/models",
                "ルーターキーまたは管理者セッション",
                "有効なモデル、別名、フォールバックルート、融合評価グループを一覧表示"
              ],
              [
                "POST",
                "/v1/messages",
                "ルーターキーまたは管理者セッション",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "ルーターキーまたは管理者セッション",
                "無効な入力または非対応モデルは 400。ベクトルはログに記録されません。"
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "ルーターキーまたは管理者セッション",
                "プロバイダーを呼ばずに推定 input_tokens を返します。"
              ],
              [
                "GET",
                "/v1/usage",
                "ルーターキー必須",
                "このキーの集計のみ。タイムゾーン必須、最大 366 日。"
              ],
              [
                "POST",
                "/v1/responses",
                "ルーターキーまたは管理者セッション",
                "状態を保持するオプションは拒否されます。入力全体を再送してください。"
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Bearer ルーターキー必須",
                "無効なキーでは 4401 で切断。切断時に生成を再実行しません。"
              ],
              [
                "GET / POST",
                "/api/tags",
                "ルーターキーまたは管理者セッション",
                "有効な全モデルとルーティングプロファイルを Ollama タグ形式で返します"
              ],
              [
                "POST",
                "/api/show",
                "ルーターキーまたは管理者セッション",
                "モデルの詳細パラメーター、テンプレート情報、コンテキスト長を返します"
              ],
              [
                "GET",
                "/api/version",
                "なし",
                "Ollama プロトコル：互換バージョンタグを返す"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "管理者セッション／トークン",
                "暗号化された上流認証情報と稼働指標を一覧表示"
              ],
              [
                "POST",
                "/api/admin/routes",
                "管理者セッション／トークン",
                "Priority Fallback ルートを作成"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "管理者セッション／トークン",
                "Model Fusion プロファイルを作成"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "管理者セッション／トークン",
                "トークン量、レイテンシ分布、コストをリアルタイム取得"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "管理者セッション／トークン",
                "パスフレーズ保護の暗号化 JSON バックアップを生成"
              ],
              [
                "GET",
                "/api/health/ready",
                "なし",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "音声合成",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "音声の文字起こし",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "REST リファレンス",
      "highlights": [
        "Jev System One意思決定：/v1/systemone、/v1/decisions（離散ルーブリック判定・校正済み確率）",
        "Ollamaプロトコル：/api/tags、/api/show、/api/version",
        "構成管理：/api/admin/credentials、/api/admin/models、/api/admin/routes、/api/admin/fusion",
        "システム＆死活監視：/api/health/ready、/api/admin/backup/export、/api/admin/backup/preview, /api/admin/backup/import、/api/admin/dashboard/detailed-stats"
      ]
    },
    {
      "id": "errors",
      "title": "HTTPエラーコードとトラブルシューティング",
      "group": "system",
      "description": "ルーターが返却するHTTPステータスコードの詳細一覧、OpenAI互換のJSONエラーレスポンス構造、および実践的なトラブルシューティング手順。",
      "subsections": [
        {
          "title": "HTTPステータスコード一覧",
          "table": {
            "headers": [
              "ステータス",
              "エラー名",
              "考えられる原因",
              "対処方法"
            ],
            "rows": [
              [
                "400",
                "不正なリクエスト",
                "JSON 本文の形式不正、またはパラメーターの型が無効",
                "API 仕様に照らして JSON 構文とデータ型を確認してください"
              ],
              [
                "401",
                "認証が必要",
                "Bearer sk-router-... API キーがないか無効です",
                "管理画面で有効なクライアント API キーを作成し、Authorization ヘッダーで送信してください"
              ],
              [
                "403",
                "アクセス禁止",
                "クライアントキーは存在しますが、要求したモデルが許可されていません",
                "クライアントキー設定の allowed_models にモデルを追加してください"
              ],
              [
                "404",
                "見つかりません",
                "要求したモデルの識別子がルーターのデータベースにありません",
                "/v1/models を確認するか、モデルの対応付けやフォールバックルートを作成してください"
              ],
              [
                "422",
                "処理できないデータ",
                "リクエストのフィールドが Pydantic 検証に失敗しました",
                "エラー詳細で問題のフィールドと型の不一致を確認してください"
              ],
              [
                "429",
                "リクエスト上限超過",
                "クライアントの RPM／TPM 割当超過、または上流からの 429",
                "同時リクエスト数を減らすか、クライアントキー設定で RPM／TPM 上限を増やしてください"
              ],
              [
                "502",
                "ゲートウェイエラー",
                "上流の候補プロバイダーがすべて失敗したか、エラーを返しました",
                "上流の API キー、ネットワーク接続、ルーターのプロキシ設定を確認してください"
              ],
              [
                "503",
                "サービスを利用できません",
                "利用可能な候補がありません",
                "プロファイルの状態を確認し、待機時間が過ぎてから再試行してください。"
              ],
              [
                "504",
                "ゲートウェイのタイムアウト",
                "上流プロバイダーが制限時間内に応答しませんでした",
                "モデルの制限時間を延ばすか、より高速なプロバイダー（Groq/Cerebras）へのフォールバックを設定してください"
              ]
            ]
          }
        }
      ],
      "badge": "トラブルシューティング",
      "highlights": [
        "実践的な診断メッセージ：認証エラー、クォータ枯渇、タイムアウト、候補ゼロなどの原因を具体的に明示"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "環境設定",
      "description": "プロジェクト直下の .env を設定し、秘密情報を保護してください。",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "変数",
              "用途"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "暗号化キー。バックアップを保管"
              ],
              [
                "ADMIN_PASSWORD",
                "管理者パスワード（12文字以上）"
              ],
              [
                "JWT_SECRET",
                "JWT シークレット（32文字以上）"
              ],
              [
                "FINGERPRINT_SALT",
                "一意のフィンガープリント用ソルト（16文字以上）"
              ],
              [
                "DATABASE_URL",
                "DB URL。SQLite の相対パスはプロセスの作業ディレクトリに依存"
              ],
              [
                "COOKIE_SECURE",
                "セキュア Cookie。ローカル HTTP のみ false"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "拡張エンドポイント",
      "group": "system",
      "description": "推論、使用状況、管理診断。",
      "subsections": [
        {
          "title": "推論",
          "table": {
            "headers": [
              "エンドポイント",
              "認証",
              "フィールド",
              "注記"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "ルーターキーまたは管理者セッション",
                "model, input, encoding_format=float, dimensions, user",
                "無効な入力または非対応モデルは 400。ベクトルはログに記録されません。"
              ],
              [
                "POST /v1/messages/count_tokens",
                "ルーターキーまたは管理者セッション",
                "model, max_tokens, messages, system, tools",
                "プロバイダーを呼ばずに推定 input_tokens を返します。"
              ],
              [
                "GET /v1/usage",
                "ルーターキー必須",
                "start, end (ISO-8601)",
                "このキーの集計のみ。タイムゾーン必須、最大 366 日。"
              ],
              [
                "POST /v1/responses",
                "ルーターキーまたは管理者セッション",
                "model, input, tools, store=false, stream",
                "状態を保持するオプションは拒否されます。入力全体を再送してください。"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer ルーターキー必須",
                "ResponsesRequest, response.cancel",
                "無効なキーでは 4401 で切断。切断時に生成を再実行しません。"
              ]
            ]
          }
        },
        {
          "title": "管理診断",
          "table": {
            "headers": [
              "エンドポイント",
              "目的",
              "影響"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "1 つのプロファイルの機能を確認",
                "プロバイダーの割当を消費し、モデルへのアクセスは変更しません"
              ],
              [
                "POST /api/admin/routes/preview",
                "候補とスキップ理由をプレビュー",
                "読み取り専用スナップショット。呼び出しや予約なし"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "プロバイダーの状態と TTFT",
                "保存済みログのみ読み取り"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "プロキシのクールダウン",
                "読み取り専用表示"
              ]
            ]
          }
        },
        {
          "title": "ルーティング",
          "bullets": [
            "プロファイル確認で解除されるのは INVALID のみで、レート制限は残ります。",
            "有効な circuit breaker の制限は再起動後も保持されます。",
            "Adaptive は同じ優先度の中で最も空いているプロファイルを選びます。",
            "prompt_cache_key によるアフィニティは可用性を優先します。",
            "受付キューは任意で、MYAIROUTER_ADMISSION_QUEUE_SECONDS の既定値は 0 です。"
          ]
        }
      ]
    }
  ]
};
