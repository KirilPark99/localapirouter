import { speechExample, transcriptionExample } from "./audio";
import { DocContent } from "./types";

export const hi: DocContent = {
  "ui": {
    "searchPlaceholder": "दस्तावेज़ खोजें (उदा. Ollama, Fallback, Fusion, API key)...",
    "noSectionsFound": "कोई मेल खाता अनुभाग नहीं मिला।",
    "prevSection": "पिछला अनुभाग",
    "nextSection": "अगला अनुभाग",
    "copied": "कॉपी किया गया!",
    "copy": "कोड कॉपी करें",
    "endpoints": "एंडपॉइंट्स",
    "tocTitle": "दस्तावेज़ सूची"
  },
  "sections": [
    {
      "id": "overview",
      "title": "सिस्टम अवलोकन",
      "group": "intro",
      "description": "यूनिवर्सल सेल्फ-होस्टेड एलएलएम गेटवे: डायरेक्ट, प्रायोरिटी फॉलबैक, मॉडल फ्यूजन और जेव (Jev) सिस्टम वन डिसीजन इंजन, मल्टी-प्रोवाइडर की-पूलिंग और ओलामा कम्पैटिबिलिटी।",
      "subsections": [
        {
          "title": "रूटिंग मोड की तुलना",
          "table": {
            "headers": [
              "मोड",
              "स्लग उपसर्ग",
              "लक्ष्य",
              "रणनीति",
              "विलंबता"
            ],
            "rows": [
              [
                "प्रत्यक्ष रूटिंग",
                "बिना उपसर्ग या provider/",
                "एक प्रदाता का मॉडल",
                "वैध क्रेडेंशियल में क्रमिक चक्र",
                "न्यूनतम (एक चरण)"
              ],
              [
                "प्राथमिकता फ़ॉलबैक",
                "route/*",
                "मॉडल और प्रोफ़ाइल की क्रमबद्ध शृंखला",
                "429 / 5xx पर क्रम से अगला विकल्प आज़माता है",
                "पहले प्रयास में तेज़, विफलता पर मज़बूत"
              ],
              [
                "मॉडल फ़्यूज़न",
                "fusion/*",
                "मॉडल समूह और निर्णायक",
                "समानांतर निष्पादन और सहमति संयोजन",
                "अधिक (कई मॉडल और निर्णायक तर्क)"
              ],
              [
                "Jev System One",
                "direct, /v1/systemone, jev/*",
                "असतत निर्णय मूलतत्व",
                "अंशांकित संभावनाओं के साथ मानदंडों और विकल्पों का तेज़ मूल्यांकन",
                "अत्यंत कम / तत्काल"
              ]
            ]
          }
        }
      ],
      "badge": "मुख्य संरचना",
      "highlights": [
        "4 रूटिंग इंजन: डायरेक्ट, प्रायोरिटी फॉलबैक (नेस्टेड), मॉडल फ्यूजन और जेव (Jev) सिस्टम वन डिसीजन",
        "ओपनएआई एपीआई (/v1/chat/completions) और ओलामा (/api/tags) के साथ पूर्ण कम्पैटिबिलिटी",
        "एंटरप्राइज सुरक्षा: ROUTER_MASTER_KEY द्वारा प्रबंधित AES-128-CBC फ़र्नेट एन्क्रिप्शन",
        "सर्किट ब्रेकर द्वारा स्वचालित विफलता अलगाव और प्रॉक्सी कनेक्टिविटी"
      ]
    },
    {
      "id": "quickstart",
      "title": "क्विकस्टार्ट गाइड",
      "group": "intro",
      "description": "कुछ ही सेकंड में किसी भी ओपनएआई लाइब्रेरी, cURL, या ओलामा क्लाइंट को MyAIrouter से कनेक्ट करें।",
      "subsections": [
        {
          "title": "1. cURL क्विकस्टार्ट",
          "code": {
            "title": "cURL से चैट उत्तर",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Explain quantum computing in one sentence.\"}],\n    \"temperature\": 0.7\n  }'"
          }
        },
        {
          "title": "2. पायथन ओपनएआई एसडीके",
          "code": {
            "title": "Python क्लाइंट (स्ट्रीमिंग)",
            "lang": "python",
            "content": "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"{{origin}}/v1\",\n    api_key=\"<ROUTER_API_KEY>\"\n)\n\nresponse = client.chat.completions.create(\n    model=\"route/coding-fallback\",\n    messages=[\n        {\"role\": \"system\", \"content\": \"You are an expert engineer.\"},\n        {\"role\": \"user\", \"content\": \"Write an async Python client for SSE.\"}\n    ],\n    temperature=0.2,\n    stream=True\n)\n\nfor chunk in response:\n    if chunk.choices and chunk.choices[0].delta.content:\n        print(chunk.choices[0].delta.content, end=\"\", flush=True)"
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript में OpenAI क्लाइंट",
            "lang": "typescript",
            "content": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"{{origin}}/v1\",\n  apiKey: \"<ROUTER_API_KEY>\",\n});\n\nasync function main() {\n  const completion = await client.chat.completions.create({\n    model: \"fusion/code-jury\",\n    messages: [{ role: \"user\", content: \"Compare Rust and Go for API gateways.\" }],\n  });\n  console.log(completion.choices[0].message.content);\n}\n\nmain();"
          }
        }
      ],
      "badge": "2 मिनट में सेटअप"
    },
    {
      "id": "models",
      "title": "मॉडल एड्रेसिंग और रेजोल्यूशन",
      "group": "models",
      "description": "मल्टी-मोड मॉडल एड्रेसिंग: कैनोनिकल स्लग, प्रोवाइडर-क्वालिफाइड पाथ, फॉलबैक रूट्स और फ्यूजन ज्यूरी।",
      "subsections": [
        {
          "title": "एड्रेसिंग पदानुक्रम",
          "table": {
            "headers": [
              "पता प्रकार",
              "अनुरोध उदाहरण",
              "रूटिंग व्यवहार"
            ],
            "rows": [
              [
                "मानक स्लग",
                "gemini-2.5-flash",
                "वैध क्रेडेंशियल वाला सर्वोच्च प्राथमिकता प्रदाता चुनता है"
              ],
              [
                "प्रदाता सहित",
                "openrouter/meta-llama/llama-3.3-70b",
                "केवल निर्दिष्ट प्रदाता से निष्पादन कराता है"
              ],
              [
                "रूट प्रोफ़ाइल",
                "route/coding-fallback",
                "429/5xx त्रुटियों पर बहुस्तरीय प्राथमिकता फ़ॉलबैक चलाता है"
              ],
              [
                "फ़्यूज़न प्रोफ़ाइल",
                "fusion/code-jury",
                "कई मॉडल समानांतर चलते हैं और निर्णायक मॉडल उत्तर संयोजित करता है"
              ]
            ]
          }
        },
        {
          "title": "मॉडल प्रकार: ओपनएआई (OpenAI) संगत बनाम ⚡ जेव (Jev System One)",
          "description": "MyAIrouter कैटलॉग में प्रत्येक मॉडल के लिए निष्पादन मोड कॉन्फ़िगर करने की अनुमति देता है: डिफ़ॉल्ट ओपनएआई कम्पैटिबल या हाई-स्पीड जेव (Jev) सिस्टम वन डिसीजन इंजन।",
          "bullets": [
            "डिफ़ॉल्ट मॉडल प्रकार ('openai'): मानक टेक्स्ट जनरेशन, रीज़निंग टोकन और स्ट्रीमिंग (OpenAI, Gemini, Anthropic, Ollama आदि)।",
            "जेव मोड ('jev'): कैलिब्रेटेड प्रायिकताओं के साथ असतत मानदंडों (choice, score, noul) पर त्वरित सिस्टम वन निर्णय मूल्यांकन।",
            "नेटिव बनाम एमुलेशन: नेटिव प्रदाताओं (drex.nace, experientiallabs) को शून्य विलंबता के साथ सीधे पेलोड मिलते हैं; सामान्य LLM (GPT, Claude, Gemini, Groq) स्वचालित संरचित JSON द्वारा एमुलेट होते हैं।",
            "कैटलॉग प्रबंधन: क्विक फिल्टर ('All Types', 'OpenAI', '⚡ Jev'), एकल मॉडल संपादन, और वेब यूआई में बैच अपडेट ('Set Model Type')।",
            "एपीआई समर्थन: model_type फ़ील्ड ('openai' | 'jev') GET /v1/models और GET /v1/models/{id} में लौटाया जाता है।"
          ]
        }
      ],
      "badge": "पता निर्धारण"
    },
    {
      "id": "ollama",
      "title": "ओलामा एपीआई कम्पैटिबिलिटी",
      "group": "models",
      "description": "Ollama-संगत एंडपॉइंट से मॉडल की सूची और विवरण देखें। इन्फ़रेंस के लिए OpenAI-संगत API इस्तेमाल करें।",
      "subsections": [
        {
          "title": "ओलामा सीएलआई इंटीग्रेशन",
          "code": {
            "title": "Bash / टर्मिनल",
            "lang": "bash",
            "content": "# Point your local Ollama client or IDE extension to MyAIrouter\nexport OLLAMA_HOST={{origin}}\n\n# View all registered models, route profiles, and fusion profiles\nollama list"
          }
        },
        {
          "title": "समर्थित ओलामा एंडपॉइंट्स",
          "table": {
            "headers": [
              "एंडपॉइंट",
              "विधि",
              "विवरण"
            ],
            "rows": [
              [
                "/api/tags",
                "GET",
                "सभी सक्रिय मॉडल और रूट प्रोफ़ाइल Ollama टैग प्रारूप में लौटाता है"
              ],
              [
                "/api/show",
                "POST",
                "मॉडल के विस्तृत पैरामीटर, टेम्पलेट जानकारी और संदर्भ लंबाई लौटाता है"
              ],
              [
                "/api/version",
                "GET",
                "गेटवे की संगतता संस्करण जानकारी लौटाता है"
              ]
            ]
          }
        }
      ],
      "badge": "सीधी Ollama संगतता"
    },
    {
      "id": "intelligence-ratings",
      "title": "रेटिंग्स और बेंचमार्क्स",
      "group": "models",
      "description": "आर्टिफिशियल एनालिसिस बेंचमार्क इंटीग्रेशन: क्वालिटी इंडेक्स (0-100), जेनरेशन स्पीड (टोकन/सेकंड), मूल्य और संदर्भ विंडो।",
      "subsections": [
        {
          "title": "बेंचमार्क मेट्रिक्स",
          "table": {
            "headers": [
              "मेट्रिक",
              "सीमा",
              "अर्थ"
            ],
            "rows": [
              [
                "गुणवत्ता सूचकांक",
                "0 — 100",
                "कोडिंग, गणित, तर्क और निर्देश पालन पर आधारित संयुक्त बुद्धिमत्ता सूचकांक"
              ],
              [
                "आउटपुट गति",
                "10 — 300+ tok/s",
                "वास्तविक कार्यभार पर मापी गई स्ट्रीमिंग गति का मध्यक"
              ],
              [
                "संदर्भ विंडो",
                "4K — 2M+ टोकन",
                "मॉडल संरचना द्वारा समर्थित अधिकतम इनपुट संदर्भ"
              ],
              [
                "प्रति दस लाख टोकन मूल्य",
                "$0.05 — $60.00",
                "प्रति दस लाख इनपुट और आउटपुट टोकन की अनुमानित संयुक्त लागत"
              ]
            ]
          }
        }
      ],
      "badge": "बेंचमार्क"
    },
    {
      "id": "model-limits",
      "title": "एपीआई सीमाएं और कोटा",
      "group": "models",
      "description": "टू-टियर रेट लिमिटिंग: प्रति-क्रेडेंशियल RPM/TPM सीमाओं के साथ अपस्ट्रीम खातों को सुरक्षित रखें और क्लाइंट कोटा प्रबंधित करें।",
      "subsections": [
        {
          "title": "डुअल-लेयर लिमिट एनफोर्समेंट",
          "table": {
            "headers": [
              "स्तर",
              "लक्षित वस्तु",
              "कॉन्फ़िगर करने योग्य पैरामीटर",
              "सीमा पर व्यवहार"
            ],
            "rows": [
              [
                "प्रदाता स्तर",
                "प्रदाता क्रेडेंशियल",
                "RPM सीमा, TPM सीमा, अधिकतम समवर्ती अनुरोध",
                "व्यस्त कुंजी छोड़कर अगली उपलब्ध स्वस्थ कुंजी चुनता है"
              ],
              [
                "क्लाइंट राउटर स्तर",
                "राउटर API कुंजी",
                "RPM, TPM, कुल अनुरोध कोटा, समाप्ति",
                "क्लाइंट ऐप को HTTP 429 (बहुत अधिक अनुरोध) लौटाता है"
              ]
            ]
          }
        }
      ],
      "badge": "कोटा और RPM"
    },
    {
      "id": "thinking-cot",
      "title": "रीजनिंग लेवल्स (CoT)",
      "group": "routing",
      "description": "ओपनएआई, एंथ्रोपिक, गूगल जेमिनी और ग्रोक के लिए स्वचालित अनुवाद के साथ यूनिवर्सल reasoning_effort पैरामीटर।",
      "subsections": [
        {
          "title": "रीजनिंग पैरामीटर का उदाहरण",
          "code": {
            "title": "cURL से तर्क अनुरोध",
            "lang": "bash",
            "content": "# Send standard reasoning_effort to any provider\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"gemini-2.5-flash\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Prove that the square root of 2 is irrational.\"}],\n    \"reasoning_effort\": \"high\"\n  }'"
          }
        },
        {
          "title": "प्रोवाइडर ट्रांसलेशन मैट्रिक्स",
          "table": {
            "headers": [
              "मानक पैरामीटर",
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
      "badge": "तर्क प्रयास"
    },
    {
      "id": "direct-routing",
      "title": "डायरेक्ट रूटिंग इंजन",
      "group": "routing",
      "description": "अल्ट्रा-फास्ट डायरेक्ट रूटिंग: राउंड-रॉबिन लोड बैलेंसिंग और की-फॉलबैक के साथ विशिष्ट मॉडल तक सीधी पहुंच।",
      "subsections": [
        {
          "title": "डायरेक्ट रूटिंग कोड उदाहरण",
          "code": {
            "title": "प्रत्यक्ष रूटिंग अनुरोध",
            "lang": "bash",
            "content": "# 1. Canonical slug (auto-resolves primary provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"gemini-2.5-flash\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'\n\n# 2. Provider-qualified addressing (forces specific provider)\ncurl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\"model\": \"openrouter/meta-llama/llama-3.3-70b-instruct\", \"messages\": [{\"role\":\"user\",\"content\":\"Hello!\"}]}'"
          }
        }
      ],
      "badge": "कम विलंबता"
    },
    {
      "id": "priority-fallback",
      "title": "प्रायोरिटी और फॉलबैक चेन्स",
      "group": "routing",
      "description": "429 कोटा समाप्ति या 5xx सर्वर त्रुटियों पर ऑटोमैटिक मल्टी-टियर फॉलबैक कतारें, नेस्टेड प्रोफाइल और की-ग्रुप सपोर्ट।",
      "subsections": [
        {
          "title": "फॉलबैक कार्यप्रणाली",
          "table": {
            "headers": [
              "सुविधा",
              "कॉन्फ़िगरेशन",
              "लाभ"
            ],
            "rows": [
              [
                "विकल्प क्रम",
                "क्रमबद्ध सूची (विकल्प 1 -> 2 -> 3)",
                "महँगे विकल्पों से पहले सस्ते मुख्य मॉडल आज़माता है"
              ],
              [
                "नेस्टेड प्रोफ़ाइल",
                "candidate_type: 'profile'",
                "मूल कतार साझा करता है, जैसे route/premium में route/standard"
              ],
              [
                "क्रेडेंशियल समूह",
                "credential_group: 'folder_name' or 'all'",
                "फ़ॉलबैक को टीम कुंजियों तक सीमित करता है या पूरा प्रदाता पूल चुनता है"
              ],
              [
                "ओवरराइड",
                "temperature, context_length, reasoning",
                "अनुरोध से स्वतंत्र हर फ़ॉलबैक चरण का व्यवहार समायोजित करता है"
              ]
            ]
          }
        }
      ],
      "badge": "नेस्टेड शृंखलाएँ"
    },
    {
      "id": "fusion",
      "title": "मॉडल फ्यूजन (AI एन्सेम्बल)",
      "group": "routing",
      "description": "समानांतर में कई एलएलएम निष्पादित करें और रीयल-टाइम रीजनिंग स्ट्रीमिंग के साथ एक जज मॉडल द्वारा अंतिम उत्तर तैयार करें।",
      "subsections": [
        {
          "title": "स्ट्रीमिंग डेलिबरेशन का उदाहरण",
          "code": {
            "title": "SSE फ़्यूज़न स्ट्रीम",
            "lang": "bash",
            "content": "curl {{origin}}/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"fusion/code-jury\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"Analyze time complexity of quicksort\"}],\n    \"stream\": true\n  }'\n\n# Streamed SSE chunks contain real-time deliberation in reasoning_content:\n# data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"### 🧬 Fusion Ensemble Deliberation\\n...\"}}]}\n# ...\n# data: {\"choices\":[{\"delta\":{\"content\":\"Final evaluated answer...\"}}]}"
          }
        },
        {
          "title": "जज कार्य रणनीतियाँ",
          "table": {
            "headers": [
              "रणनीति",
              "ID",
              "कार्यप्रणाली"
            ],
            "rows": [
              [
                "N में सर्वश्रेष्ठ",
                "best_of_n",
                "सभी मसौदे की तुलना कर सर्वोच्च अंक वाला पूरा उत्तर चुनता है"
              ],
              [
                "सहमति",
                "consensus",
                "श्रेष्ठ बिंदुओं को जोड़कर और मतभेद सुलझाकर एक उत्तर बनाता है"
              ],
              [
                "समीक्षा और पुनर्लेखन",
                "critique_and_rewrite",
                "हर मसौदे की कमियाँ जाँचकर बेहतर विस्तृत उत्तर लिखता है"
              ]
            ]
          }
        }
      ],
      "badge": "AI समूह"
    },
    {
      "id": "jev-systemone",
      "title": "जेव (Jev) सिस्टम वन डिसीजन इंजन",
      "group": "routing",
      "description": "स्वायत्त एजेंटों, वर्गीकरण, सुरक्षा गार्डरेल्स और कैलिब्रेटेड प्रायिकता वितरण के साथ त्वरित सिस्टम वन डिसीजन इंजन।",
      "subsections": [
        {
          "title": "निर्णय प्रिमिटिव और मूल्यांकन रूब्रिक्स",
          "table": {
            "headers": [
              "मूलतत्व",
              "प्रकार",
              "आउटपुट संरचना",
              "विवरण और उपयोग"
            ],
            "rows": [
              [
                "choice",
                "श्रेणीबद्ध",
                "probabilities: {option: float}, choice: string",
                "मंशा, प्राथमिकता और भावना जैसे अलग विकल्पों की अंशांकित संभावनाएँ निकालता है।"
              ],
              [
                "score",
                "संख्यात्मक",
                "score: float, confidence: float",
                "तय सीमा में संख्यात्मक अंक निकालता है, जैसे जोखिम 0.0-1.0 और गुणवत्ता 1-5।"
              ],
              [
                "noul",
                "बूलियन",
                "value: bool, confidence: float",
                "बूलियन कथन या सुरक्षा शर्त को विश्वास स्तर के साथ जाँचता है।"
              ]
            ]
          }
        },
        {
          "title": "REST एपीआई विशिष्टता (POST /v1/systemone)",
          "code": {
            "title": "System One निर्णय अनुरोध",
            "lang": "bash",
            "content": "curl {{origin}}/v1/systemone \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer sk-router-YOUR_KEY\" \\\n  -d '{\n    \"model\": \"experientiallabs/jev-latest\",\n    \"state\": \"User transaction: $4,990 from IP 198.51.100.4 (New Device, Location: Kyiv, Previous: New York 10m ago).\",\n    \"questions\": [\n      {\n        \"id\": \"fraud_risk\",\n        \"text\": \"What is the fraud probability category?\",\n        \"type\": \"choice\",\n        \"options\": [\"low\", \"suspicious\", \"critical_fraud\"]\n      },\n      {\n        \"id\": \"require_2fa\",\n        \"text\": \"Should step-up 2FA verification be enforced immediately?\",\n        \"type\": \"noul\"\n      }\n    ]\n  }'\n\n# Response format:\n# {\n#   \"id\": \"jev-9b2f4c1e\",\n#   \"model\": \"experientiallabs/jev-latest\",\n#   \"decisions\": {\n#     \"fraud_risk\": {\n#       \"choice\": \"critical_fraud\",\n#       \"probabilities\": {\"low\": 0.02, \"suspicious\": 0.11, \"critical_fraud\": 0.87},\n#       \"confidence\": 0.87\n#     },\n#     \"require_2fa\": {\n#       \"value\": true,\n#       \"confidence\": 0.96\n#     }\n#   }\n# }"
          }
        },
        {
          "title": "नेटिव निष्पादन बनाम इंटेलिजेंट एमुलेशन",
          "bullets": [
            "नेटिव जीरो-डिले रूटिंग: सिस्टम वन में विशेषज्ञता रखने वाले प्रदाता (drex.nace, experientiallabs, typesafe.ai) बिना किसी विलंबता के सीधे अनुरोध प्राप्त करते हैं।",
            "सार्वभौमिक एलएलएम स्ट्रक्चर्ड एमुलेशन: यदि किसी सामान्य मॉडल (उदा. gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku, ollama) में model_type='jev' सेट है, तो MyAIrouter स्वचालित रूप से एक सख्त JSON प्रॉम्प्ट बनाकर आउटपुट को सामान्य करता है।",
            "पारदर्शी चैट कम्पैटिबिलिटी: मानक POST /v1/chat/completions जेव पेलोड को पारदर्शी रूप से स्वीकार करता है और निर्णय परिणाम देता है।",
            "उपनाम (Alias) समर्थन: POST /v1/systemone और POST /v1/decisions दोनों समान कार्यक्षमता प्रदान करते हैं।"
          ]
        },
        {
          "title": "प्लेग्राउंड स्टूडियो और विज़ुअल प्रीसेट",
          "bullets": [
            "समर्पित स्टूडियो मोड: त्वरित निर्णय मॉडल का परीक्षण करने के लिए वेब कंसोल (/playground) में '⚡ Jev (System One)' टैब।",
            "State संदर्भ संपादक: मूल्यांकन के लिए समृद्ध संदर्भ (उपयोगकर्ता प्रोफ़ाइल, ऑडिट लॉग, कोड डिफ, वित्तीय लेनदेन) दर्ज करें।",
            "विज़ुअल प्रश्न निर्माता: प्रश्न जोड़ें, प्रिमिटिव प्रकार (choice, score, noul) चुनें और सीधे JSON में टॉगल करें।",
            "4 अंतर्निहित प्रीसेट: ग्राहक सहायता एस्केलेशन, सामग्री मॉडरेशन, पीआर कोड समीक्षा, और वित्तीय धोखाधड़ी जोखिम के लिए रेडीमेड टेम्पलेट।",
            "लाइव एनालिटिक्स और कोड निर्यात: वास्तविक समय प्रायिकता बार चार्ट, विश्वास गेज और cURL, Python, Node.js के लिए त्वरित कोड जनरेशन।"
          ]
        }
      ],
      "badge": "⚡ System One निर्णय",
      "highlights": [
        "सिस्टम वन डिसीजन इंजन: कैलिब्रेटेड प्रायिकताओं के साथ त्वरित वर्गीकरण और मानक मूल्यांकन",
        "3 निर्णय प्रिमिटिव: Choice (श्रेणीबद्ध वितरण), Score (मात्रात्मक स्कोर) और Noul (बूलियन निर्णय)",
        "समर्पित एंडपॉइंट्स: POST /v1/systemone, POST /v1/decisions और POST /v1/chat/completions के साथ पारदर्शी कम्पैटिबिलिटी",
        "जेव प्रदाताओं के लिए नेटिव जीरो-डिले रूटिंग + किसी भी एलएलएम के लिए इंटेलिजेंट स्ट्रक्चर्ड JSON एमुलेशन फॉलबैक",
        "इंटरएक्टिव प्लेग्राउंड स्टूडियो: State संदर्भ संपादक, विज़ुअल बिल्डर, 4 प्रीसेट, प्रायिकता चार्ट और कोड निर्यात"
      ]
    },
    {
      "id": "providers",
      "title": "समर्थित प्रदाता और की-लेस मोड",
      "group": "management",
      "description": "12+ क्लाउड एलएलएम प्रदाताओं और स्थानीय रनटाइम के साथ मूल एकीकरण, ओलामा इंस्टेंस के लिए की-लेस मोड के साथ।",
      "subsections": [
        {
          "title": "प्रदाता क्षमता मैट्रिक्स",
          "table": {
            "headers": [
              "प्रदाता",
              "ID",
              "डिफ़ॉल्ट बेस URL",
              "बिना कुंजी",
              "स्ट्रीमिंग"
            ],
            "rows": [
              [
                "OpenAI",
                "openai",
                "https://api.openai.com/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Google Gemini",
                "gemini",
                "https://generativelanguage.googleapis.com",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Groq",
                "groq",
                "https://api.groq.com/openai/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Ollama (स्थानीय)",
                "ollama",
                "http://localhost:11434",
                "हाँ",
                "हाँ (SSE/NDJSON)"
              ],
              [
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Cerebras",
                "cerebras",
                "https://api.cerebras.ai/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "OpenRouter",
                "openrouter",
                "https://openrouter.ai/api/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Mistral AI",
                "mistral",
                "https://api.mistral.ai/v1",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "xAI (Grok)",
                "xai",
                "https://api.x.ai/v1",
                "नहीं",
                "हाँ (SSE)"
              ]
            ]
          }
        },
        {
          "title": "स्थानीय ओलामा की-लेस मोड को कॉन्फ़िगर करना",
          "code": {
            "title": "API या इंटरफ़ेस से Ollama जोड़ें",
            "lang": "bash",
            "content": "curl \"{{origin}}/api/admin/providers\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Replace 123 with the ID of an existing Ollama provider configured with No Auth.\ncurl -X POST \"{{origin}}/api/admin/credentials\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"provider_id\":123,\"name\":\"Local Ollama\",\"api_key\":\"\"}'"
          }
        }
      ],
      "badge": "कई प्रदाता",
      "highlights": [
        "OpenAI, Anthropic, Gemini, Groq, DeepSeek, Cerebras, Mistral, xAI, OpenRouter का पूर्ण समर्थन",
        "की-लेस मोड: फर्जी एपीआई की के बिना स्थानीय ओलामा (http://localhost:11434) को कनेक्ट करें",
        "vLLM, LM Studio और ओपनएआई-संगत कॉर्पोरेट गेटवे के लिए कस्टम बेस यूआरएल समर्थन",
        "प्रति प्रदाता क्रेडेंशियल के लिए समर्पित HTTP/SOCKS5 प्रॉक्सी बाइंडिंग"
      ]
    },
    {
      "id": "credentials",
      "title": "अपस्ट्रीम क्रेडेंशियल और की-वॉल्ट",
      "group": "management",
      "description": "अपस्ट्रीम एपीआई कुंजियों के लिए बैंक-ग्रेड एन्क्रिप्टेड स्टोरेज, स्वचालित स्वास्थ्य जांच और ग्रुप वर्गीकरण के साथ।",
      "subsections": [
        {
          "title": "स्वास्थ्य सत्यापन शुरू करना",
          "code": {
            "title": "स्वास्थ्य जाँच एंडपॉइंट",
            "lang": "bash",
            "content": "# Replace 123 with the credential ID.\ncurl -X POST \"{{origin}}/api/admin/credentials/123/test\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\"\n\n# Example response:\n# {\"success\":true,\"latency_ms\":142.5,\"message\":\"OK\",\"models_found\":1,\"error_category\":null}"
          }
        }
      ],
      "badge": "एन्क्रिप्टेड भंडार",
      "highlights": [
        "AES-128-CBC फ़र्नेट एन्क्रिप्शन: SQLite में सहेजने से पहले कुंजियों को एन्क्रिप्ट किया जाता है",
        "की मास्किंग: मूल रहस्य कभी भी UI या लॉग में प्रदर्शित नहीं होते (उदा. sk-ant...7a9f)",
        "सक्रिय स्वास्थ्य जांच: प्रदाता सत्यापन एंडपॉइंट्स पर नियमित जांच",
        "क्रेडेंशियल समूह: कुंजियों को फ़ोल्डरों में व्यवस्थित करें (प्रोडक्शन, स्टेजिंग, बैकअप)"
      ]
    },
    {
      "id": "api-keys",
      "title": "राउटर एपीआई कुंजियाँ और अनुमतियाँ",
      "group": "management",
      "description": "क्लाइंट एक्सेस टोकन (sk-router-...) जारी करें, दर सीमाएँ (RPM/TPM) और मॉडल श्वेतसूची कॉन्फ़िगर करें।",
      "subsections": [
        {
          "title": "क्लाइंट कुंजी पैरामीटर संदर्भ",
          "table": {
            "headers": [
              "फ़ील्ड",
              "प्रकार",
              "डिफ़ॉल्ट",
              "विवरण"
            ],
            "rows": [
              [
                "name",
                "string",
                "आवश्यक",
                "क्लाइंट या ऐप का पढ़ने योग्य नाम"
              ],
              [
                "rate_limit_rpm",
                "integer",
                "null (असीमित)",
                "हर 60 सेकंड में अनुमत अधिकतम HTTP अनुरोध"
              ],
              [
                "rate_limit_tpm",
                "integer",
                "null (असीमित)",
                "हर 60 सेकंड में अनुमत अधिकतम कुल टोकन"
              ],
              [
                "allowed_models",
                "string[]",
                "null (सभी मॉडल)",
                "अनुमान के लिए अनुमत मॉडल स्लग की सूची"
              ],
              [
                "expires_at",
                "ISO स्ट्रिंग",
                "null (कभी नहीं)",
                "UTC समय जिसके बाद अनुरोध HTTP 401 लौटाते हैं"
              ]
            ]
          }
        }
      ],
      "badge": "पहुँच प्रबंधन",
      "highlights": [
        "SHA-256 वन-वे हैश: गुप्त कुंजियों को डेटाबेस में कभी भी सादे पाठ में संग्रहीत नहीं किया जाता",
        "दर सीमा: प्रति मिनट अनुरोध (RPM) और प्रति मिनट टोकन (TPM) पर बारीक नियंत्रण",
        "मॉडल श्वेतसूची: विशिष्ट मॉडलों तक सीमित पहुंच की अनुमति दें",
        "स्वचालित समाप्ति: अस्थायी एक्सेस के लिए समाप्ति तिथियां निर्धारित करें"
      ]
    },
    {
      "id": "proxies",
      "title": "प्रॉक्सी प्रबंधन और भू-टैगिंग",
      "group": "management",
      "description": "प्रमाणीकृत HTTP और SOCKS5 प्रॉक्सी के माध्यम से अपस्ट्रीम ट्रैफ़िक को रूट करें, विलंबता बेंचमार्किंग और क्षेत्रीय टैग के साथ।",
      "subsections": [
        {
          "title": "प्रॉक्सी प्रारूप उदाहरण",
          "code": {
            "title": "समर्थित प्रॉक्सी URI प्रारूप",
            "lang": "bash",
            "content": "# Standard HTTP proxy:\nhttp://proxy.corporate.internal:8080\n\n# Authenticated HTTP proxy:\nhttp://username:<PROXY_PASSWORD>@us-east.proxy-vendor.com:3128\n\n# Authenticated SOCKS5 proxy:\nsocks5://proxyuser:<PROXY_PASSWORD>@sg-node.vpn-provider.net:1080"
          }
        }
      ],
      "badge": "आउटबाउंड और भूगोल",
      "highlights": [
        "पूर्ण प्रोटोकॉल समर्थन: HTTP, HTTPS, और SOCKS5 (socks5://user:pass@host:port)",
        "देश / भू-टैग: क्षेत्रीय आवश्यकताओं को पूरा करने के लिए ISO कोड (US, DE, SG) निर्दिष्ट करें",
        "विलंबता बेंचमार्किंग: प्रत्येक प्रॉक्सी सहेजने पर रीयल-टाइम RTT राउंड-ट्रिप परीक्षण",
        "क्रेडेंशियल स्तर पर अलगाव: व्यक्तिगत एपीआई कुंजियों को समर्पित प्रॉक्सी असाइन करें"
      ]
    },
    {
      "id": "backup-restore",
      "title": "एन्क्रिप्टेड बैकअप और डिसास्टर रिकवरी",
      "group": "system",
      "description": "प्रदाता, उनके क्रेडेंशियल और वैकल्पिक प्रॉक्सी को एन्क्रिप्टेड JSON में निर्यात या आयात करें।",
      "subsections": [
        {
          "title": "एपीआई के माध्यम से बैकअप निर्यात करें",
          "code": {
            "title": "एन्क्रिप्टेड बैकअप एंडपॉइंट",
            "lang": "bash",
            "content": "curl --fail -X POST \"{{origin}}/api/admin/backup/export\" \\\n  -H \"Authorization: Bearer <ADMIN_SESSION_TOKEN>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"passphrase\":\"<PASSPHRASE_MIN_12_CHARACTERS>\"}' \\\n  -o myairouter-backup.json"
          }
        }
      ],
      "badge": "आपदा पुनर्प्राप्ति",
      "highlights": [
        "Fernet एन्क्रिप्शन, PBKDF2-HMAC-SHA256 से बनी कुंजी और यादृच्छिक 16-बाइट सॉल्ट का इस्तेमाल करता है।",
        "बैकअप में रूटिंग प्रोफ़ाइल या राउटर की API कुंजियाँ शामिल नहीं हैं।",
        "लक्ष्य सर्वर पर डेटा मिलाने से पहले आयात का पूर्वावलोकन करें।",
        "आसान माइग्रेशन: VPS नोड्स, डॉकर कंटेनरों के बीच त्वरित स्थानांतरण"
      ]
    },
    {
      "id": "analytics",
      "title": "एनालिटिक्स, लॉग और ट्रेस इंस्पेक्टर",
      "group": "system",
      "description": "टोकन लेखांकन, लागत अनुमान, विलंबता चार्ट और इंटरैक्टिव वॉटरफॉल ट्रेस के साथ एंड-टू-एंड टेलीमेट्री।",
      "subsections": [
        {
          "title": "लॉग प्रविष्टि स्कीमा",
          "table": {
            "headers": [
              "फ़ील्ड",
              "प्रकार",
              "विवरण"
            ],
            "rows": [
              [
                "id",
                "string (UUID)",
                "अनुमान अनुरोध का अद्वितीय पहचानकर्ता"
              ],
              [
                "timestamp",
                "ISO 8601",
                "क्लाइंट अनुरोध मिलने का UTC समय"
              ],
              [
                "client_key_id",
                "string",
                "अनुमति देने वाली क्लाइंट API कुंजी का ID या 'master' / 'anon'"
              ],
              [
                "model_requested",
                "string",
                "क्लाइंट पेलोड में मिला मूल model पैरामीटर"
              ],
              [
                "model_resolved",
                "string",
                "अनुरोध पूरा करने वाले मॉडल का मानक स्लग और प्रदाता"
              ],
              [
                "status_code",
                "integer",
                "क्लाइंट को लौटाया अंतिम HTTP स्टेटस, जैसे 200, 429, 502"
              ],
              [
                "latency_ms",
                "float",
                "कुल आरंभ से अंत तक उत्तर समय, मिलीसेकंड में"
              ],
              [
                "prompt_tokens",
                "integer",
                "इनपुट संदेशों में टोकन की संख्या"
              ],
              [
                "completion_tokens",
                "integer",
                "उत्तर के टोकन की संख्या, तर्क सहित"
              ],
              [
                "cost_usd",
                "float",
                "प्रदाता की टोकन दरों पर आधारित गणना की गई लागत"
              ]
            ]
          }
        }
      ],
      "badge": "अवलोकनीयता",
      "highlights": [
        "तीन-स्तरीय टोकन लेखांकन: प्रॉम्प्ट, पूर्णता और तर्क टोकन स्वतंत्र रूप से ट्रैक किए गए",
        "वॉटरफॉल फेलओवर इंस्पेक्टर: प्रत्येक हॉप, टाइमआउट और पुनः प्रयास का दृश्य विवरण",
        "लागत मीटर: प्रदाता मूल्य निर्धारण के आधार पर रीयल-टाइम अमरीकी डालर लागत अनुमान",
        "निर्यात योग्य ऑडिट ट्रेल: स्थिति कोड, क्लाइंट कुंजी या मॉडल द्वारा लॉग फ़िल्टर करें"
      ]
    },
    {
      "id": "circuit-breaker",
      "title": "सर्किट ब्रेकर और विफलता अलगाव",
      "group": "system",
      "description": "परिमित-स्थिति मशीन जो विफल या ओवरलोड प्रदाताओं को ट्रैफ़िक रोकती है, जिससे कैस्केडिंग टाइमआउट को रोका जा सके।",
      "subsections": [
        {
          "title": "FSM स्थिति जीवनचक्र",
          "table": {
            "headers": [
              "परिवर्तन",
              "शर्त",
              "की गई कार्रवाई"
            ],
            "rows": [
              [
                "CLOSED -> OPEN",
                "लगातार 5 विफलताएँ (5xx / समय समाप्त)",
                "सर्किट ब्रेकर खोलें, क्रेडेंशियल अनुपलब्ध करें, 30 सेकंड का टाइमर शुरू करें"
              ],
              [
                "OPEN -> HALF-OPEN",
                "प्रतीक्षा अवधि (30 सेकंड) समाप्त",
                "प्रदाता की उपलब्धता जाँचने के लिए एक परीक्षण अनुरोध दें"
              ],
              [
                "HALF-OPEN -> CLOSED",
                "परीक्षण HTTP 200 के साथ सफल",
                "विफलता गिनती 0 करें और क्रेडेंशियल सक्रिय पूल में लौटाएँ"
              ],
              [
                "HALF-OPEN -> OPEN",
                "परीक्षण विफल या समय समाप्त",
                "30 सेकंड प्रतीक्षा फिर शुरू करें और क्रेडेंशियल अलग रखें"
              ]
            ]
          }
        }
      ],
      "badge": "लचीलापन इंजन",
      "highlights": [
        "3 परिचालन अवस्थाएँ: CLOSED (स्वस्थ), OPEN (विफल, ट्रैफ़िक डायवर्ट), HALF-OPEN (पुनर्प्राप्ति परीक्षण)",
        "ट्रिप शर्त: लगातार 5 बार 5xx त्रुटियों या नेटवर्क टाइमआउट के बाद स्वचालित रूप से ट्रिप होता है",
        "कूलिंग डाउन अवधि: एकल परीक्षण अनुरोध भेजने से पहले 30 सेकंड के लिए ट्रैफ़िक को अलग रखता है",
        "क्लाइंट के लिए पारदर्शी: प्रायोरिटी फॉलबैक में अगला उम्मीदवार बिना किसी रुकावट के कार्यभार संभालता है"
      ]
    },
    {
      "id": "api-reference",
      "title": "पूर्ण एपीआई एंडपॉइंट संदर्भ",
      "group": "system",
      "description": "MyAIrouter सर्वर द्वारा प्रदान किए गए सभी सार्वजनिक अनुमान और प्रशासनिक REST एंडपॉइंट्स की विस्तृत सूची।",
      "subsections": [
        {
          "title": "सार्वजनिक और व्यवस्थापक एंडपॉइंट्स तालिका",
          "table": {
            "headers": [
              "विधि",
              "पथ",
              "प्रमाणीकरण योजना",
              "उद्देश्य"
            ],
            "rows": [
              [
                "POST",
                "/v1/chat/completions",
                "Bearer sk-router-...",
                "OpenAI-संगत टेक्स्ट और विज़न चैट उत्तर, स्ट्रीमिंग सहित"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "Bearer sk-router-...",
                "model और input को JSON में भेजें। जवाब में ऑडियो मिलता है।"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "Bearer sk-router-...",
                "model और file को multipart फ़ॉर्म में अपलोड करें। डिफ़ॉल्ट जवाब JSON में मिलता है।"
              ],
              [
                "POST",
                "/v1/systemone",
                "Bearer sk-router-...",
                "Jev System One निर्णय इंजन: अलग मानदंडों पर स्थिति का मूल्यांकन (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "Bearer sk-router-...",
                "निर्णय मूल्यांकन endpoint /v1/systemone का उपनाम"
              ],
              [
                "GET",
                "/v1/models",
                "Bearer sk-router-...",
                "सभी सक्रिय मॉडल, उपनाम, फ़ॉलबैक रूट और फ़्यूज़न समूह सूचीबद्ध करें"
              ],
              [
                "GET",
                "/api/tags",
                "वैकल्पिक / कोई नहीं",
                "Ollama प्रोटोकॉल: स्थानीय और रूट किए गए मॉडल दिखाता है"
              ],
              [
                "POST",
                "/api/show",
                "वैकल्पिक / कोई नहीं",
                "Ollama प्रोटोकॉल: मॉडल संरचना, पैरामीटर और लाइसेंस जाँचता है"
              ],
              [
                "GET",
                "/api/version",
                "कोई नहीं",
                "Ollama प्रोटोकॉल: संगत संस्करण टैग लौटाता है"
              ],
              [
                "GET",
                "/api/admin/credentials",
                "व्यवस्थापक सत्र / टोकन",
                "एन्क्रिप्टेड प्रदाता क्रेडेंशियल और स्वास्थ्य मेट्रिक दिखाएँ"
              ],
              [
                "POST",
                "/api/admin/routes",
                "व्यवस्थापक सत्र / टोकन",
                "Priority Fallback रूट बनाएँ"
              ],
              [
                "POST",
                "/api/admin/fusion",
                "व्यवस्थापक सत्र / टोकन",
                "Model Fusion प्रोफ़ाइल बनाएँ"
              ],
              [
                "GET",
                "/api/admin/dashboard/detailed-stats",
                "व्यवस्थापक सत्र / टोकन",
                "रीयल-टाइम टोकन मात्रा, विलंबता वितरण और लागत पाएँ"
              ],
              [
                "POST",
                "/api/admin/backup/export",
                "व्यवस्थापक सत्र / टोकन",
                "पासफ़्रेज़ से सुरक्षित एन्क्रिप्टेड JSON बैकअप बनाएँ"
              ]
            ]
          }
        },
        {
          "title": "वाणी संश्लेषण",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/speech\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"<TTS_MODEL_ID>\",\"input\":\"Hello!\",\"response_format\":\"mp3\"}' \\\n  -o speech.mp3"
          }
        },
        {
          "title": "ऑडियो का लिप्यंतरण",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": "curl \"{{origin}}/v1/audio/transcriptions\" \\\n  -H \"Authorization: Bearer <ROUTER_API_KEY>\" \\\n  -F \"model=<STT_MODEL_ID>\" \\\n  -F \"file=@speech.mp3\""
          }
        }
      ],
      "badge": "REST संदर्भ",
      "highlights": [
        "OpenAI इनपुट: /v1/chat/completions, /v1/models (पूर्ण क्लाइंट संगतता)",
        "Jev System One डिसीजन: /v1/systemone, /v1/decisions (असतत निर्णय मूल्यांकन)",
        "Ollama प्रोटोकॉल: /api/tags, /api/show, /api/version",
        "कोर प्रबंधन: /api/admin/credentials, /api/admin/models, /api/admin/routes, /api/admin/fusion",
        "सिस्टम और स्वास्थ्य: /api/health/ready, /api/admin/backup/export, /api/admin/backup/preview, /api/admin/backup/import"
      ]
    },
    {
      "id": "errors",
      "title": "HTTP त्रुटि कोड और समस्या निवारण",
      "group": "system",
      "description": "राउटर द्वारा लौटाए गए HTTP स्थिति कोड, JSON त्रुटि प्रारूप विनिर्देशों और समस्या निवारण चरणों का विस्तृत विवरण।",
      "subsections": [
        {
          "title": "HTTP स्थिति कोड कैटलॉग",
          "table": {
            "headers": [
              "स्थिति",
              "त्रुटि नाम",
              "संभावित कारण",
              "समाधान"
            ],
            "rows": [
              [
                "400",
                "गलत अनुरोध",
                "विकृत JSON बॉडी या अमान्य पैरामीटर प्रकार",
                "API विनिर्देश के अनुसार JSON सिंटैक्स और डेटा प्रकार जाँचें"
              ],
              [
                "401",
                "अनधिकृत",
                "Bearer sk-router-... API कुंजी अनुपस्थित या अमान्य है",
                "व्यवस्थापक इंटरफ़ेस में वैध क्लाइंट API कुंजी बनाएँ और Authorization हेडर में भेजें"
              ],
              [
                "403",
                "निषिद्ध",
                "क्लाइंट कुंजी मौजूद है लेकिन माँगा गया मॉडल अनुमत नहीं है",
                "क्लाइंट कुंजी की सेटिंग में allowed_models में मॉडल जोड़ें"
              ],
              [
                "404",
                "नहीं मिला",
                "माँगा गया मॉडल स्लग राउटर डेटाबेस में नहीं है",
                "/v1/models जाँचें या मॉडल मैपिंग / फ़ॉलबैक रूट बनाएँ"
              ],
              [
                "422",
                "असंसाधनीय डेटा",
                "पेलोड फ़ील्ड का Pydantic सत्यापन विफल",
                "गलत फ़ील्ड और प्रकार की असंगति खोजने के लिए त्रुटि विवरण देखें"
              ],
              [
                "429",
                "अनुरोध सीमा पार",
                "क्लाइंट ने RPM या TPM कोटा पार किया, या प्रदाता ने 429 लौटाया",
                "समवर्ती अनुरोध घटाएँ या क्लाइंट कुंजी में RPM/TPM सीमाएँ बढ़ाएँ"
              ],
              [
                "502",
                "गेटवे त्रुटि",
                "सभी संभावित प्रदाता विफल हुए या त्रुटि लौटाई",
                "प्रदाता API कुंजियाँ, नेटवर्क और राउटर प्रॉक्सी सेटिंग जाँचें"
              ],
              [
                "504",
                "गेटवे समय समाप्त",
                "प्रदाता ने समय सीमा के भीतर उत्तर नहीं दिया",
                "मॉडल समय सीमा बढ़ाएँ या तेज़ प्रदाता (Groq/Cerebras) के लिए फ़ॉलबैक बनाएँ"
              ]
            ]
          }
        }
      ],
      "badge": "समस्या निवारण",
      "highlights": [
        "मानक OpenAI त्रुटि स्कीमा: {\"error\": {\"message\": \"...\", \"type\": \"...\", \"code\": \"...\"}}",
        "स्पष्ट अंतर: क्लाइंट त्रुटियों (4xx) को अपस्ट्रीम प्रदाता विफलताओं (502/504) से अलग करता है",
        "सटीक निदान: विशिष्ट त्रुटि संदेश बताते हैं कि विफलता कोटा, प्रमाणीकरण या मॉडल के कारण हुई",
        "दर सीमा प्रबंधन: 429 प्रतिक्रियाएं RPM और TPM के लिए पुनः प्रयास के स्पष्ट संकेत देती हैं"
      ]
    },
    {
      "id": "env-config",
      "title": "पर्यावरण चर और परिनियोजन",
      "group": "system",
      "description": "Docker, PostgreSQL, systemd और कस्टम सुरक्षा सेटिंग्स के साथ MyAIrouter को उत्पादन में होस्ट करने के लिए कॉन्फ़िगरेशन विकल्प।",
      "subsections": [
        {
          "title": "मुख्य पर्यावरण चर",
          "table": {
            "headers": [
              "चर",
              "डिफ़ॉल्ट",
              "आवश्यक",
              "विवरण"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "(पहली बार चलाने पर बनता है)",
                "अनुशंसित",
                "सभी API सीक्रेट के Fernet सममित एन्क्रिप्शन की 32-बाइट Base64 कुंजी"
              ],
              [
                "DATABASE_URL",
                "sqlite+aiosqlite:///./router.db",
                "नहीं",
                "असिंक्रोनस SQLAlchemy कनेक्शन स्ट्रिंग, जैसे postgresql+asyncpg://user:pass@host/db"
              ],
              [
                "ROUTER_HOST",
                "0.0.0.0",
                "नहीं",
                "HTTP सर्वर सुनने के लिए नेटवर्क इंटरफ़ेस IP"
              ],
              [
                "ROUTER_PORT",
                "8000",
                "नहीं",
                "अनुमान और व्यवस्थापन ट्रैफ़िक का TCP पोर्ट"
              ],
              [
                "LOG_LEVEL",
                "INFO",
                "नहीं",
                "लॉग विवरण स्तर: DEBUG, INFO, WARNING, ERROR, CRITICAL"
              ],
              [
                "DEFAULT_TIMEOUT",
                "60.0",
                "नहीं",
                "फ़ॉलबैक से पहले प्रदाता की डिफ़ॉल्ट प्रतीक्षा, सेकंड में"
              ],
              [
                "CORS_ORIGINS",
                "*",
                "नहीं",
                "CORS हेडर के लिए अनुमत मूल"
              ],
              [
                "OLLAMA_BASE_URL",
                "http://localhost:11434",
                "नहीं",
                "स्थानीय Ollama मॉडल खोजने और रूट करने के लिए होस्ट URL"
              ]
            ]
          }
        },
        {
          "title": "उत्पादन डॉकर कम्पोज़ उदाहरण",
          "code": {
            "title": "docker-compose.prod.yml",
            "lang": "yaml",
            "content": "version: \"3.8\"\n\nservices:\n  myairouter:\n    image: myairouter:latest\n    restart: always\n    ports:\n      - \"8000:8000\"\n    environment:\n      - ROUTER_MASTER_KEY=<GENERATED_ROUTER_MASTER_KEY>\n      - DATABASE_URL=postgresql+asyncpg://router:<POSTGRES_PASSWORD>@postgres:5432/routerdb\n      - ROUTER_PORT=8000\n      - ROUTER_HOST=0.0.0.0\n      - LOG_LEVEL=INFO\n      - DEFAULT_TIMEOUT=45.0\n      - CORS_ORIGINS=https://ai.yourcompany.internal\n    depends_on:\n      - postgres\n\n  postgres:\n    image: postgres:16-alpine\n    restart: always\n    environment:\n      POSTGRES_USER: router\n      POSTGRES_PASSWORD: <POSTGRES_PASSWORD>\n      POSTGRES_DB: routerdb\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n\nvolumes:\n  pgdata:"
          }
        }
      ],
      "badge": "परिनियोजन",
      "highlights": [
        "ROUTER_MASTER_KEY: डेटाबेस में सभी क्रेडेंशियल को एन्क्रिप्ट करने के लिए महत्वपूर्ण 32-बाइट कुंजी",
        "DATABASE_URL: डिफ़ॉल्ट SQLite से उच्च-समवर्ती PostgreSQL पर स्विच करें",
        "CORS_ORIGINS: सुरक्षित वेब क्लाइंट एक्सेस के लिए अनुमत ऑरिजिन की सूची",
        "OLLAMA_BASE_URL: स्थानीय या दूरस्थ ओलामा डेमॉन के लिए डिफ़ॉल्ट खोज यूआरएल"
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "विस्तारित API और एडमिन एंडपॉइंट",
      "group": "models",
      "description": "Sub2API एकीकरण योजना से जोड़े गए नए अनुमान, लेखांकन और प्रशासन एंडपॉइंट। असमर्थित संचालन प्रदाता तक पहुँचने से पहले स्पष्ट रूप से अस्वीकार कर दिए जाते हैं।",
      "badge": "विस्तारित API और एडमिन एंडपॉइंट",
      "highlights": [
        "Sub2API एकीकरण योजना से जोड़े गए नए अनुमान, लेखांकन और प्रशासन एंडपॉइंट। असमर्थित संचालन प्रदाता तक पहुँचने से पहले स्पष्ट रूप से अस्वीकार कर दिए जाते हैं।",
        "विस्तारित API और एडमिन एंडपॉइंट (1)",
        "विस्तारित API और एडमिन एंडपॉइंट (2)",
        "विस्तारित API और एडमिन एंडपॉइंट (3)"
      ],
      "subsections": [
        {
          "title": "विस्तारित API और एडमिन एंडपॉइंट",
          "table": {
            "headers": [
              "एंडपॉइंट",
              "पहुँच",
              "समर्थित फ़ील्ड",
              "त्रुटियाँ / नोट्स"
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
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "GET /v1/usage",
                "Router API key required",
                "start, end (ISO-8601 with timezone)",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "POST /v1/responses",
                "Router API key",
                "model, input, tools, store=false, stream",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer router key required",
                "ResponsesRequest frames or response.cancel",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ]
            ]
          }
        },
        {
          "title": "विस्तारित API और एडमिन एंडपॉइंट",
          "table": {
            "headers": [
              "एंडपॉइंट",
              "समर्थित फ़ील्ड",
              "त्रुटियाँ / नोट्स"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "POST /api/admin/routes/preview",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "Transport route cooldowns",
                "प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण"
              ]
            ]
          }
        },
        {
          "title": "विस्तारित API और एडमिन एंडपॉइंट",
          "bullets": [
            "Sub2API एकीकरण योजना से जोड़े गए नए अनुमान, लेखांकन और प्रशासन एंडपॉइंट। असमर्थित संचालन प्रदाता तक पहुँचने से पहले स्पष्ट रूप से अस्वीकार कर दिए जाते हैं।",
            "विस्तारित API और एडमिन एंडपॉइंट — प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण (1).",
            "विस्तारित API और एडमिन एंडपॉइंट — प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण (2).",
            "विस्तारित API और एडमिन एंडपॉइंट — प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण (3).",
            "विस्तारित API और एडमिन एंडपॉइंट — प्रतिक्रिया की शर्तों और लागू सीमाओं का विस्तृत स्थानीयकृत विवरण (4)."
          ]
        }
      ]
    }
  ]
};
