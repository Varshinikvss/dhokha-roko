// Multilingual Signal Extractor + Sensitive Info Guard
// Strictly discards OTP, PIN, Aadhaar, bank & phone numbers immediately.
// Optional LLM hook is used ONLY for signal extraction and plain-language phrasing (never scoring).

import { t } from "./languages.js";

export function createEmptySignals() {
  return {
    claims_authority: null,
    asks_for_money: null,
    asks_for_otp_or_pin: null,
    asks_to_install_app: null,
    demands_secrecy: null,
    threatens_arrest: null,
    urgency: null,
    channel: "unknown",
    already_paid: null
  };
}

// Immediately detect and discard OTP, PIN, Aadhaar, card, bank account, or phone numbers
export function sanitizeSensitiveInput(rawText) {
  if (!rawText) return { cleanedText: "", detectedSensitive: false };

  let text = String(rawText);
  let detectedSensitive = false;

  const patterns = [
    // Explicit OTP / PIN / CVV / password followed by 4-8 digits
    /\b(otp|pin|mpin|upi\s*pin|cvv|passcode|password|ओटीपी|पिन|ओ\.?टी\.?पी\.?)\s*(?:is|hai|हैं|है|:|=|-)?\s*\d{3,8}\b/gi,
    // 4-6 digits followed by otp/pin
    /\b\d{4,6}\s*(?:is\s+my\s+|मेरा\s+)?(otp|pin|mpin|cvv|ओटीपी|पिन)\b/gi,
    // 12-digit Aadhaar (continuous or 4-4-4)
    /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
    // 16-digit card or 9-18 digit bank account
    /\b\d{9,18}\b/g,
    // 10-digit Indian phone numbers (with optional +91)
    /(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g
  ];

  for (const re of patterns) {
    if (re.test(text)) {
      detectedSensitive = true;
      text = text.replace(re, "[REDACTED]");
    }
  }

  // Standalone 4-digit or 6-digit number if user just entered a code alone (excluding common money words)
  if (/^\s*\d{4,6}\s*$/.test(text)) {
    detectedSensitive = true;
    text = "[REDACTED]";
  }

  return { cleanedText: text, detectedSensitive };
}

// Unicode-aware word edge. JS \b only understands ASCII letters, so it never matched
// Devanagari/Telugu/Tamil/etc. terms. These lookarounds work for every script.
const EDGE_L = "(?<![\\p{L}\\p{M}\\p{N}_])";
const EDGE_R = "(?![\\p{L}\\p{M}\\p{N}_])";
const edged = (alts) => new RegExp(EDGE_L + "(?:" + alts.join("|") + ")" + EDGE_R, "iu");

const SPLIT_WORDS = ["but", "and", "lekin", "पर", "और", "ஆனால்", "కానీ", "ಆದರೆ", "আর"];
const CLAUSE_SPLIT = new RegExp("[.,;!?।\\n]+|" + EDGE_L + "(?:" + SPLIT_WORDS.join("|") + ")" + EDGE_R, "iu");

const NEGATION = edged([
  "no", "not", "never", "didn['’]?t", "did\\s+not", "without", "nahi", "nahin", "mat", "nako",
  "नहीं", "नको", "नाही", "नही", "নয়", "না", "இல்லை", "లేదు", "ಕೇಳಲಿಲ್ಲ", "ಇಲ್ಲ", "નથી", "નહીં", "ਨਹੀਂ", "ഇല്ല", "ନାହିଁ"
]);

// Clause-level negation helper so phrases like "no OTP asked" -> false, not true
function matchWithNegation(text, positiveRegex) {
  const clauses = text.split(CLAUSE_SPLIT);
  let sawPositive = false;
  let sawNegated = false;

  for (const clause of clauses) {
    if (!clause || !clause.trim()) continue;
    if (positiveRegex.test(clause)) {
      if (NEGATION.test(clause)) sawNegated = true;
      else sawPositive = true;
    }
  }

  if (sawPositive) return true;
  if (sawNegated) return false;
  return null;
}

export function extractSignalsLocal(text) {
  const signals = createEmptySignals();
  if (!text || !text.trim()) return signals;

  const lower = text.toLowerCase();

  // Channel detection
  if (/(video\s*call|वीडियो\s*कॉल|వీడియో\s*కాల్|வீடியோ\s*கால்|व्हिडिओ\s*कॉल|whatsapp\s*video|skype)/i.test(lower)) {
    signals.channel = "video_call";
  } else if (/(upi|gpay|google\s*pay|phonepe|paytm|bhim|collect\s*request|यूपीआई|யுபிஐ|యూపీఐ)/i.test(lower)) {
    signals.channel = "upi_app";
  } else if (/(whatsapp|व्हाट्सएप|வாட்ஸ்அப்|వాట్సాప్)/i.test(lower)) {
    signals.channel = "whatsapp";
  } else if (/(sms|message|मैसेज|link|लिंक|मॅसेज|மெசேஜ்|మెసేజ్)/i.test(lower)) {
    signals.channel = "sms";
  } else if (/(call|phone|फोन|कॉल|फोने|போன்|ఫోన్|ಕರೆ|ફોન)/i.test(lower)) {
    signals.channel = "call";
  }

  // 1. claims_authority
  const authRegex = /(\b(?:police|cbi|ncb|customs|ed|rbi|court|judge|officer|inspector|cyber\s*crime|bank\s*(?:manager|staff|officer|se|from)|trai|income\s*tax|electricity|police\s*station)\b|पुलिस|सीबीआई|कस्टम्स|अधिकारी|बैंक\s*(?:से|अधिकारी)|पोलीस|पोलिस|कस्टम्स|போலீஸ்|వాలంటీర్|పోలీస్|ಪೊಲೀಸ್|ಬ್ಯಾಂಕ್\s*ಆಫೀಸರ್|ব্যাংক|পুলিশ|বিদ্যুৎ|મુંબઈ|કસ્ટમ્સ|बिजली\s*विभाग)/i;
  signals.claims_authority = matchWithNegation(text, authRegex);

  // 2. asks_for_money
  const moneyRegex = /(\b(?:money|rs|rupees|lakh|thousand|pay|send|transfer(?:red)?|fine|penalty|fees?|settlement|cash)\b|\bverify.*amount|₹|पैसे|रुपये|रुपए|भेजो|भेजने|देने|ट्रांसफर|पैसा|पाठवा|टंका|টাকা|পাঠান|பணம்|డబ్బు|రూపాయలు|ಹಣ|પૈસા|રૂપિયા|ਪੈਸੇ|\b(?:dabbulu|kaasu|paise|bhejo|bhejne)\b|(?<![\d,])(?:50,000|20,000|5,000|350)(?![\d,]))/i;
  const rawMoney = matchWithNegation(text, moneyRegex);
  if (/(cash\s*on\s*delivery|कैश\s*ऑन\s*डिलीवरी)/i.test(lower) && !/(otp|pin|app|arrest|urgent|advance)/i.test(lower)) {
    signals.asks_for_money = false;
  } else if (/(verify\s*by\s*calling|if\s*not\s*done\s*by\s*me|debited\s*at\s*local|અવાજ\s*ઓળખી\s*લીધો|સામેથી\s*ફોન)/i.test(lower) && !/(send|transfer|pay\s*now|भेजो|पाठवा)/i.test(lower)) {
    signals.asks_for_money = false;
  } else {
    signals.asks_for_money = rawMoney;
  }

  // 3. asks_for_otp_or_pin
  const otpRegex = /(\b(?:otp|pin|mpin|upi\s*pin|cvv|passcode|password|verification\s*code|accept\s*request|enter\s*pin|approve\s*request)\b|ओटीपी|पिन|ओ\.टी\.पी|ওটিপি|পিন|ఓటీపీ|పిన్|ஒடிபி|பின்|ಒಟಿಪಿ|ಪಿನ್|ઓટીપી)/i;
  signals.asks_for_otp_or_pin = matchWithNegation(text, otpRegex);

  // 4. asks_to_install_app
  const appRegex = /(\b(?:anydesk|teamviewer|quicksupport|rustdesk|apk|install\s*(?:an\s*)?app|download\s*(?:an\s*)?app|screen\s*share)\b|ऐप\s*(?:डाउनलोड|इंस्टॉल)|अ‍ॅप|app\s*install|ऐप\s*डालने)/i;
  signals.asks_to_install_app = matchWithNegation(text, appRegex);

  // 5. demands_secrecy
  const secrecyRegex = /(don['’]?t\s*tell|do\s*not\s*tell|tell\s*no\s*one|nobody|secret|keep\s*quiet|stay\s*on\s*(?:video\s*)?call|leave\s*the\s*call|किसी\s*को\s*(?:मत|न)\s*बता|चुप\s*रह|कोणालाही\s*सांगू\s*नका|வீடியோ\s*கால்|ఎవరికీ\s*చెప్పకండి|কেউ\s*জানলে)/i;
  signals.demands_secrecy = matchWithNegation(text, secrecyRegex);

  // 6. threatens_arrest
  const arrestRegex = /(\b(?:arrest(?:ed)?|warrant|jail|fir|drugs|illegal|money\s*laundering|case\s*filed|digital\s*arrest)\b|\bparcel\b[^.,;।]{0,40}\b(?:drugs|illegal|seized|customs)\b|अरेस्ट|गिरफ्तार|वारंट|जेल|ड्रग्स|बेकायदेशीर|पार्सल\s*में\s*ड्रग्स|अटक|மிரட்டினார்கள்|அரெஸ்ட்|అరెస్ట్|ಜೈಲು|গ্রেপ্তার)/i;
  signals.threatens_arrest = matchWithNegation(text, arrestRegex);

  // 7. urgency
  const urgencyRegex = /(\b(?:urgent|immediately|right\s*now|within\s*\d+\s*(?:hours?|min(?:ute)?s?)|block(?:ed)?|suspend(?:ed)?|freeze|frozen|cut\s*off|disconnect(?:ed)?|aaj\s*band|abhi|turant)\b|तुरंत|अभी|आज\s*बंद|तात्काळ|ताबडतोब|আজ\s*রাত|এখনই|কেটে\s*দেওয়া|உடனே|వెంటనే|இப்போது|ಈಗಲೇ|જલ્દી|ઉતાવળ)/i;
  signals.urgency = matchWithNegation(text, urgencyRegex);

  // 8. already_paid
  const paidRegex = /(i\s*(?:already\s*)?(?:paid|sent|transferred)|already\s*sent|money\s*deducted\s*by\s*scam|भेज\s*दिए|दे\s*दिए|पैसे\s*चले\s*गए|அனுப்பி\s*விட்டேன்|పంపించేశాను|পাঠিয়ে\s*দিয়েছি|मोकेले|पाठवले)/i;
  signals.already_paid = matchWithNegation(text, paidRegex);

  return signals;
}

// Optional LLM-assisted signal extraction & plain explanation (never scores risk!)
export async function extractSignalsWithOptionalLLM(text, langName, llmConfig) {
  const localSignals = extractSignalsLocal(text);

  if (!llmConfig || !llmConfig.apiKey || !llmConfig.endpoint) {
    return { signals: localSignals, llmReason: null, usedLlm: false };
  }

  try {
    const prompt = [
      "Extract scam signals from the user's description into strict JSON only.",
      "NEVER include any OTP, PIN, Aadhaar, bank, or phone numbers.",
      "Schema: {\"claims_authority\":bool|null,\"asks_for_money\":bool|null,\"asks_for_otp_or_pin\":bool|null,\"asks_to_install_app\":bool|null,\"demands_secrecy\":bool|null,\"threatens_arrest\":bool|null,\"urgency\":bool|null,\"channel\":\"call\"|\"video_call\"|\"sms\"|\"whatsapp\"|\"upi_app\"|\"unknown\",\"already_paid\":bool|null,\"plain_reason\":string}",
      `Write plain_reason as one calm, short sentence in ${langName} without ever saying '100% scam' (say 'very likely' if risky).`,
      `User text: ${text}`
    ].join("\n");

    const isGemini = llmConfig.provider === "gemini";
    let parsed = null;

    if (isGemini) {
      const url = `${llmConfig.endpoint}?key=${encodeURIComponent(llmConfig.apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) parsed = JSON.parse(raw);
      }
    } else {
      const res = await fetch(llmConfig.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${llmConfig.apiKey}`
        },
        body: JSON.stringify({
          model: llmConfig.model || "gpt-4o-mini",
          temperature: 0.1,
          messages: [{ role: "user", content: prompt }]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const raw = data?.choices?.[0]?.message?.content;
        const jsonMatch = raw && raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) parsed = JSON.parse(jsonMatch[0]);
      }
    }

    if (parsed && typeof parsed === "object") {
      const merged = { ...localSignals };
      for (const k of Object.keys(createEmptySignals())) {
        if (k === "channel") {
          if (["call", "video_call", "sms", "whatsapp", "upi_app", "unknown"].includes(parsed.channel)) {
            merged.channel = parsed.channel;
          }
        } else if (typeof parsed[k] === "boolean") {
          merged[k] = parsed[k];
        }
      }
      const safeReason = parsed.plain_reason
        ? sanitizeSensitiveInput(String(parsed.plain_reason)).cleanedText.replace(/100%\s*scam/gi, "very likely a scam")
        : null;
      return { signals: merged, llmReason: safeReason, usedLlm: true };
    }
  } catch {
    // Graceful silent fallback to local extractor
  }

  return { signals: localSignals, llmReason: null, usedLlm: false };
}

// Build 2-fact confirmation message for accent/misheard verification
export function buildFactConfirmation(signals, langCode) {
  const facts = [];
  if (signals.threatens_arrest === true) facts.push(t(langCode, "fact_arrest"));
  if (signals.claims_authority === true) facts.push(t(langCode, "fact_authority"));
  if (signals.asks_for_money === true) facts.push(t(langCode, "fact_money"));
  if (signals.asks_for_otp_or_pin === true) facts.push(t(langCode, "fact_otp"));
  if (signals.asks_to_install_app === true) facts.push(t(langCode, "fact_app"));
  if (signals.demands_secrecy === true) facts.push(t(langCode, "fact_secrecy"));

  if (facts.length === 0) return null;
  const picked = facts.slice(0, 2);
  const joined = picked.join(" • ");
  return `${t(langCode, "confirmFactPrefix")} ${joined}. ${t(langCode, "confirmFactSuffix")}`;
}

// Select next missing key signal for up to 3 short follow-up questions
export function getNextFollowupQuestion(signals, askedKeys, maxQuestions = 3) {
  if (askedKeys.length >= maxQuestions) return null;

  const queue = [
    { key: "asks_for_otp_or_pin", promptKey: "q_otp" },
    { key: "asks_for_money", promptKey: "q_money" },
    { key: "claims_authority", promptKey: "q_authority" },
    { key: "threatens_arrest", promptKey: "q_secrecy_arrest" },
    { key: "asks_to_install_app", promptKey: "q_install_app" }
  ];

  // If they already said money was asked, check if they already paid
  if (signals.asks_for_money === true && signals.already_paid === null && !askedKeys.includes("already_paid")) {
    return { key: "already_paid", promptKey: "q_already_paid" };
  }

  for (const item of queue) {
    if (signals[item.key] === null && !askedKeys.includes(item.key)) {
      return item;
    }
  }

  return null;
}

// Interpret spoken Yes / No / Already Paid responses in any script
export function parseYesNoVoice(text) {
  if (!text) return null;
  const clean = text.trim().toLowerCase();
  if (/^(yes|yeah|yep|correct|right|haan|han|ha|ji|bilkul|avunu|aama|houdu|athe|ho|hoy|सही|हाँ|हां|जी|हो|हय|हँ|आं|आम्|হ্যাঁ|হয়|হোয়|ஆம்|అవును|ಹೌದು|അതെ|ਹਾਂ|ہاں|હા|ହଁ|औ|ᱦᱚᱭ|ها)/i.test(clean)) {
    return true;
  }
  if (/^(no|nope|nah|wrong|nahi|nahin|na|mat|kaadu|kadu|illai|illa|alla|nako|नहीं|नही|नहि|नेईं|ना|नाही|न|না|নহয়|নত্তে|இல்லை|కాదు|ಇಲ್ಲ|അല്ല|ਨਹੀਂ|نہیں|ના|ନା|नङा|ᱵᱟᱝ|نه)/i.test(clean)) {
    return false;
  }
  return null;
}
