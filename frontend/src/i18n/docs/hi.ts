import { examples } from "./examples";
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
      "description": "मॉडल या रूटिंग प्रोफ़ाइल चुनें। उपलब्धता प्रदाताओं और API कुंजी की अनुमतियों पर निर्भर है।",
      "subsections": [
        {
          "title": "रूटिंग मोड की तुलना",
          "table": {
            "headers": [
              "मोड",
              "model / API",
              "लक्ष्य"
            ],
            "rows": [
              [
                "प्रत्यक्ष रूटिंग",
                "provider/model",
                "एक प्रदाता का मॉडल"
              ],
              [
                "प्राथमिकता फ़ॉलबैक",
                "route/*",
                "मॉडल और प्रोफ़ाइल की क्रमबद्ध शृंखला"
              ],
              [
                "मॉडल फ़्यूज़न",
                "fusion/*",
                "मॉडल समूह और निर्णायक"
              ],
              [
                "Jev System One",
                "POST /v1/systemone",
                "असतत निर्णय मूलतत्व"
              ],
              [
                "निर्णायक राउटर",
                "judge/*",
                "उत्तर बनाने से पहले निर्णायक मॉडल एक विकल्प चुनता है।"
              ],
              [
                "सहेजा गया प्रॉम्प्ट",
                "prompt/*",
                "कॉन्फ़िगर किए गए लक्ष्य पर सहेजा गया प्रॉम्प्ट लागू होता है।"
              ]
            ]
          }
        }
      ],
      "badge": "मुख्य संरचना",
      "highlights": [
        "एंटरप्राइज सुरक्षा: ROUTER_MASTER_KEY द्वारा प्रबंधित AES-128-CBC फ़र्नेट एन्क्रिप्शन"
      ]
    },
    {
      "id": "quickstart",
      "title": "क्विकस्टार्ट गाइड",
      "group": "intro",
      "description": "राउटर की API कुंजी बनाएँ। <ROUTER_API_KEY> की जगह यह कुंजी और <MODEL_ID> की जगह GET /v1/models से मिली आईडी डालें। अनुरोध से प्रदाता का कोटा खर्च हो सकता है।",
      "subsections": [
        {
          "title": "1. cURL क्विकस्टार्ट",
          "code": {
            "title": "cURL से चैट उत्तर",
            "lang": "bash",
            "content": examples.chat
          }
        },
        {
          "title": "2. पायथन ओपनएआई एसडीके",
          "code": {
            "title": "Python क्लाइंट (स्ट्रीमिंग)",
            "lang": "python",
            "content": examples.python
          }
        },
        {
          "title": "3. Node.js / TypeScript",
          "code": {
            "title": "TypeScript में OpenAI क्लाइंट",
            "lang": "typescript",
            "content": examples.typescript
          }
        }
      ]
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
                "मॉडल आईडी",
                "openai/gpt-oss-20b",
                "किसी खास प्रदाता के लिए /v1/models की पूरी आईडी दें। एक ही छोटी मॉडल आईडी कई प्रदाताओं की हो सकती है।"
              ],
              [
                "प्रदाता सहित",
                "groq/openai/gpt-oss-20b",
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
              ],
              [
                "निर्णायक राउटर",
                "judge/<slug>",
                "उत्तर बनाने से पहले निर्णायक मॉडल एक विकल्प चुनता है।"
              ],
              [
                "सहेजा गया प्रॉम्प्ट",
                "prompt/<slug>",
                "कॉन्फ़िगर किए गए लक्ष्य पर सहेजा गया प्रॉम्प्ट लागू होता है।"
              ]
            ]
          }
        },
        {
          "title": "मॉडल के प्रकार",
          "description": "GET /v1/models → data[].model_type",
          "bullets": [
            "openai → /v1/chat/completions",
            "jev → /v1/systemone",
            "audio → /v1/audio/transcriptions",
            "tts → /v1/audio/speech"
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
          "title": "cURL · राउटर कुंजी या व्यवस्थापक सत्र",
          "code": {
            "title": "GET /api/tags · POST /api/show",
            "lang": "bash",
            "content": examples.ollama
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
      ]
    },
    {
      "id": "intelligence-ratings",
      "title": "रेटिंग्स और बेंचमार्क्स",
      "group": "models",
      "description": "रेटिंग और कीमतें उपलब्ध डेटा पर निर्भर हैं। अनुपलब्ध मान को शून्य न मानें।",
      "subsections": [
        {
          "title": "बेंचमार्क मेट्रिक्स",
          "table": {
            "headers": [
              "मेट्रिक",
              "फ़ील्ड",
              "अर्थ"
            ],
            "rows": [
              [
                "गुणवत्ता सूचकांक",
                "intelligence_index",
                "कोडिंग, गणित, तर्क और निर्देश पालन पर आधारित संयुक्त बुद्धिमत्ता सूचकांक"
              ],
              [
                "आउटपुट गति",
                "speed_tokens_per_sec",
                "वास्तविक कार्यभार पर मापी गई स्ट्रीमिंग गति का मध्यक"
              ],
              [
                "संदर्भ विंडो",
                "context_length",
                "मॉडल संरचना द्वारा समर्थित अधिकतम इनपुट संदर्भ"
              ],
              [
                "प्रति दस लाख टोकन मूल्य",
                "input_price_per_1m / output_price_per_1m",
                "USD / 1M"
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
      "description": "एडैप्टर को टोकन बजट चाहिए तो राउटर reasoning_effort से इसकी गणना करता है। समर्थन मॉडल पर निर्भर है।",
      "subsections": [
        {
          "title": "reasoning_effort",
          "code": {
            "title": "cURL से तर्क अनुरोध",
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
      "badge": "तर्क प्रयास"
    },
    {
      "id": "direct-routing",
      "title": "डायरेक्ट रूटिंग इंजन",
      "group": "routing",
      "description": "किसी खास प्रदाता के लिए /v1/models की पूरी आईडी दें। एक ही छोटी मॉडल आईडी कई प्रदाताओं की हो सकती है।",
      "subsections": [
        {
          "title": "डायरेक्ट रूटिंग कोड उदाहरण",
          "code": {
            "title": "प्रत्यक्ष रूटिंग अनुरोध",
            "lang": "bash",
            "content": examples.direct
          }
        }
      ]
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
                "priority_order",
                "Adaptive समान प्राथमिकता में सबसे कम व्यस्त प्रोफ़ाइल चुनता है।"
              ],
              [
                "नेस्टेड प्रोफ़ाइल",
                "candidate_type=\"profile\", target_profile_id",
                "मूल कतार साझा करता है, जैसे route/premium में route/standard"
              ],
              [
                "क्रेडेंशियल समूह",
                "credential_group=\"team\"",
                "फ़ॉलबैक को टीम कुंजियों तक सीमित करता है या पूरा प्रदाता पूल चुनता है"
              ],
              [
                "ओवरराइड",
                "temperature, thinking_effort",
                "अनुरोध से स्वतंत्र हर फ़ॉलबैक चरण का व्यवहार समायोजित करता है"
              ]
            ]
          },
          "description": "रूटिंग रणनीतियाँ (strategy) → priority, cache-optimized, round_robin, least_latency, adaptive"
        }
      ],
      "badge": "नेस्टेड शृंखलाएँ"
    },
    {
      "id": "fusion",
      "title": "मॉडल फ्यूजन (AI एन्सेम्बल)",
      "group": "routing",
      "description": "निर्णायक मॉडल उत्तरों को मिलाता या चुनता है। एक अनुरोध से प्रदाताओं को कई कॉल हो सकती हैं।",
      "subsections": [
        {
          "title": "स्ट्रीमिंग डेलिबरेशन का उदाहरण",
          "code": {
            "title": "SSE · fusion/<slug>",
            "lang": "bash",
            "content": examples.fusion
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
                "मॉडल फ़्यूज़न",
                "synthesize",
                "निर्णायक मॉडल उत्तरों को मिलाता या चुनता है। एक अनुरोध से प्रदाताओं को कई कॉल हो सकती हैं।"
              ],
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
      "description": "state और प्रश्न आईडी को कुंजी बनाकर questions ऑब्जेक्ट भेजें। उन्हीं आईडी से answers में परिणाम देखें। निष्पादन मूल या अनुकरण आधारित हो सकता है।",
      "subsections": [
        {
          "title": "निर्णय प्रिमिटिव और मूल्यांकन रूब्रिक्स",
          "table": {
            "headers": [
              "मूलतत्व",
              "प्रकार",
              "आउटपुट संरचना"
            ],
            "rows": [
              [
                "choice",
                "श्रेणीबद्ध",
                "choice, probabilities"
              ],
              [
                "score",
                "संख्यात्मक",
                "score, probabilities"
              ],
              [
                "noul",
                "बूलियन",
                "answer, probability"
              ]
            ]
          }
        },
        {
          "title": "REST एपीआई विशिष्टता (POST /v1/systemone)",
          "code": {
            "title": "System One निर्णय अनुरोध",
            "lang": "bash",
            "content": examples.jev
          }
        },
        {
          "title": "प्लेग्राउंड स्टूडियो और विज़ुअल प्रीसेट",
          "bullets": [
            "State संदर्भ संपादक: मूल्यांकन के लिए समृद्ध संदर्भ (उपयोगकर्ता प्रोफ़ाइल, ऑडिट लॉग, कोड डिफ, वित्तीय लेनदेन) दर्ज करें।",
            "विज़ुअल प्रश्न निर्माता: प्रश्न जोड़ें, प्रिमिटिव प्रकार (choice, score, noul) चुनें और सीधे JSON में टॉगल करें।"
          ]
        }
      ],
      "badge": "⚡ System One निर्णय",
      "highlights": [
        "3 निर्णय प्रिमिटिव: Choice (श्रेणीबद्ध वितरण), Score (मात्रात्मक स्कोर) और Noul (बूलियन निर्णय)"
      ]
    },
    {
      "id": "providers",
      "title": "समर्थित प्रदाता और की-लेस मोड",
      "group": "management",
      "description": "vLLM, LM Studio और ओपनएआई-संगत कॉर्पोरेट गेटवे के लिए कस्टम बेस यूआरएल समर्थन",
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
                "google",
                "https://generativelanguage.googleapis.com",
                "नहीं",
                "हाँ (SSE)"
              ],
              [
                "Anthropic",
                "anthropic",
                "https://api.anthropic.com",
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
                "DeepSeek",
                "deepseek",
                "https://api.deepseek.com",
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
          "title": "प्रदाता",
          "code": {
            "title": "GET /api/admin/providers",
            "lang": "bash",
            "content": examples.providers
          }
        }
      ],
      "badge": "कई प्रदाता",
      "highlights": [
        "की-लेस मोड: फर्जी एपीआई की के बिना स्थानीय ओलामा (http://localhost:11434) को कनेक्ट करें",
        "प्रति प्रदाता क्रेडेंशियल के लिए समर्पित HTTP/SOCKS5 प्रॉक्सी बाइंडिंग"
      ]
    },
    {
      "id": "credentials",
      "title": "अपस्ट्रीम क्रेडेंशियल और की-वॉल्ट",
      "group": "management",
      "description": "प्रदाता की कुंजियाँ ROUTER_MASTER_KEY से एन्क्रिप्ट होती हैं। प्रोफ़ाइल जाँच से प्रदाता को अनुरोध भेजा जा सकता है।",
      "subsections": [
        {
          "title": "क्रेडेंशियल कुंजियाँ",
          "code": {
            "title": "GET /api/admin/credentials",
            "lang": "bash",
            "content": examples.credentials
          },
          "bullets": [
            "POST /api/admin/credentials/{credential_id}/test",
            "प्रोफ़ाइल जाँच केवल INVALID हटाती है; दर सीमाएँ बनी रहती हैं।"
          ]
        }
      ],
      "badge": "एन्क्रिप्टेड भंडार",
      "highlights": [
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
                "[\"*\"]",
                "अनुमान के लिए अनुमत मॉडल स्लग की सूची"
              ],
              [
                "expiration_date",
                "ISO स्ट्रिंग",
                "null (कभी नहीं)",
                "UTC समय जिसके बाद अनुरोध HTTP 401 लौटाते हैं"
              ],
              [
                "allowed_routes",
                "string[]",
                "[\"*\"]",
                "प्राथमिकता फ़ॉलबैक"
              ],
              [
                "allowed_fusions",
                "string[]",
                "[\"*\"]",
                "मॉडल फ़्यूज़न"
              ],
              [
                "allowed_judges",
                "string[]",
                "[\"*\"]",
                "निर्णायक राउटर"
              ]
            ]
          }
        }
      ],
      "badge": "पहुँच प्रबंधन",
      "highlights": [
        "दर सीमा: प्रति मिनट अनुरोध (RPM) और प्रति मिनट टोकन (TPM) पर बारीक नियंत्रण",
        "स्वचालित समाप्ति: अस्थायी एक्सेस के लिए समाप्ति तिथियां निर्धारित करें"
      ]
    },
    {
      "id": "proxies",
      "title": "प्रॉक्सी प्रबंधन और भू-टैगिंग",
      "group": "management",
      "description": "प्रति प्रदाता क्रेडेंशियल के लिए समर्पित HTTP/SOCKS5 प्रॉक्सी बाइंडिंग",
      "subsections": [
        {
          "title": "प्रॉक्सी प्रारूप उदाहरण",
          "code": {
            "title": "समर्थित प्रॉक्सी URI प्रारूप",
            "lang": "text",
            "content": examples.proxies
          }
        }
      ],
      "badge": "आउटबाउंड और भूगोल",
      "highlights": [
        "पूर्ण प्रोटोकॉल समर्थन: HTTP, HTTPS, और SOCKS5 (socks5://user:pass@host:port)",
        "देश / भू-टैग: क्षेत्रीय आवश्यकताओं को पूरा करने के लिए ISO कोड (US, DE, SG) निर्दिष्ट करें"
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
            "content": examples.backup
          }
        }
      ],
      "badge": "आपदा पुनर्प्राप्ति",
      "highlights": [
        "Fernet एन्क्रिप्शन, PBKDF2-HMAC-SHA256 से बनी कुंजी और यादृच्छिक 16-बाइट सॉल्ट का इस्तेमाल करता है।",
        "बैकअप में रूटिंग प्रोफ़ाइल या राउटर की API कुंजियाँ शामिल नहीं हैं।",
        "लक्ष्य सर्वर पर डेटा मिलाने से पहले आयात का पूर्वावलोकन करें।"
      ]
    },
    {
      "id": "analytics",
      "group": "system",
      "title": "विश्लेषण",
      "description": "विश्लेषण में प्रदाता, मॉडल और स्ट्रीमिंग मोड के अनुसार फ़िल्टर करें। हर प्रयास को देखने के लिए फ़िल्टर किए हुए लॉग खोलें।",
      "subsections": [
        {
          "title": "GET /api/admin/logs",
          "description": "कंसोल में त्रुटियाँ और उपयोग देखें। अनुमान बिल नहीं हैं; सामग्री लॉगिंग डिफ़ॉल्ट रूप से बंद है।",
          "table": {
            "headers": [
              "फ़ील्ड",
              "अर्थ"
            ],
            "rows": [
              [
                "request_id",
                "अनुरोध आईडी"
              ],
              [
                "requested_model",
                "अनुरोधित मॉडल"
              ],
              [
                "status",
                "परिणाम स्थिति"
              ],
              [
                "status_code",
                "HTTP"
              ],
              [
                "latency_ms",
                "विलंब (मिलीसेकंड)"
              ],
              [
                "input_tokens + output_tokens",
                "कुल टोकन"
              ],
              [
                "estimated_cost_usd",
                "अनुमानित लागत USD में"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "circuit-breaker",
      "group": "system",
      "title": "सर्किट ब्रेकर",
      "description": "उपलब्धता क्रेडेंशियल, मॉडल, प्रोजेक्ट और प्रॉक्सी की सीमाओं पर निर्भर करती है।",
      "subsections": [
        {
          "title": "GET /api/admin/credentials",
          "description": "प्रतीक्षा के बाद पुनः प्रयास संभव है; सफलता सामान्य स्थिति लौटाती है। डिफ़ॉल्ट सीमा 3 पुनः प्रयास योग्य त्रुटियाँ और 60 सेकंड है।",
          "table": {
            "headers": [
              "स्थिति",
              "अर्थ"
            ],
            "rows": [
              [
                "HEALTHY",
                "सफल अनुरोधों के बाद उपलब्ध"
              ],
              [
                "DEGRADED",
                "त्रुटियाँ मिलीं"
              ],
              [
                "COOLDOWN / RATE_LIMITED",
                "अस्थायी प्रतीक्षा या दर सीमा"
              ],
              [
                "INVALID",
                "प्रमाणीकरण विफल; क्रेडेंशियल ठीक करें"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "api-reference",
      "title": "API संदर्भ",
      "group": "system",
      "description": "इस सर्वर पर पूरा HTTP स्कीमा देखने के लिए /openapi.json खोलें।",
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
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "OpenAI-संगत टेक्स्ट और विज़न चैट उत्तर, स्ट्रीमिंग सहित"
              ],
              [
                "POST",
                "/v1/audio/speech",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "model और input को JSON में भेजें। जवाब में ऑडियो मिलता है।"
              ],
              [
                "POST",
                "/v1/audio/transcriptions",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "model और file को multipart फ़ॉर्म में अपलोड करें। डिफ़ॉल्ट जवाब JSON में मिलता है।"
              ],
              [
                "POST",
                "/v1/systemone",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "Jev System One निर्णय इंजन: अलग मानदंडों पर स्थिति का मूल्यांकन (choice, score, noul)"
              ],
              [
                "POST",
                "/v1/decisions",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "निर्णय मूल्यांकन endpoint /v1/systemone का उपनाम"
              ],
              [
                "GET",
                "/v1/models",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "सभी सक्रिय मॉडल, उपनाम, फ़ॉलबैक रूट और फ़्यूज़न समूह सूचीबद्ध करें"
              ],
              [
                "POST",
                "/v1/messages",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "Anthropic Messages"
              ],
              [
                "POST",
                "/v1/embeddings",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "अमान्य इनपुट या असमर्थित मॉडल पर 400; वेक्टर लॉग नहीं होते।"
              ],
              [
                "POST",
                "/v1/messages/count_tokens",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "प्रदाता को कॉल किए बिना अनुमानित input_tokens लौटाता है।"
              ],
              [
                "GET",
                "/v1/usage",
                "राउटर कुंजी आवश्यक",
                "केवल इस कुंजी का कुल; समय क्षेत्र आवश्यक, अधिकतम 366 दिन।"
              ],
              [
                "POST",
                "/v1/responses",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "स्थिति सहेजने वाले विकल्प अस्वीकार होते हैं; पूरा इनपुट फिर भेजें।"
              ],
              [
                "WebSocket",
                "/v1/responses",
                "Bearer राउटर कुंजी आवश्यक",
                "अमान्य कुंजी पर 4401 से कनेक्शन बंद; डिस्कनेक्ट पर जनरेशन दोबारा नहीं चलता।"
              ],
              [
                "GET / POST",
                "/api/tags",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "सभी सक्रिय मॉडल और रूट प्रोफ़ाइल Ollama टैग प्रारूप में लौटाता है"
              ],
              [
                "POST",
                "/api/show",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "मॉडल के विस्तृत पैरामीटर, टेम्पलेट जानकारी और संदर्भ लंबाई लौटाता है"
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
              ],
              [
                "GET",
                "/api/health/ready",
                "कोई नहीं",
                "{\"ready\":true}"
              ]
            ]
          }
        },
        {
          "title": "वाणी संश्लेषण",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": speechExample
          }
        },
        {
          "title": "ऑडियो का लिप्यंतरण",
          "code": {
            "title": "cURL",
            "lang": "bash",
            "content": transcriptionExample
          }
        }
      ],
      "badge": "REST संदर्भ",
      "highlights": [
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
                "503",
                "सेवा उपलब्ध नहीं है",
                "कोई विकल्प उपलब्ध नहीं है",
                "प्रोफ़ाइल की उपलब्धता जाँचें और प्रतीक्षा अवधि के बाद फिर कोशिश करें।"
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
        "सटीक निदान: विशिष्ट त्रुटि संदेश बताते हैं कि विफलता कोटा, प्रमाणीकरण या मॉडल के कारण हुई"
      ]
    },
    {
      "id": "env-config",
      "group": "system",
      "title": "पर्यावरण",
      "description": "प्रोजेक्ट के मूल में .env सेट करें और रहस्य सुरक्षित रखें।",
      "subsections": [
        {
          "title": ".env",
          "table": {
            "headers": [
              "चर",
              "उद्देश्य"
            ],
            "rows": [
              [
                "ROUTER_MASTER_KEY",
                "एन्क्रिप्शन कुंजी; बैकअप रखें"
              ],
              [
                "ADMIN_PASSWORD",
                "व्यवस्थापक पासवर्ड (कम से कम 12 अक्षर)"
              ],
              [
                "JWT_SECRET",
                "JWT रहस्य (कम से कम 32 अक्षर)"
              ],
              [
                "FINGERPRINT_SALT",
                "अद्वितीय फिंगरप्रिंट साल्ट (कम से कम 16 अक्षर)"
              ],
              [
                "DATABASE_URL",
                "डेटाबेस URL; सापेक्ष SQLite पथ प्रक्रिया की कार्य निर्देशिका पर निर्भर है"
              ],
              [
                "COOKIE_SECURE",
                "सुरक्षित कुकी; false केवल स्थानीय HTTP के लिए"
              ]
            ]
          }
        }
      ]
    },
    {
      "id": "extended-endpoints",
      "title": "विस्तारित एंडपॉइंट",
      "group": "system",
      "description": "इनफ़रेंस, उपयोग और प्रशासनिक निदान।",
      "subsections": [
        {
          "title": "इनफ़रेंस",
          "table": {
            "headers": [
              "एंडपॉइंट",
              "प्रमाणीकरण",
              "फ़ील्ड",
              "टिप्पणी"
            ],
            "rows": [
              [
                "POST /v1/embeddings",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "model, input, encoding_format=float, dimensions, user",
                "अमान्य इनपुट या असमर्थित मॉडल पर 400; वेक्टर लॉग नहीं होते।"
              ],
              [
                "POST /v1/messages/count_tokens",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "model, max_tokens, messages, system, tools",
                "प्रदाता को कॉल किए बिना अनुमानित input_tokens लौटाता है।"
              ],
              [
                "GET /v1/usage",
                "राउटर कुंजी आवश्यक",
                "start, end (ISO-8601)",
                "केवल इस कुंजी का कुल; समय क्षेत्र आवश्यक, अधिकतम 366 दिन।"
              ],
              [
                "POST /v1/responses",
                "राउटर कुंजी या व्यवस्थापक सत्र",
                "model, input, tools, store=false, stream",
                "स्थिति सहेजने वाले विकल्प अस्वीकार होते हैं; पूरा इनपुट फिर भेजें।"
              ],
              [
                "WebSocket /v1/responses",
                "Bearer राउटर कुंजी आवश्यक",
                "ResponsesRequest, response.cancel",
                "अमान्य कुंजी पर 4401 से कनेक्शन बंद; डिस्कनेक्ट पर जनरेशन दोबारा नहीं चलता।"
              ]
            ]
          }
        },
        {
          "title": "प्रशासनिक निदान",
          "table": {
            "headers": [
              "एंडपॉइंट",
              "उद्देश्य",
              "प्रभाव"
            ],
            "rows": [
              [
                "POST /api/admin/models/{model_id}/probe",
                "एक प्रोफ़ाइल की क्षमताएँ जाँचें",
                "प्रदाता का कोटा खर्च होता है; मॉडल की पहुँच नहीं बदलती"
              ],
              [
                "POST /api/admin/routes/preview",
                "उम्मीदवार और छोड़ने के कारण देखें",
                "केवल पढ़ने योग्य स्नैपशॉट; कोई कॉल या आरक्षण नहीं"
              ],
              [
                "GET /api/admin/logs/provider-health",
                "प्रदाता स्थिति और TTFT",
                "केवल सहेजे लॉग पढ़ता है"
              ],
              [
                "GET /api/admin/proxies/cooldowns",
                "प्रॉक्सी कूलडाउन",
                "केवल पढ़ने योग्य दृश्य"
              ]
            ]
          }
        },
        {
          "title": "रूटिंग",
          "bullets": [
            "प्रोफ़ाइल जाँच केवल INVALID हटाती है; दर सीमाएँ बनी रहती हैं।",
            "सक्रिय circuit breaker सीमाएँ रीस्टार्ट के बाद रहती हैं।",
            "Adaptive समान प्राथमिकता में सबसे कम व्यस्त प्रोफ़ाइल चुनता है।",
            "prompt_cache_key आधारित affinity उपलब्धता को नहीं बदलती।",
            "प्रवेश कतार वैकल्पिक है; MYAIROUTER_ADMISSION_QUEUE_SECONDS का डिफ़ॉल्ट 0 है।"
          ]
        }
      ]
    }
  ]
};
