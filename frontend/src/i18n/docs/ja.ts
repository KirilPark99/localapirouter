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
      "description": "Direct、Priority Fallback、Model Fusion、Jev System One の4つのルーティングエンジン、複数プロバイダーのキープール、Ollama 互換性を備えたセルフホスト型 LLM ゲートウェイ。",
      "subsections": [
        {
          "title": "ルーティングモードの比較",
          "table": {
            "headers": [
              "モード",
              "識別子の接頭辞",
              "対象",
              "戦略",
              "レイテンシ"
            ],
            "rows": [
              [
                "直接ルーティング",
                "接頭辞なし、または provider/",
                "単一プロバイダーのモデル",
                "正常な認証情報でラウンドロビン",
                "最小（1ホップ）"
              ],
              [
                "優先フォールバック",
                "route/*",
                "モデル／プロファイルの順序付きチェーン",
                "429／5xx エラー時に順に次の候補を試します",
                "初回成功時は高速、失敗時も堅牢"
              ],
              [
                "モデル融合 (Fusion)",
                "fusion/*",
                "複数モデル＋評価モデル",
                "並列実行と合意に基づく統合",
                "高め（複数モデルと評価の推論）"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "離散的な決定プリミティブ",
                "校正済み確率による基準と選択肢の高速評価",
                "超低／即時"
              ]
            ]
          }
        }
      ],
      "badge": "基本構成",
      "highlights": [
        "4つのルーティングエンジン：ダイレクト、優先度フォールバック（入れ子対応）、モデル融合、およびJev System One意思決定",
        "OpenAI API (/v1/chat/completions) および Ollama (/api/tags) との完全互換",
        "強固なセキュリティ：ROUTER_MASTER_KEY による AES-128-CBC 暗号化",
        "サーキットブレーカーによる障害自動隔離とジオプロキシ連携"
      ]
    },
    {
      "id": "quickstart",
      "title": "クイックスタート",
      "group": "intro",
      "description": "OpenAI SDK、cURL、またはOllamaクライアントをわずか数秒でMyAIrouterに接続。",
      "subsections": [
        {
          "title": "1. cURL クイックスタート",
          "code": {
            "title": "cURL によるチャット生成",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. Python OpenAI SDK",
          "code": {
            "title": "Python クライアント（ストリーミング）",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript の OpenAI クライアント",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "2分で設定"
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
                "正規識別子",
                "gemini-2.5-flash",
                "正常な認証情報を持つ最優先のプロバイダーを選択します"
              ],
              [
                "プロバイダー指定",
                "openrouter/meta-llama/llama-3.3-70b",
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
              ]
            ]
          }
        },
        {
          "title": "モデルタイプ：OpenAI互換 vs ⚡ Jev（System One意思決定）",
          "description": "MyAIrouter ではカタログ内の各モデルに対して、デフォルトのOpenAI互換モードまたは高速なJev System One意思決定エンジンモードを設定できます。",
          "bullets": [
            "デフォルトモデルタイプ（'openai'）：通常のテキスト対話生成、推論トークン、ストリーミングに対応（OpenAI、Gemini、Anthropic、Ollama等）。",
            "Jevモード（'jev'）：離散ルーブリック（choice、score、noul）に対する校正済み確率を算出する高速System One意思決定エンジン。",
            "ネイティブ実行 vs エミュレーション：ネイティブ事業者（drex.nace、experientiallabs）には遅延ゼロで直結。汎用LLM（GPT、Claude、Gemini、Groq）は構造化JSONプロンプトで自動エミュレート。",
            "カタログ管理機能：クイックフィルター（'All Types'、'OpenAI'、'⚡ Jev'）、個別編集ダイアログ、一括変更モーダル（'Set Model Type'）を搭載。",
            "APIレスポンス：GET /v1/models および GET /v1/models/{id} で model_type（'openai' | 'jev'）を返却。"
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
          "title": "Ollama CLI との統合",
          "code": {
            "title": "Bash／ターミナル",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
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
      ],
      "badge": "Ollama とそのまま互換"
    },
    {
      "id": "intelligence-ratings",
      "title": "レーティングとベンチマーク",
      "group": "models",
      "description": "Artificial Analysisの自動ベンチマーク連携：品質スコア（0-100）、生成速度（tok/s）、料金、コンテキスト長。",
      "subsections": [
        {
          "title": "ベンチマーク指標",
          "table": {
            "headers": [
              "指標",
              "範囲",
              "意味"
            ],
            "rows": [
              [
                "品質指標",
                "0 — 100",
                "コーディング、数学、推論、指示遵守に基づく総合知能指標"
              ],
              [
                "出力速度",
                "10 — 300+ tok/s",
                "実際の負荷で測定したストリーミング生成速度の中央値"
              ],
              [
                "コンテキスト長",
                "4K — 2M+ トークン",
                "モデルの構造が対応する入力コンテキストの最大長"
              ],
              [
                "100万トークンの料金",
                "$0.05 — $60.00",
                "入力・出力トークン100万個あたりの推定混合コスト"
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
      "description": "OpenAI、Anthropic、Google Gemini、Groqの間で自動相互変換されるユニバーサルな reasoning_effort パラメータ。",
      "subsections": [
        {
          "title": "思考パラメータのリクエスト例",
          "code": {
            "title": "cURL による推論リクエスト",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "プロバイダー変換マトリクス",
          "table": {
            "headers": [
              "標準パラメーター",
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
      "badge": "推論の強度"
    },
    {
      "id": "direct-routing",
      "title": "ダイレクトルーティング",
      "group": "routing",
      "description": "ラウンドロビン方式のキー分散と障害時の自動フェイルオーバーを備えた超高速ダイレクトルーティング。",
      "subsections": [
        {
          "title": "ダイレクト指定のコード例",
          "code": {
            "title": "直接ルーティングのリクエスト",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "低レイテンシ"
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
                "順序付きリスト（候補 1 -> 2 -> 3）",
                "低コストの主モデルを先に試し、その後に高コストの代替を使います"
              ],
              [
                "入れ子のプロファイル",
                "candidate_type: 'profile'",
                "基本キューを共有できます（例：route/premium 内に route/standard を組み込む）"
              ],
              [
                "認証情報グループ",
                "credential_group: 'folder_name' or 'all'",
                "代替候補をチームのキーに限定するか、プロバイダーの全プールを使います"
              ],
              [
                "上書き設定",
                "temperature, context_length, reasoning",
                "リクエストとは独立して各フォールバック段階の動作を調整します"
              ]
            ]
          }
        }
      ],
      "badge": "入れ子のチェーン"
    },
    {
      "id": "fusion",
      "title": "モデル融合 (Model Fusion)",
      "group": "routing",
      "description": "複数のLLMを並行実行し、Judgeモデルが最適な回答を統合・生成。審査過程の思考ストリーミングにも完全対応。",
      "subsections": [
        {
          "title": "審査思考ストリーミングの例",
          "code": {
            "title": "SSE 融合ストリーム",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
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
      "description": "自律型エージェント、分類、ガードレール、離散ルーブリック評価向けの高精度確率分布を出力する超高速System One意思決定エンジン。",
      "subsections": [
        {
          "title": "意思決定プリミティブと評価ルーブリック",
          "table": {
            "headers": [
              "プリミティブ",
              "種別",
              "出力構造",
              "説明と用途"
            ],
            "rows": [
              [
                "choice",
                "カテゴリ型",
                "probabilities: {option: float}, choice: string",
                "意図の振り分け、優先度分類、感情分析などの離散的な選択肢について校正済み確率分布を計算します。"
              ],
              [
                "score",
                "数値型",
                "score: float, confidence: float",
                "定義した評価範囲内で数値スコアを計算します（例：リスク 0.0-1.0、品質 1-5）。"
              ],
              [
                "noul",
                "真偽値型",
                "value: bool, confidence: float",
                "厳密な真偽値の命題や安全条件を評価し、信頼度を返します。"
              ]
            ]
          }
        },
        {
          "title": "REST API 仕様 (POST /v1/systemone)",
          "code": {
            "title": "System One 決定リクエスト",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "ネイティブ実行 vs インテリジェントエミュレーション",
          "bullets": [
            "ネイティブゼロ遅延転送：System One意思決定に対応した事業者（drex.nace、experientiallabs、typesafe.ai等）へのリクエストは変換なしで高速直結されます。",
            "汎用LLM向け構造化JSON自動エミュレーション：通常モデル（gemini-2.5-flash、gpt-4o-mini、claude-3-5-haiku、ローカルollama等）に model_type='jev' を指定した場合、厳格なJSONスキーマプロンプトを自動生成し出力を正規化します。",
            "Chat APIとの透過的互換性：標準の POST /v1/chat/completions でもJevペイロードを受け付け、意思決定レスポンスを返却可能です。",
            "エイリアス対応：POST /v1/systemone と POST /v1/decisions は完全に等価であり、同一の機能を提供します。"
          ]
        },
        {
          "title": "Playground スタジオとプリセット機能",
          "bullets": [
            "専用スタジオモード：Webコンソールの /playground 内にある「⚡ Jev（System One）」タブから対話形式で意思決定テストが可能。",
            "Stateコンテキスト入力：ユーザー履歴、監査ログ、コード差分、金融取引情報、セキュリティ規約などの文脈を柔軟に入力。",
            "ビジュアル質問ビルダー：質問項目の追加、プリミティブ型（choice、score、noul）の選択、選択肢の設定をGUIで行え、Raw JSONの直接編集も可能。",
            "4つの実用プリセット：カスタマーサポート対応、コンテンツ審査、PRコードレビュー、金融不正検知のテンプレートを即座に呼び出し可能。",
            "リアルタイム確率可視化とコード出力：確率分布バーグラフ、信頼度メーター、cURL・Python・Node.js 向けの接続コード自動生成。"
          ]
        }
      ],
      "badge": "⚡ System One の決定",
      "highlights": [
        "System One意思決定エンジン：校正済み確率を出力するミリ秒級のルーブリック評価および分類機能",
        "3つの意思決定プリミティブ：Choice（カテゴリカル確率分布）、Score（定量的評価点）、Noul（ブール判定）",
        "専用RESTエンドポイント：POST /v1/systemone、POST /v1/decisions、および透過的なPOST /v1/chat/completions対応",
        "Jev事業者向けのネイティブゼロ遅延転送＋汎用LLM向けの高度な構造化JSONエミュレーションフォールバック",
        "Playground判定スタジオ：Stateコンテキスト入力、ビジュアルビルダー、4つの実用プリセット、確率グラフ、コード生成"
      ]
    },
    {
      "id": "providers",
      "title": "対応プロバイダーとKeylessモード",
      "group": "management",
      "description": "12以上のクラウドLLMプロバイダーとローカルランタイムにネイティブ対応。自前Ollamaインスタンス向けのKeylessモードも完備。",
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
                "gemini",
                "https://generativelanguage.googleapis.com",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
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
                "Ollama（ローカル）",
                "ollama",
                "http://localhost:11434",
                "はい",
                "はい (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "いいえ",
                "はい (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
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
          "title": "ローカルOllamaのKeylessモード設定",
          "code": {
            "title": "API または画面から Ollama を追加",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "複数プロバイダー",
      "highlights": [
        "OpenAI、Anthropic、Gemini、Groq、DeepSeek、Cerebras、Mistral、xAI、OpenRouterに完全対応",
        "Keylessモード：ローカルOllama（http://localhost:11434）をダミーキー不要で直接連携",
        "vLLM、LM Studio、OpenAI互換の企業内エンドポイント向けのカスタムBase URL設定",
        "プロバイダー認証情報ごとに専用のHTTP/SOCKS5プロキシを設定可能"
      ]
    },
    {
      "id": "credentials",
      "title": "上流プロバイダー認証情報と暗号化保管庫",
      "group": "management",
      "description": "アップストリームAPIキーを銀行水準で暗号化保存。健全性チェック、障害自動切り離し、グループフォルダ管理に対応。",
      "subsections": [
        {
          "title": "認証情報のヘルスチェック実行",
          "code": {
            "title": "稼働確認エンドポイント",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "暗号化保管庫",
      "highlights": [
        "AES-128-CBC Fernet 暗号化：SQLite 保存前に全キーを暗号化、メモリ内でのみ復号",
        "キーのマスキング表示：UIやログには生キーを出力せず末尾のみ表示（例: sk-ant...7a9f）",
        "プロアクティブな死活監視：プロバイダーのエンドポイントへ定期的にヘルスチェック",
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
                "null（全モデル）",
                "推論を許可するモデル識別子の配列"
              ],
              [
                "expires_at",
                "ISO 文字列",
                "null（期限なし）",
                "以降のリクエストが HTTP 401 になる UTC 時刻"
              ]
            ]
          }
        }
      ],
      "badge": "アクセス管理",
      "highlights": [
        "SHA-256 一方向ハッシュ：秘密キーは平文保存されず、データベース流出時も復元不可能",
        "レート制限：分あたりリクエスト数（RPM）と分あたりトークン数（TPM）を個別制御",
        "モデル許可リスト：指定したモデルやルートプロファイルのみ呼び出し可能に制限",
        "有効期限（TTL）：一時的な開発チームやデモ用に自動失効日時を設定可能"
      ]
    },
    {
      "id": "proxies",
      "title": "プロキシ管理と地域タグルーティング",
      "group": "management",
      "description": "認証付きHTTP/SOCKS5プロキシを経由して上流通信をルーティング。遅延測定機能や国別タグによる地域制限回避に対応。",
      "subsections": [
        {
          "title": "プロキシ接続文字列の形式例",
          "code": {
            "title": "対応するプロキシ URI 形式",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "送信経路と地域",
      "highlights": [
        "全プロトコル対応：HTTP、HTTPS、SOCKS5（socks5://user:pass@host:port）を完全サポート",
        "国・地域タグ設定：ISO国コード（US, DE, SG, JP）を指定して各社の地域制限をスマートに回避",
        "リアルタイム遅延計測：プロキシ保存時およびヘルスチェック時にRTT往復遅延を測定",
        "認証情報ごとの独立割当：特定のAPIキーやプロバイダー専用のプロキシ経路をバインド可能"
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
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "災害復旧",
      "highlights": [
        "ランダムな16バイトのソルトと PBKDF2-HMAC-SHA256 で鍵を導出し、Fernet で暗号化します。",
        "ルーティングプロファイルとルーターの API キーはバックアップに含まれません。",
        "対象サーバーに取り込む前に、インポート内容をプレビューできます。",
        "完全セルフホスト：VPS間、Dockerコンテナ間、クラウドリージョン間の移行が瞬時に完了"
      ]
    },
    {
      "id": "analytics",
      "title": "分析、リアルタイムログ、トレース検査",
      "group": "system",
      "description": "トークン消費集計、リアルタイム利用料金試算、レイテンシ推移、フォールバックの全試行履歴を可視化するウォーターフォールトレースを完備。",
      "subsections": [
        {
          "title": "リクエストログのデータ構造",
          "table": {
            "headers": [
              "フィールド",
              "種別",
              "説明"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "推論リクエスト処理の一意の識別子"
              ],
              [
                "timestamp",
                "ISO 8601",
                "クライアントリクエスト受信時の UTC 時刻"
              ],
              [
                "client_key_id",
                "string",
                "認証に使ったクライアント API キーの ID（または 'master' / 'anon'）"
              ],
              [
                "model_requested",
                "string",
                "クライアントから受け取った元の model パラメーター"
              ],
              [
                "model_resolved",
                "string",
                "リクエストを処理したモデルの正規識別子とプロバイダー"
              ],
              [
                "status_code",
                "integer",
                "クライアントに返した最終 HTTP ステータス（例：200、429、502）"
              ],
              [
                "latency_ms",
                "float",
                "エンドツーエンドの総応答時間（ミリ秒）"
              ],
              [
                "prompt_tokens",
                "integer",
                "入力メッセージのトークン数"
              ],
              [
                "completion_tokens",
                "integer",
                "生成した回答のトークン数（推論を含む）"
              ],
              [
                "cost_usd",
                "float",
                "上流のトークン料金に基づく計算コスト"
              ]
            ]
          }
        }
      ],
      "badge": "可観測性",
      "highlights": [
        "3方向トークン計測：プロンプト、完了、および思考プロセス（Reasoning）の各トークンを完全独立集計",
        "ウォーターフォールトレース：フォールバック発生時の試行履歴、エラー原因、所要時間を可視化",
        "リアルタイム料金試算：プロバイダー公式価格に基づきリクエスト単位でUSDコストを自動計算",
        "監査ログエクスポート：ステータスコード、クライアントキー、モデル名、期間で絞り込み・CSV出力"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "サーキットブレーカーと障害自動隔離",
      "group": "system",
      "description": "ダウンまたは過負荷の上流プロバイダーへの通信を自動遮断する有限ステートマシン。連鎖タイムアウトを防ぎ、自動プローブで復旧。",
      "subsections": [
        {
          "title": "状態遷移ライフサイクル",
          "table": {
            "headers": [
              "状態遷移",
              "条件",
              "実行する処理"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "5 回連続の失敗（5xx／タイムアウト）",
                "遮断器を作動し、認証情報を無効にして30秒のタイマーを開始"
              ],
              [
                "OPEN -> HALF-OPEN",
                "クールダウン時間（30秒）が経過",
                "確認用リクエストを1件許可し、上流の可用性を検証"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "確認リクエストが HTTP 200 で成功",
                "失敗数を0に戻し、認証情報を有効なローテーションに復帰"
              ],
              [
                "HALF-OPEN -> OPEN",
                "確認リクエストが失敗またはタイムアウト",
                "30秒のクールダウンを再開し、認証情報の隔離を継続"
              ]
            ]
          }
        }
      ],
      "badge": "耐障害性エンジン",
      "highlights": [
        "3つの運用状態：CLOSED（正常）、OPEN（遮断・代替経路へ迂回）、HALF-OPEN（テストプローブ送信中）",
        "トリガー条件：5回連続で5xxエラーまたはタイムアウトが発生した場合に自動跳開",
        "クールダウン期間：障害発生から30秒間遮断を維持し、その後少数の通信で復旧を確認",
        "クライアント完全透過：優先度フォールバックの次候補が即時リクエストを代行しエラーを防止"
      ]
    },
    {
      "id": "api-reference",
      "title": "完全なREST APIエンドポイント一覧",
      "group": "system",
      "description": "MyAIrouter が提供するすべての公開推論エンドポイントおよび管理者向け管理RESTエンドポイントの完全な一覧仕様。",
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
                "Bearer sk-router-...",
                "OpenAI 互換のテキスト・画像チャット生成（ストリーミング対応）"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "model と input を JSON で送信します。応答は音声データです。"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "model と file を multipart フォームで送信します。既定の応答形式は JSON です。"
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One 決定エンジン：離散基準で状態を評価（choice、score、noul）"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "決定評価エンドポイント /v1/systemone の別名"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "有効なモデル、別名、フォールバックルート、融合評価グループを一覧表示"
              ],
              [
                "GET",
                "/api/tags",
                "任意／なし",
                "Ollama プロトコル：ローカルとルーティング先のモデルを列挙"
              ],
              [
                "POST",
                "/api/show",
                "任意／なし",
                "Ollama プロトコル：モデルの構造、パラメーター、ライセンスを確認"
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
              ]
            ]
          }
        },
        {
          "title": "音声合成",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "音声の文字起こし",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST リファレンス",
      "highlights": [
        "OpenAI互換：/v1/chat/completions、/v1/models（各社SDKをそのまま差し替え可能）",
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
        "標準OpenAIエラー構造：{\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}} に完全準拠",
        "明確な責任区分：クライアント側のパラメータ不備（4xx）と上流プロバイダー障害（502/504）を明確に分離",
        "実践的な診断メッセージ：認証エラー、クォータ枯渇、タイムアウト、候補ゼロなどの原因を具体的に明示",
        "レート制限バックオフ：429応答時にRPMおよびTPMの超過要因を明快に通知"
      ]
    },
    {
      "id": "env-config",
      "title": "環境変数と本番デプロイ",
      "group": "system",
      "description": "Docker、PostgreSQL、systemd、および高度なセキュリティ設定を用いて MyAIrouter を本番環境で運用するための環境変数リファレンス。",
      "subsections": [
        {
          "title": "主要な環境変数一覧",
          "table": {
            "headers": [
              "変数",
              "既定",
              "必須",
              "説明"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "（初回起動時に生成）",
                "推奨",
                "全 API シークレットの Fernet 対称暗号化用32バイト Base64 キー"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "いいえ",
                "非同期 SQLAlchemy 接続文字列（例：postgresql+asyncpg://user:pass@host/db）"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "いいえ",
                "HTTP サーバーが待ち受けるネットワークの IP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "いいえ",
                "推論・管理トラフィックを受信する TCP ポート"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "いいえ",
                "ログの詳細度：DEBUG、INFO、WARNING、ERROR、CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "いいえ",
                "フォールバック前の上流リクエストの既定待機時間（秒）"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "いいえ",
                "CORS ヘッダーで許可するオリジン"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "いいえ",
                "ローカル Ollama モデルの検出・接続先ホスト URL"
              ]
            ]
          }
        },
        {
          "title": "本番環境向け Docker Compose 構成例",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "デプロイ",
      "highlights": [
        "ROUTER_MASTER_KEY：全上流APIキーを保管時に暗号化するための重要な32バイトBase64マスターキー",
        "DATABASE_URL：デフォルトのSQLiteから高並行処理対応のPostgreSQLへ簡単に切り替え可能",
        "CORS_ORIGINS：Webフロントエンドから安全に通信するためのオリジン許可リスト（カンマ区切り）",
        "OLLAMA_BASE_URL：Ollamaデーモンの検出先URL（デフォルト: http://localhost:11434）"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "拡張APIおよび管理エンドポイント",
      "group": "models",
      "description": "Sub2API統合計画で追加された推論・課金・管理エンドポイント。未対応の操作はプロバイダーへ到達する前に明示的に拒否されます。",
      "badge": "拡張APIおよび管理エンドポイント",
      "highlights": [
        "Sub2API統合計画で追加された推論・課金・管理エンドポイント。未対応の操作はプロバイダーへ到達する前に明示的に拒否されます。",
        "拡張APIおよび管理エンドポイント (1)",
        "拡張APIおよび管理エンドポイント (2)",
        "拡張APIおよび管理エンドポイント (3)"
      ],
      "subsections": [
        {
          "title": "拡張APIおよび管理エンドポイント",
          "table": {
            "headers": [
              "エンドポイント",
              "アクセス",
              "対応フィールド",
              "エラーと注意点"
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
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ]
            ]
          }
        },
        {
          "title": "拡張APIおよび管理エンドポイント",
          "table": {
            "headers": [
              "エンドポイント",
              "対応フィールド",
              "エラーと注意点"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "応答条件と適用される制限の詳細なローカライズ説明",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "POST /api/admin/routes/preview",
                "応答条件と適用される制限の詳細なローカライズ説明",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "応答条件と適用される制限の詳細なローカライズ説明",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "応答条件と適用される制限の詳細なローカライズ説明"
              ]
            ]
          }
        },
        {
          "title": "拡張APIおよび管理エンドポイント",
          "bullets": [
            "Sub2API統合計画で追加された推論・課金・管理エンドポイント。未対応の操作はプロバイダーへ到達する前に明示的に拒否されます。",
            "拡張APIおよび管理エンドポイント — 応答条件と適用される制限の詳細なローカライズ説明 (1).",
            "拡張APIおよび管理エンドポイント — 応答条件と適用される制限の詳細なローカライズ説明 (2).",
            "拡張APIおよび管理エンドポイント — 応答条件と適用される制限の詳細なローカライズ説明 (3).",
            "拡張APIおよび管理エンドポイント — 応答条件と適用される制限の詳細なローカライズ説明 (4)."
          ]
        }
      ]
    }
  ]
};
