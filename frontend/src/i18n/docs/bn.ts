import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const bn: DocContent = {
  "ui": {
    "searchPlaceholder": "ডকুমেন্টেশন অনুসন্ধান করুন (যেমন Ollama, Fallback, Fusion)...",
    "noSectionsFound": "কোনো বিভাগ পাওয়া যায়নি।",
    "prevSection": "পূর্ববর্তী বিভাগ",
    "nextSection": "পরবর্তী বিভাগ",
    "copied": "কপি করা হয়েছে!",
    "copy": "কোড কপি করুন",
    "endpoints": "এন্ডপয়েন্ট",
    "tocTitle": "সূচিপত্র"
  },
  "sections": [
    {
      "id": "overview",
      "title": "সিস্টেম ওভারভিউ",
      "group": "intro",
      "description": "ইউনিভার্সাল সেলফ-হোস্টেড এলএলএম গেটওয়ে: ডাইরেক্ট, প্রায়োরিটি ফলব্যাক, মডেল ফিউশন এবং জেভ (Jev) সিস্টেম ওয়ান ডিসিশন ইঞ্জিন, মাল্টি-প্রোভাইডার কি পুলিং এবং ওলামা সামঞ্জস্য।",
      "subsections": [
        {
          "title": "রাউটিং মোডের তুলনা",
          "table": {
            "headers": [
              "ধরন",
              "স্লাগের উপসর্গ",
              "লক্ষ্য",
              "কৌশল",
              "বিলম্ব"
            ],
            "rows": [
              [
                "সরাসরি রুটিং",
                "উপসর্গ ছাড়া বা provider/",
                "এক প্রদানকারীর মডেল",
                "বৈধ পরিচয়তথ্যে পর্যায়ক্রমিক ঘূর্ণন",
                "সর্বনিম্ন (এক ধাপ)"
              ],
              [
                "অগ্রাধিকারভিত্তিক ফলব্যাক",
                "route/*",
                "মডেল ও প্রোফাইলের সাজানো শৃঙ্খল",
                "429 / 5xx ত্রুটিতে ক্রমান্বয়ে পরের বিকল্প চেষ্টা করে",
                "প্রথম চেষ্টায় দ্রুত, ব্যর্থতায় স্থিতিশীল"
              ],
              [
                "মডেল ফিউশন",
                "fusion/*",
                "মডেল দল ও মূল্যায়নকারী",
                "সমান্তরাল চালনা ও ঐকমত্যভিত্তিক সমন্বয়",
                "বেশি (একাধিক মডেল ও মূল্যায়ন)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "পৃথক সিদ্ধান্তের আদিম উপাদান",
                "ক্যালিব্রেট করা সম্ভাবনাসহ মানদণ্ড ও বিকল্পের দ্রুত মূল্যায়ন",
                "অতি কম / তাৎক্ষণিক"
              ]
            ]
          }
        }
      ],
      "badge": "মূল গঠন",
      "highlights": [
        "৪টি রাউটিং ইঞ্জিন: ডাইরেক্ট, প্রায়োরিটি ফলব্যাক (নেস্টেড), মডেল ফিউশন এবং জেভ (Jev) সিস্টেম ওয়ান ডিসিশন",
        "OpenAI API (/v1/chat/completions) এবং Ollama (/api/tags) এর সাথে সম্পূর্ণ সামঞ্জস্য",
        "নিরাপদ কী স্টোরেজ: ROUTER_MASTER_KEY চালিত AES-128-CBC ফার্নেট এনক্রিপশন",
        "সার্কিট ব্রেকার স্বয়ংক্রিয় ত্রুটি বিচ্ছিন্নকরণ এবং প্রক্সি ইন্টিগ্রেশন"
      ]
    },
    {
      "id": "quickstart",
      "title": "কুইকস্টার্ট গাইড",
      "group": "intro",
      "description": "কয়েক সেকেন্ডের মধ্যে যেকোনো ওপেনএআই লাইব্রেরি, cURL, বা ওলামা ক্লায়েন্টকে MyAIrouter এর সাথে যুক্ত করুন।",
      "subsections": [
        {
          "title": "1. cURL কুইকস্টার্ট",
          "code": {
            "title": "cURL দিয়ে চ্যাট উত্তর",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. পাইথন ওপেনএআই এসডিকে",
          "code": {
            "title": "Python ক্লায়েন্ট (স্ট্রিমিং)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript-এ OpenAI ক্লায়েন্ট",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "২ মিনিটে সেটআপ"
    },
    {
      "id": "models",
      "title": "মডেল অ্যাড্রেসিং ও রেজোলিউশন",
      "group": "models",
      "description": "মাল্টি-মোড মডেল অ্যাড্রেসিং: ক্যানোনিকাল স্ল্যাগ, প্রোভাইডার-কোয়ালিফাইড পাথ, ফলব্যাক রুট এবং ফিউশন জুরি।",
      "subsections": [
        {
          "title": "অ্যাড্রেসিং হায়ারার্কি",
          "table": {
            "headers": [
              "ঠিকানার ধরন",
              "অনুরোধের উদাহরণ",
              "রুটিং আচরণ"
            ],
            "rows": [
              [
                "মানক স্লাগ",
                "gemini-2.5-flash",
                "বৈধ পরিচয়তথ্যসহ সর্বোচ্চ অগ্রাধিকারের প্রদানকারী বেছে নেয়"
              ],
              [
                "প্রদানকারী নির্দিষ্ট",
                "openrouter/meta-llama/llama-3.3-70b",
                "শুধু নির্দিষ্ট প্রদানকারীর মাধ্যমে চালায়"
              ],
              [
                "রুট প্রোফাইল",
                "route/coding-fallback",
                "429/5xx ত্রুটিতে বহুস্তরের অগ্রাধিকারভিত্তিক ফলব্যাক চালায়"
              ],
              [
                "ফিউশন প্রোফাইল",
                "fusion/code-jury",
                "একাধিক মডেল সমান্তরালে চলে, মূল্যায়ন মডেল ফল একত্র করে"
              ]
            ]
          }
        },
        {
          "title": "মডেলের প্রকারভেদ: ওপেনএআই সামঞ্জস্যপূর্ণ বনাম ⚡ জেভ (Jev System One)",
          "description": "MyAIrouter ক্যাটালগের প্রতিটি মডেলের জন্য এক্সিকিউশন মোড কনফিগার করতে দেয়: ডিফল্ট ওপেনএআই সামঞ্জস্যপূর্ণ বা উচ্চ-গতির জেভ (Jev) সিস্টেম ওয়ান ডিসিশন ইঞ্জিন।",
          "bullets": [
            "ডিফল্ট মডেলের ধরন ('openai'): স্ট্যান্ডার্ড টেক্সট জেনারেশন, রিজনিং টোকেন এবং স্ট্রিমিং (OpenAI, Gemini, Anthropic, Ollama ইত্যাদি)।",
            "জেভ মোড ('jev'): ক্যালিব্রেটেড সম্ভাব্যতা সহ ডিসক্রিট মানদণ্ডের (choice, score, noul) উপর ভিত্তি করে দ্রুত সিস্টেম ওয়ান সিদ্ধান্ত মূল্যায়ন।",
            "নেটিভ বনাম এমুলেশন: নেটিভ প্রোভাইডার (drex.nace, experientiallabs) সরাসরি জিরো-লেটেন্সি পেলোড পায়; সাধারণ এলএলএম (GPT, Claude, Gemini, Groq) স্বয়ংক্রিয় কাঠামোগত JSON এমুলেশনের মাধ্যমে চালিত হয়।",
            "ক্যাটালগ পরিচালনা: দ্রুত ফিল্টার চিপস ('All Types', 'OpenAI', '⚡ Jev'), একক মডেল সম্পাদনা এবং ওয়েব ইউআই-তে ব্যাচ আপডেট ('Set Model Type')।",
            "এপিআই সমর্থন: model_type ফিল্ড ('openai' | 'jev') GET /v1/models এবং GET /v1/models/{id}-এ ফেরত দেওয়া হয়।"
          ]
        }
      ],
      "badge": "ঠিকানা নির্ধারণ"
    },
    {
      "id": "ollama",
      "title": "ওলামা এপিআই সামঞ্জস্য",
      "group": "models",
      "description": "Ollama-সামঞ্জস্যপূর্ণ এন্ডপয়েন্টে মডেলের তালিকা ও বিবরণ দেখুন। ইনফারেন্সের জন্য OpenAI-সামঞ্জস্যপূর্ণ API ব্যবহার করুন।",
      "subsections": [
        {
          "title": "ওলামা সিএলআই ইন্টিগ্রেশন",
          "code": {
            "title": "Bash / টার্মিনাল",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "সমর্থিত ওলামা এন্ডপয়েন্ট",
          "table": {
            "headers": [
              "এন্ডপয়েন্ট",
              "পদ্ধতি",
              "বিবরণ"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "সব সক্রিয় মডেল ও রুট প্রোফাইল Ollama ট্যাগের বিন্যাসে ফেরত দেয়"
              ],
              [
                "/api/show",
                "POST",
                "মডেলের বিস্তারিত পরামিতি, টেমপ্লেটের তথ্য ও প্রসঙ্গের দৈর্ঘ্য ফেরত দেয়"
              ],
              [
                "/api/version",
                "GET",
                "গেটওয়ের সামঞ্জস্য সংস্করণের তথ্য ফেরত দেয়"
              ]
            ]
          }
        }
      ],
      "badge": "সরাসরি Ollama সামঞ্জস্য"
    },
    {
      "id": "intelligence-ratings",
      "title": "রেটিং এবং বেঞ্চমার্ক",
      "group": "models",
      "description": "আর্টিফিশিয়াল অ্যানালাইসিস বেঞ্চমার্ক ইন্টিগ্রেশন: গুণমান সূচক (0-100), উৎপাদন গতি (টোকেন/সেকেন্ড), মূল্য এবং কনটেক্সট উইন্ডো।",
      "subsections": [
        {
          "title": "বেঞ্চমার্ক মেট্রিক্স",
          "table": {
            "headers": [
              "পরিমাপ",
              "সীমা",
              "অর্থ"
            ],
            "rows": [
              [
                "মানের সূচক",
                "0 — 100",
                "কোডিং, গণিত, যুক্তি ও নির্দেশ পালনের ভিত্তিতে যৌগিক বুদ্ধিমত্তার সূচক"
              ],
              [
                "আউটপুটের গতি",
                "10 — 300+ tok/s",
                "বাস্তব কাজের চাপে মাপা স্ট্রিমিং তৈরির গতির মধ্যক"
              ],
              [
                "প্রসঙ্গ উইন্ডো",
                "4K — 2M+ টোকেন",
                "মডেলের গঠন সমর্থিত সর্বোচ্চ ইনপুট প্রসঙ্গ"
              ],
              [
                "প্রতি দশ লাখ টোকেনের দাম",
                "$0.05 — $60.00",
                "প্রতি দশ লাখ ইনপুট ও আউটপুট টোকেনের আনুমানিক যৌথ খরচ"
              ]
            ]
          }
        }
      ],
      "badge": "কর্মক্ষমতার পরীক্ষা"
    },
    {
      "id": "model-limits",
      "title": "এপিআই সীমা এবং কোটা",
      "group": "models",
      "description": "দ্বি-স্তরীয় রেট লিমিটিং: আপস্ট্রিম অ্যাকাউন্ট রক্ষা করতে আরপিএম/টিপিএম সীমাবদ্ধতা এবং ক্লায়েন্ট কোটা নিয়ন্ত্রণ।",
      "subsections": [
        {
          "title": "দ্বৈত-স্তর লিমিট প্রয়োগ",
          "table": {
            "headers": [
              "স্তর",
              "লক্ষ্যবস্তু",
              "কনফিগারযোগ্য পরামিতি",
              "সীমায় পৌঁছালে আচরণ"
            ],
            "rows": [
              [
                "প্রদানকারী স্তর",
                "প্রদানকারীর পরিচয়তথ্য",
                "RPM সীমা, TPM সীমা, সর্বোচ্চ সমসাময়িক অনুরোধ",
                "ব্যস্ত কী এড়িয়ে পরবর্তী সচল ও উপলব্ধ কী ব্যবহার করে"
              ],
              [
                "ক্লায়েন্ট রাউটার স্তর",
                "রাউটারের API কী",
                "RPM, TPM, মোট অনুরোধের কোটা, মেয়াদ",
                "ক্লায়েন্ট অ্যাপে HTTP 429 (অতিরিক্ত অনুরোধ) ফেরত দেয়"
              ]
            ]
          }
        }
      ],
      "badge": "কোটা ও RPM"
    },
    {
      "id": "thinking-cot",
      "title": "রিজনিং লেভেলস (CoT)",
      "group": "routing",
      "description": "OpenAI, Anthropic, Google Gemini এবং Groq এর জন্য স্বয়ংক্রিয় অনুবাদ সহ ইউনিভার্সাল reasoning_effort প্যারামিটার।",
      "subsections": [
        {
          "title": "রিজনিং প্যারামিটারের উদাহরণ",
          "code": {
            "title": "cURL দিয়ে যুক্তির অনুরোধ",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "প্রোভাইডার ট্রান্সলেশন ম্যাট্রিক্স",
          "table": {
            "headers": [
              "মানক পরামিতি",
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
      "badge": "যুক্তির মাত্রা"
    },
    {
      "id": "direct-routing",
      "title": "ডাইরেক্ট রাউটিং ইঞ্জিন",
      "group": "routing",
      "description": "নির্দিষ্ট মডেলে সরাসরি উচ্চ-গতির রাউটিং, রাউন্ড-রবিন লোড ব্যালেন্সিং এবং স্বয়ংক্রিয় কী ফেইলওভার।",
      "subsections": [
        {
          "title": "ডাইরেক্ট রাউটিং কোড উদাহরণ",
          "code": {
            "title": "সরাসরি রুটিং অনুরোধ",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "কম বিলম্ব"
    },
    {
      "id": "priority-fallback",
      "title": "প্রায়োরিটি এবং ফলব্যাক চেইন",
      "group": "routing",
      "description": "429 কোটা বা 5xx ত্রুটিতে স্বয়ংক্রিয় মাল্টি-লেভেল ফলব্যাক সারি, নেস্টেড প্রোফাইল এবং কী-গ্রুপ সমর্থন।",
      "subsections": [
        {
          "title": "ফলব্যাক কাজের পদ্ধতি",
          "table": {
            "headers": [
              "বৈশিষ্ট্য",
              "কনফিগারেশন",
              "সুবিধা"
            ],
            "rows": [
              [
                "বিকল্পের ক্রম",
                "সাজানো তালিকা (বিকল্প 1 -> 2 -> 3)",
                "ব্যয়বহুল বিকল্পের আগে কম খরচের মূল মডেল চেষ্টা করে"
              ],
              [
                "নেস্ট করা প্রোফাইল",
                "candidate_type: 'profile'",
                "মূল সারি ভাগ করা যায়, যেমন route/premium-এর ভেতরে route/standard"
              ],
              [
                "পরিচয়তথ্যের গ্রুপ",
                "credential_group: 'folder_name' or 'all'",
                "ফলব্যাককে দলের কীতে সীমিত রাখে বা পুরো প্রদানকারী পুল ব্যবহার করে"
              ],
              [
                "ওভাররাইড",
                "temperature, context_length, reasoning",
                "অনুরোধ থেকে আলাদা করে প্রতিটি ফলব্যাক ধাপের আচরণ ঠিক করে"
              ]
            ]
          }
        }
      ],
      "badge": "নেস্ট করা শৃঙ্খল"
    },
    {
      "id": "fusion",
      "title": "মডেল ফিউশন (AI সমাহার)",
      "group": "routing",
      "description": "একসাথে একাধিক এলএলএম পরিচালনা করুন এবং রিয়েল-টাইম রিজনিং স্ট্রিমিং সহ জাজ মডেল দ্বারা চূড়ান্ত প্রতিক্রিয়া তৈরি করুন।",
      "subsections": [
        {
          "title": "স্ট্রিমিং ডিলিবারেশন উদাহরণ",
          "code": {
            "title": "SSE ফিউশন স্ট্রিম",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "জাজ কার্যকৌশল",
          "table": {
            "headers": [
              "কৌশল",
              "ID",
              "কার্যপদ্ধতি"
            ],
            "rows": [
              [
                "N-এর মধ্যে সেরা",
                "best_of_n",
                "সব খসড়া তুলনা করে সর্বোচ্চ নম্বরের পূর্ণ উত্তর বেছে নেয়"
              ],
              [
                "ঐকমত্য",
                "consensus",
                "সেরা দিক একত্র করে ও অমিল মিটিয়ে সমন্বিত উত্তর তৈরি করে"
              ],
              [
                "সমালোচনা ও পুনর্লিখন",
                "critique_and_rewrite",
                "প্রতিটি খসড়ার দুর্বলতা বিশ্লেষণ করে উন্নত পূর্ণ উত্তর লেখে"
              ]
            ]
          }
        }
      ],
      "badge": "AI দল"
    },
    {
      "id": "jev-systemone",
      "title": "জেভ (Jev) সিস্টেম ওয়ান ডিসিশন ইঞ্জিন",
      "group": "routing",
      "description": "স্বায়ত্তশাসিত এজেন্ট, ক্লাসিফিকেশন, সুরক্ষা গার্ডরেল এবং ক্যালিব্রেটেড সম্ভাব্যতা বিতরণের জন্য অতি-দ্রুত সিস্টেম ওয়ান ডিসিশন ইঞ্জিন।",
      "subsections": [
        {
          "title": "ডিসিশন প্রিমিটিভ ও মূল্যায়ন রুব্রিক্স",
          "table": {
            "headers": [
              "আদিম উপাদান",
              "ধরন",
              "আউটপুটের গঠন",
              "বিবরণ ও ব্যবহার"
            ],
            "rows": [
              [
                "choice",
                "শ্রেণিভিত্তিক",
                "probabilities: {option: float}, choice: string",
                "অভিপ্রায়, অগ্রাধিকার ও অনুভূতির মতো পৃথক বিকল্পের ক্যালিব্রেট করা সম্ভাবনা গণনা করে।"
              ],
              [
                "score",
                "সংখ্যাভিত্তিক",
                "score: float, confidence: float",
                "নির্ধারিত সীমায় সংখ্যাভিত্তিক স্কোর গণনা করে, যেমন ঝুঁকি 0.0-1.0 বা মান 1-5।"
              ],
              [
                "noul",
                "বুলিয়ান",
                "value: bool, confidence: float",
                "বুলিয়ান দাবি বা নিরাপত্তার শর্ত আস্থার মাত্রাসহ মূল্যায়ন করে।"
              ]
            ]
          }
        },
        {
          "title": "REST এপিআই স্পেসিফিকেশন (POST /v1/systemone)",
          "code": {
            "title": "System One সিদ্ধান্তের অনুরোধ",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "নেটিভ এক্সিকিউশন বনাম ইন্টেলিজেন্ট এমুলেশন",
          "bullets": [
            "নেটিভ জিরো-ডিলে রাউটিং: সিস্টেম ওয়ান ডিসিশনে বিশেষজ্ঞ প্রদানকারীরা (যেমন drex.nace, experientiallabs, typesafe.ai) ন্যূনতম লেটেন্সিতে সরাসরি অনুরোধ গ্রহণ করে।",
            "ইউনিভার্সাল এলএলএম স্ট্রাকচার্ড এমুলেশন: যদি কোনো সাধারণ মডেল (যেমন gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama)-এ model_type='jev' থাকে, তবে MyAIrouter স্বয়ংক্রিয়ভাবে একটি কঠোর JSON প্রম্পটের মাধ্যমে আউটপুট প্রক্রিয়া করে।",
            "স্বচ্ছ চ্যাট সামঞ্জস্য: স্ট্যান্ডার্ড POST /v1/chat/completions জেভ পেলোড গ্রহণ করে স্বয়ংক্রিয়ভাবে ডিসিশন রেসপন্স ফেরত দেয়।",
            "উপনাম সমর্থন: POST /v1/systemone এবং POST /v1/decisions দুটি এন্ডপয়েন্টই সম্পূর্ণ সমতুল্য।"
          ]
        },
        {
          "title": "প্লেগ্রাউন্ড স্টুডিও এবং ভিজ্যুয়াল প্রিসেট",
          "bullets": [
            "ডেডিকেটেড স্টুডিও মোড: ওয়েব কনসোলে (/playground) '⚡ Jev (System One)' ট্যাবের মাধ্যমে ডিসিশন মডেল ইন্টারঅ্যাক্টিভভাবে পরীক্ষা করুন।",
            "State কনটেক্সট এডিটর: মূল্যায়নের জন্য সম্পূর্ণ বিবরণ (ইউজার প্রোফাইল, অডিট লগ, কোড ডিফস, লেনদেন বা পলিসি ডকুমেন্ট) প্রদান করুন।",
            "ভিজ্যুয়াল প্রশ্ন নির্মাতা: প্রশ্ন যোগ করুন, প্রিমিটিভের ধরন (choice, score, noul) নির্বাচন করুন এবং সরাসরি র' JSON-এ স্যুইচ করুন।",
            "৪টি প্রস্তুত প্রিসেট: কাস্টমার সাপোর্ট এস্কেলেশন, কনটেন্ট মডারেশন, পিআর কোড রিভিউ এবং আর্থিক জালিয়াতি ঝুঁকির জন্য রেডিমেড টেমপ্লেট।",
            "লাইভ চার্ট ও কোড এক্সপোর্ট: ক্যালিব্রেটেড সম্ভাব্যতা বার চার্ট, কনফিডেন্স গজ এবং cURL, Python, Node.js-এর জন্য তাৎক্ষণিক কোড রপ্তানি।"
          ]
        }
      ],
      "badge": "⚡ System One সিদ্ধান্ত",
      "highlights": [
        "সিস্টেম ওয়ান ডিসিশন ইঞ্জিন: ক্যালিব্রেটেড সম্ভাব্যতা সহ সাব-সেকেন্ড ক্লাসিফিকেশন এবং রুব্রিক মূল্যায়ন",
        "৩টি ডিসিশন প্রিমিটিভ: Choice (ক্যাটেগরিক্যাল সম্ভাবনা বণ্টন), Score (সংখ্যাসূচক স্কোর) এবং Noul (বুলিয়ান সিদ্ধান্ত)",
        "ডেডিকেটেড এন্ডপয়েন্ট: POST /v1/systemone, POST /v1/decisions এবং সম্পূর্ণ স্বচ্ছ POST /v1/chat/completions সামঞ্জস্য",
        "জেভ প্রোভাইডারদের জন্য নেটিভ জিরো-ডিলে রাউটিং + যেকোনো এলএলএম-এর জন্য বুদ্ধিমান স্ট্রাকচার্ড JSON এমুলেশন",
        "ইন্টারেক্টিভ প্লেগ্রাউন্ড স্টুডিও: State কনটেক্সট এডিটর, ভিজ্যুয়াল বিল্ডার, ৪টি প্রিসেট, সম্ভাব্যতা চার্ট এবং কোড এক্সপোর্ট"
      ]
    },
    {
      "id": "providers",
      "title": "সমর্থিত প্রদানকারী এবং কী-লেস মোড",
      "group": "management",
      "description": "১২টিরও বেশি ক্লাউড এলএলএম প্রদানকারী এবং লোকাল রানটাইমের সাথে নেটিভ ইন্টিগ্রেশন, ওলামা ইন্সট্যান্সের জন্য কী-লেস মোড সহ।",
      "subsections": [
        {
          "title": "প্রদানকারী সক্ষমতা ম্যাট্রিক্স",
          "table": {
            "headers": [
              "প্রোভাইডার",
              "ID",
              "ডিফল্ট বেস URL",
              "কী ছাড়া",
              "স্ট্রিমিং"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Ollama (স্থানীয়)",
                "ollama",
                "http://localhost:11434",
                "হ্যাঁ",
                "হ্যাঁ (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "না",
                "হ্যাঁ (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "না",
                "হ্যাঁ (SSE)"
              ]
            ]
          }
        },
        {
          "title": "স্থানীয় ওলামা কী-লেস মোড কনফিগারেশন",
          "code": {
            "title": "API বা ইন্টারফেস দিয়ে Ollama যোগ করুন",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "একাধিক প্রদানকারী",
      "highlights": [
        "OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter এর সম্পূর্ণ সমর্থন",
        "কী-লেস মোড: ডামি চাবি ছাড়াই স্থানীয় ওলামা (http://localhost:11434) সংযুক্ত করুন",
        "vLLM, LM Studio এবং কর্পোরেট গেটওয়ের জন্য কাস্টম বেস URL সমর্থন",
        "প্রতিটি প্রদানকারীর জন্য পৃথক HTTP/SOCKS5 প্রক্সি সংযোগ"
      ]
    },
    {
      "id": "credentials",
      "title": "আপস্ট্রিম শংসাপত্র এবং কী ভল্ট",
      "group": "management",
      "description": "আপস্ট্রিম এপিআই কীগুলির জন্য ব্যাংক-গ্রেড এনক্রিপ্ট করা স্টোরেজ, অটো হেলথ চেক এবং গ্রুপ সংগঠনের সুবিধা সহ।",
      "subsections": [
        {
          "title": "ম্যানুয়াল হেলথ ভেরিফিকেশন চালানো",
          "code": {
            "title": "স্বাস্থ্য পরীক্ষার এন্ডপয়েন্ট",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "এনক্রিপ্ট করা ভান্ডার",
      "highlights": [
        "AES-128-CBC ফার্নেট এনক্রিপশন: ডাটাবেসে সেভ করার পূর্বে প্রতিটি কী এনক্রিপ্ট করা হয়",
        "কী মাস্কিং: গোপন কোড কখনই ইন্টারফেসে প্রকাশিত হয় না (যেমন sk-ant...7a9f)",
        "অটোমেটিক হেলথ চেক: প্রদানকারীর কাছে নিয়মিত পরীক্ষা ও কোটা যাচাইকরণ",
        "শংসাপত্র গ্রুপিং: চাবিগুলিকে ফোল্ডারে সংগঠিত করুন (প্রোডাকশন, স্টেজিং, ব্যাকআপ)"
      ]
    },
    {
      "id": "api-keys",
      "title": "রাউটার এপিআই কী এবং অনুমতি",
      "group": "management",
      "description": "ক্লায়েন্ট অ্যাক্সেস টোকেন (sk-router-...) ইস্যু এবং প্রত্যাহার করুন, প্রতি-কী রেট সীমা এবং মডেল হোয়াইটলিস্ট সহ।",
      "subsections": [
        {
          "title": "ক্লায়েন্ট কী প্যারামিটার রেফারেন্স",
          "table": {
            "headers": [
              "ক্ষেত্র",
              "ধরন",
              "ডিফল্ট",
              "বিবরণ"
            ],
            "rows": [
              [
                "name",
                "string",
                "আবশ্যক",
                "ক্লায়েন্ট বা অ্যাপের বোধগম্য নাম"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (সীমাহীন)",
                "প্রতি ৬০ সেকেন্ডে অনুমোদিত সর্বোচ্চ HTTP অনুরোধ"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (সীমাহীন)",
                "প্রতি ৬০ সেকেন্ডে অনুমোদিত সর্বোচ্চ মোট টোকেন"
              ],
              [
                "allowed_models",
                "string[]",
                "null (সব মডেল)",
                "ইনফারেন্সের জন্য অনুমোদিত মডেল স্লাগের তালিকা"
              ],
              [
                "expires_at",
                "ISO স্ট্রিং",
                "null (কখনো নয়)",
                "যে UTC সময়ের পরে অনুরোধ HTTP 401 ফেরত দেয়"
              ]
            ]
          }
        }
      ],
      "badge": "প্রবেশাধিকার ব্যবস্থাপনা",
      "highlights": [
        "SHA-256 ওয়ান-ওয়ে হ্যাশ: গোপন চাবি ডাটাবেসে প্লেইন টেক্সট হিসেবে সংরক্ষিত থাকে না",
        "রেট লিমিটিং: প্রতি মিনিটে রিকোয়েস্ট (RPM) এবং টোকেন (TPM) এর সুনির্দিষ্ট নিয়ন্ত্রণ",
        "মডেল হোয়াইটলিস্ট: নির্দিষ্ট মডেল বা রুটে অ্যাক্সেস সীমাবদ্ধ করুন",
        "স্বয়ংক্রিয় মেয়াদোত্তীর্ণ: অস্থায়ী অ্যাক্সেসের জন্য এক্সপায়ারি তারিখ নির্ধারণ করুন"
      ]
    },
    {
      "id": "proxies",
      "title": "প্রক্সি পরিচালনা এবং জিও-ট্যাগিং",
      "group": "management",
      "description": "প্রমাণীকৃত HTTP এবং SOCKS5 প্রক্সির মাধ্যমে ট্র্যাফিক রুট করুন, লেটেন্সি পরিমাপ এবং আঞ্চলিক ট্যাগিং সহ।",
      "subsections": [
        {
          "title": "প্রক্সি ফরম্যাটের উদাহরণ",
          "code": {
            "title": "সমর্থিত প্রক্সি URI বিন্যাস",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "বহির্গামী ট্রাফিক ও ভূগোল",
      "highlights": [
        "সম্পূর্ণ প্রোটোকল সমর্থন: HTTP, HTTPS এবং SOCKS5 (socks5://user:pass@host:port)",
        "দেশ ও জিও ট্যাগ: আঞ্চলিক বিধিনিষেধ অতিক্রম করতে ISO কোড (US, DE, SG, JP) নির্ধারণ করুন",
        "লেটেন্সি বেঞ্চমার্কিং: রিয়েল-টাইমে রাউন্ড-ট্রিপ সময় (RTT) পরীক্ষা",
        "চাবি অনুযায়ী পৃথক প্রক্সি: নির্দিষ্ট চাবি বা সরবরাহকারীর জন্য ডেডিকেটেড প্রক্সি বরাদ্দ করুন"
      ]
    },
    {
      "id": "backup-restore",
      "title": "এনক্রিপ্ট করা ব্যাকআপ এবং দুর্যোগ পুনরুদ্ধার",
      "group": "system",
      "description": "প্রদানকারী, তাদের ক্রেডেনশিয়াল ও ঐচ্ছিক প্রক্সি এনক্রিপ্ট করা JSON হিসেবে রপ্তানি বা আমদানি করুন।",
      "subsections": [
        {
          "title": "এপিআই এর মাধ্যমে ব্যাকআপ এক্সপোর্ট",
          "code": {
            "title": "এনক্রিপ্ট করা ব্যাকআপের এন্ডপয়েন্ট",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "দুর্যোগ পুনরুদ্ধার",
      "highlights": [
        "Fernet এনক্রিপশনে PBKDF2-HMAC-SHA256 দিয়ে তৈরি কী এবং এলোমেলো ১৬-বাইট সল্ট ব্যবহৃত হয়।",
        "ব্যাকআপে রাউটিং প্রোফাইল বা রাউটারের API কী থাকে না।",
        "লক্ষ্য সার্ভারে ডেটা মার্জ করার আগে আমদানির পূর্বরূপ দেখুন।",
        "সহজ মাইগ্রেশন: VPS এবং ডকার কন্টেইনারের মধ্যে দ্রুত ও মসৃণভাবে স্থানান্তর করুন"
      ]
    },
    {
      "id": "analytics",
      "title": "অ্যানালিটিক্স, লগ এবং ট্রেস পরিদর্শক",
      "group": "system",
      "description": "টোকেন অ্যাকাউন্টিং, ব্যয় অনুমান, লেটেন্সি চার্ট এবং ইন্টারেক্টিভ ওয়াটারফল ট্রেস সহ সম্পূর্ণ ট্র্যাফিক টেলিমেট্রি।",
      "subsections": [
        {
          "title": "লগ এন্ট্রি স্কিমা",
          "table": {
            "headers": [
              "ক্ষেত্র",
              "ধরন",
              "বিবরণ"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "ইনফারেন্স অনুরোধের অনন্য শনাক্তকারী"
              ],
              [
                "timestamp",
                "ISO 8601",
                "ক্লায়েন্ট অনুরোধ পাওয়ার UTC সময়"
              ],
              [
                "client_key_id",
                "string",
                "অনুমতিদাতা ক্লায়েন্ট API কীর ID অথবা 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "ক্লায়েন্ট পেলোডে পাওয়া মূল model পরামিতি"
              ],
              [
                "model_resolved",
                "string",
                "অনুরোধ পূরণ করা মডেলের মানক স্লাগ ও প্রদানকারী"
              ],
              [
                "status_code",
                "integer",
                "ক্লায়েন্টকে ফেরত দেওয়া চূড়ান্ত HTTP স্ট্যাটাস, যেমন 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "শুরু থেকে শেষ পর্যন্ত মোট সাড়ার সময়, মিলিসেকেন্ডে"
              ],
              [
                "prompt_tokens",
                "integer",
                "ইনপুট বার্তার টোকেন সংখ্যা"
              ],
              [
                "completion_tokens",
                "integer",
                "উত্তরের টোকেন সংখ্যা, যুক্তিসহ"
              ],
              [
                "cost_usd",
                "float",
                "প্রদানকারীর টোকেনের হার অনুযায়ী গণনা করা খরচ"
              ]
            ]
          }
        }
      ],
      "badge": "পর্যবেক্ষণযোগ্যতা",
      "highlights": [
        "তিন ধরণের টোকেন অ্যাকাউন্টিং: প্রম্পট, কমপ্লিশন এবং রিজনিং টোকেন স্বাধীনভাবে ট্র্যাক করা হয়",
        "ওয়াটারফল ফেইলওভার ইন্সপেক্টর: প্রতিটি হপ, টাইমআউট এবং রিট্রাই চেষ্টার ধাপে ধাপে ভিজ্যুয়ালাইজেশন",
        "রিয়েল-টাইম ব্যয় গণনা: সরবরাহকারীদের মূল্যের ভিত্তিতে মার্কিন ডলারে আনুমানিক ব্যয়ের হিসাব",
        "অডিট ট্রেইল এক্সপোর্ট: স্ট্যাটাস কোড, চাবি বা মডেলের ভিত্তিতে লগ ফিল্টার এবং ডাউনলোড করুন"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "সার্কিট ব্রেকার এবং ত্রুটি বিচ্ছিন্নকরণ",
      "group": "system",
      "description": "নির্দিষ্ট স্টেট মেশিন যা ব্যর্থ বা অতিরিক্ত লোড হওয়া সরবরাহকারীদের ট্র্যাফিক বিচ্ছিন্ন করে গ্রাহক অ্যাপ্লিকেশনগুলিকে সুরক্ষিত রাখে।",
      "subsections": [
        {
          "title": "এফএসএম স্টেট লাইফসাইকেল",
          "table": {
            "headers": [
              "পরিবর্তন",
              "শর্ত",
              "গৃহীত পদক্ষেপ"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "পরপর ৫ বার ব্যর্থতা (5xx / সময় শেষ)",
                "সার্কিট ব্রেকার খুলুন, পরিচয়তথ্য অনুপলব্ধ করুন, ৩০ সেকেন্ডের টাইমার চালান"
              ],
              [
                "OPEN -> HALF-OPEN",
                "অপেক্ষার সময় (৩০ সেকেন্ড) শেষ",
                "প্রদানকারীর সচলতা যাচাইয়ে একটি পরীক্ষার অনুরোধ দিন"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "পরীক্ষা HTTP 200-সহ সফল",
                "ব্যর্থতার সংখ্যা ০ করুন এবং পরিচয়তথ্য সক্রিয় পুলে ফেরান"
              ],
              [
                "HALF-OPEN -> OPEN",
                "পরীক্ষা ব্যর্থ বা সময় শেষ",
                "৩০ সেকেন্ড অপেক্ষা আবার শুরু করুন, পরিচয়তথ্য বিচ্ছিন্ন রাখুন"
              ]
            ]
          }
        }
      ],
      "badge": "স্থিতিস্থাপকতার ইঞ্জিন",
      "highlights": [
        "৩টি অপারেশনাল অবস্থা: CLOSED (সুস্থ), OPEN (বিচ্ছিন্ন ও ডাইভার্ট করা), HALF-OPEN (পুনরুদ্ধার পরীক্ষা)",
        "ট্রিপ শর্ত: টানা ৫ বার 5xx ত্রুটি বা নেটওয়ার্ক টাইমআউটের পর সার্কিট স্বয়ংক্রিয়ভাবে বিচ্ছিন্ন হয়",
        "কুল ডাউন সময়কাল: একটি প্রোব রিকোয়েস্ট পাঠানোর আগে ৩০ সেকেন্ডের জন্য ট্র্যাফিক দূরে রাখে",
        "গ্রাহকদের জন্য নির্বিঘ্ন: প্রায়োরিটি ফলব্যাকের পরবর্তী প্রার্থী তাত্ক্ষণিকভাবে দায়িত্ব গ্রহণ করে"
      ]
    },
    {
      "id": "api-reference",
      "title": "সম্পূর্ণ এপিআই এন্ডপয়েন্ট রেফারেন্স",
      "group": "system",
      "description": "MyAIrouter সার্ভার দ্বারা প্রদত্ত সমস্ত পাবলিক ইনফারেন্স এবং প্রশাসনিক REST এন্ডপয়েন্টের সম্পূর্ণ বিবরণ।",
      "subsections": [
        {
          "title": "পাবলিক এবং অ্যাডমিন এন্ডপয়েন্ট তালিকা",
          "table": {
            "headers": [
              "পদ্ধতি",
              "পথ",
              "প্রমাণীকরণের ধরন",
              "উদ্দেশ্য"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "OpenAI-সামঞ্জস্যপূর্ণ টেক্সট ও ভিশন চ্যাট উত্তর, স্ট্রিমিংসহ"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "model ও input JSON হিসেবে পাঠান। উত্তরে অডিও পাওয়া যায়।"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "model ও file multipart ফর্মে আপলোড করুন। ডিফল্ট উত্তর JSON।"
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One সিদ্ধান্ত ইঞ্জিন: পৃথক মানদণ্ডে অবস্থা মূল্যায়ন (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "সিদ্ধান্ত মূল্যায়নের এন্ডপয়েন্ট /v1/systemone-এর বিকল্প নাম"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "সব সক্রিয় মডেল, বিকল্প নাম, ফলব্যাক রুট ও ফিউশন দল দেখান"
              ],
              [
                "GET",
                "/api/tags",
                "ঐচ্ছিক / নেই",
                "Ollama প্রোটোকল: স্থানীয় ও রুট করা মডেল দেখায়"
              ],
              [
                "POST",
                "/api/show",
                "ঐচ্ছিক / নেই",
                "Ollama প্রোটোকল: মডেলের গঠন, পরামিতি ও লাইসেন্স দেখায়"
              ],
              [
                "GET",
                "/api/version",
                "কোনোটি নয়",
                "Ollama প্রোটোকল: সামঞ্জস্য সংস্করণের ট্যাগ ফেরত দেয়"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "প্রশাসকের সেশন / টোকেন",
                "এনক্রিপ্ট করা প্রদানকারীর পরিচয়তথ্য ও স্বাস্থ্যের পরিমাপ দেখান"
              ],
              [
                "POST",
                "/api/admin/routes",
                "প্রশাসকের সেশন / টোকেন",
                "Priority Fallback রুট তৈরি করুন"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "প্রশাসকের সেশন / টোকেন",
                "Model Fusion প্রোফাইল তৈরি করুন"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "প্রশাসকের সেশন / টোকেন",
                "সরাসরি টোকেনের পরিমাণ, বিলম্বের বণ্টন ও খরচ দেখুন"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "প্রশাসকের সেশন / টোকেন",
                "পাসফ্রেজ সুরক্ষিত এনক্রিপ্ট করা JSON ব্যাকআপ তৈরি করুন"
              ]
            ]
          }
        },
        {
          "title": "লেখা থেকে কথ্য অডিও",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "অডিও প্রতিলিপি",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST নির্দেশিকা",
      "highlights": [
        "OpenAI ইনপুট: /v1/chat/completions, /v1/models (ড্রপ-ইন ক্লায়েন্ট সামঞ্জস্য)",
        "Jev System One ডিসিশন: /v1/systemone, /v1/decisions (ডিসক্রিট মূল্যায়ন ও সম্ভাব্যতা)",
        "Ollama প্রোটোকল: /api/tags, /api/show, /api/version",
        "কোর ম্যানেজমেন্ট: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "সিস্টেম ও হেলথ: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import"
      ]
    },
    {
      "id": "errors",
      "title": "HTTP ত্রুটি কোড এবং সমস্যা সমাধান",
      "group": "system",
      "description": "রাউটার দ্বারা ফেরত দেওয়া HTTP স্ট্যাটাস কোড, JSON ত্রুটি ফরম্যাট এবং সমস্যা সমাধানের স্পষ্ট নির্দেশিকা।",
      "subsections": [
        {
          "title": "HTTP স্ট্যাটাস কোড ক্যাটালগ",
          "table": {
            "headers": [
              "অবস্থা",
              "ত্রুটির নাম",
              "সম্ভাব্য কারণ",
              "সমাধান"
            ],
            "rows": [
              [
                "400",
                "ভুল অনুরোধ",
                "ভুল বিন্যাসের JSON বডি বা অবৈধ পরামিতির ধরন",
                "API স্পেসিফিকেশন অনুযায়ী JSON সিনট্যাক্স ও ডেটার ধরন যাচাই করুন"
              ],
              [
                "401",
                "অননুমোদিত",
                "Bearer sk-router-... API কী অনুপস্থিত বা অবৈধ",
                "প্রশাসকের ইন্টারফেসে বৈধ ক্লায়েন্ট API কী তৈরি করে Authorization হেডারে পাঠান"
              ],
              [
                "403",
                "নিষিদ্ধ",
                "ক্লায়েন্ট কী আছে কিন্তু অনুরোধ করা মডেল অনুমোদিত নয়",
                "ক্লায়েন্ট কীর সেটিংসে allowed_models-এ মডেলটি যোগ করুন"
              ],
              [
                "404",
                "পাওয়া যায়নি",
                "অনুরোধ করা মডেল স্লাগ রাউটারের ডেটাবেসে নেই",
                "/v1/models দেখুন অথবা মডেল ম্যাপিং বা ফলব্যাক রুট তৈরি করুন"
              ],
              [
                "422",
                "প্রক্রিয়া করা যায়নি",
                "পেলোডের ক্ষেত্রের Pydantic যাচাই ব্যর্থ",
                "ভুল ক্ষেত্র ও ধরনের অমিল খুঁজতে ত্রুটির বিস্তারিত দেখুন"
              ],
              [
                "429",
                "অনুরোধের সীমা ছাড়িয়েছে",
                "ক্লায়েন্ট RPM বা TPM কোটা ছাড়িয়েছে, অথবা প্রদানকারী 429 ফেরত দিয়েছে",
                "সমসাময়িক অনুরোধ কমান অথবা ক্লায়েন্ট কীর RPM/TPM সীমা বাড়ান"
              ],
              [
                "502",
                "গেটওয়ে ত্রুটি",
                "সব বিকল্প প্রদানকারী ব্যর্থ হয়েছে বা ত্রুটি ফিরিয়েছে",
                "প্রদানকারীর API কী, নেটওয়ার্ক ও রাউটারের প্রক্সি সেটিং যাচাই করুন"
              ],
              [
                "504",
                "গেটওয়ের সময় শেষ",
                "প্রদানকারী নির্ধারিত সময়ে সাড়া দেয়নি",
                "মডেলের সময়সীমা বাড়ান অথবা দ্রুত প্রদানকারীর (Groq/Cerebras) ফলব্যাক রুট তৈরি করুন"
              ]
            ]
          }
        }
      ],
      "badge": "সমস্যা সমাধান",
      "highlights": [
        "স্ট্যান্ডার্ড OpenAI ত্রুটি স্কিমা: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "স্পষ্ট পার্থক্য: ক্লায়েন্ট কনফিগারেশন ত্রুটি (4xx) এবং আপস্ট্রিম প্রদানকারীর ব্যর্থতার (502/504) সুস্পষ্ট বিভাজন",
        "বাস্তবধর্মী সমাধান: বার্তাগুলি স্পষ্টভাবে নির্দেশ করে যে ব্যর্থতা কোটা, কী নাকি মডেল না পাওয়ার কারণে হয়েছে",
        "রেট লিমিট হ্যান্ডলিং: ৪২৯ প্রতিক্রিয়ায় আরপিএম এবং টিপিএম সীমা অতিক্রমের তথ্য স্পষ্ট জানানো হয়"
      ]
    },
    {
      "id": "env-config",
      "title": "এনভায়রনমেন্ট ভেরিয়েবল এবং ডিপ্লয়মেন্ট",
      "group": "system",
      "description": "ডকার, পোস্টগ্রেসকিউএল, সিস্টেমডি এবং সুরক্ষা সেটিংস সহ উৎপাদনে MyAIrouter হোস্ট করার জন্য কনফিগারেশন বিকল্প।",
      "subsections": [
        {
          "title": "প্রধান পরিবেশ ভেরিয়েবল",
          "table": {
            "headers": [
              "চলক",
              "ডিফল্ট",
              "আবশ্যক",
              "বিবরণ"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(প্রথমবার চালালে তৈরি হয়)",
                "প্রস্তাবিত",
                "সব API গোপন তথ্যের Fernet সমমিত এনক্রিপশনের ৩২-বাইট Base64 কী"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "না",
                "অ্যাসিঙ্ক্রোনাস SQLAlchemy সংযোগ স্ট্রিং, যেমন postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "না",
                "HTTP সার্ভার শোনার নেটওয়ার্ক ইন্টারফেসের IP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "না",
                "ইনফারেন্স ও প্রশাসনিক ট্রাফিকের TCP পোর্ট"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "না",
                "লগের বিস্তারিত মাত্রা: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "না",
                "ফলব্যাকের আগে প্রদানকারীর ডিফল্ট অপেক্ষা, সেকেন্ডে"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "না",
                "CORS হেডারের অনুমোদিত উৎস"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "না",
                "স্থানীয় Ollama মডেল খোঁজা ও রুট করার হোস্ট URL"
              ]
            ]
          }
        },
        {
          "title": "প্রোডাকশন ডকার কম্পোজ উদাহরণ",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "স্থাপনা",
      "highlights": [
        "ROUTER_MASTER_KEY: ডাটাবেসে সমস্ত শংসাপত্র এনক্রিপ্ট করার জন্য গুরুত্বপূর্ণ ৩২-বাইট মাস্টার চাবি",
        "DATABASE_URL: ডিফল্ট SQLite থেকে উচ্চ-কনকারেন্সি PostgreSQL এ স্থানান্তর করুন",
        "CORS_ORIGINS: সুরক্ষিত ওয়েব অ্যাক্সেসের জন্য অনুমোদিত ডোমেনের কমা-বিভক্ত তালিকা",
        "OLLAMA_BASE_URL: লোকাল ওলামা ডেমন সনাক্তকরণের বেস URL (ডিফল্ট: http://localhost:11434)"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট",
      "group": "models",
      "description": "Sub2API একীকরণ পরিকল্পা থেকে যুক্ত নতুন ইনফারেন্স, হিসাব ও প্রশাসনিক এন্ডপয়েন্ট। অসমর্থিত ক্রিয়াকলাপ প্রদানকারীর কাছে পৌঁছানোর আগেই স্পষ্টভাবে প্রত্যাখ্যাত হয়।",
      "badge": "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট",
      "highlights": [
        "Sub2API একীকরণ পরিকল্পা থেকে যুক্ত নতুন ইনফারেন্স, হিসাব ও প্রশাসনিক এন্ডপয়েন্ট। অসমর্থিত ক্রিয়াকলাপ প্রদানকারীর কাছে পৌঁছানোর আগেই স্পষ্টভাবে প্রত্যাখ্যাত হয়।",
        "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট (1)",
        "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট (2)",
        "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট (3)"
      ],
      "subsections": [
        {
          "title": "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট",
          "table": {
            "headers": [
              "এন্ডপয়েন্ট",
              "অ্যাক্সেস",
              "সমর্থিত ক্ষেত্র",
              "ত্রুটি / নোট"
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
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ]
            ]
          }
        },
        {
          "title": "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট",
          "table": {
            "headers": [
              "এন্ডপয়েন্ট",
              "সমর্থিত ক্ষেত্র",
              "ত্রুটি / নোট"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "POST /api/admin/routes/preview",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ"
              ]
            ]
          }
        },
        {
          "title": "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট",
          "bullets": [
            "Sub2API একীকরণ পরিকল্পা থেকে যুক্ত নতুন ইনফারেন্স, হিসাব ও প্রশাসনিক এন্ডপয়েন্ট। অসমর্থিত ক্রিয়াকলাপ প্রদানকারীর কাছে পৌঁছানোর আগেই স্পষ্টভাবে প্রত্যাখ্যাত হয়।",
            "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট — প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ (1).",
            "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট — প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ (2).",
            "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট — প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ (3).",
            "বর্ধিত API ও অ্যাডমিন এন্ডপয়েন্ট — প্রতিক্রিয়ার শর্ত ও সীমাবদ্ধতার বিস্তারিত স্থানীয় বিবরণ (4)."
          ]
        }
      ]
    }
  ]
};
