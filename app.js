import {
  LANGUAGES,
  getLang,
  t,
  detectLanguageFromText
} from "./languages.js";
import {
  createEmptySignals,
  sanitizeSensitiveInput,
  extractSignalsWithOptionalLLM,
  buildFactConfirmation,
  getNextFollowupQuestion,
  parseYesNoVoice
} from "./extractor.js";
import { scoreSignals } from "./rulesEngine.js";
import { VoiceController, isSpeechRecognitionSupported } from "./speech.js";
import { DEMO_SCENARIOS } from "./demos.js";

// Strictly in-memory session state (NO localStorage, sessionStorage, or cookies)
const state = {
  config: null,
  rules: null,
  langCode: "hi", // Hindi default
  screen: "home", // home | listening | answer
  transcript: "",
  signals: createEmptySignals(),
  askedFollowups: [],
  activeFollowup: null,
  awaitingFactConfirm: false,
  speechFailureCount: 0,
  lastConfidence: 1,
  result: null,
  llmReason: null,
  detectedOtherLang: null,
  llmConfig: {
    provider: "gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
    apiKey: ""
  }
};

let voice = null;

const $ = (id) => document.getElementById(id);

async function init() {
  const [configRes, rulesRes] = await Promise.all([
    fetch("./config.json"),
    fetch("./rules.json")
  ]);
  state.config = await configRes.json();
  state.rules = await rulesRes.json();
  state.langCode = state.config.default_language || "hi";

  voice = new VoiceController(state.config);

  registerServiceWorker();
  renderLanguageGrid();
  renderDemoList();
  bindEvents();
  applyLanguageUI();
  showScreen("home");

  // Attempt short greeting aloud if browser permits; also playable via button/first tap
  setTimeout(() => {
    voice.speak(t(state.langCode, "greeting"), state.langCode);
  }, 350);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function showScreen(name) {
  state.screen = name;
  $("screen-home").hidden = name !== "home";
  $("screen-listening").hidden = name !== "listening";
  $("screen-answer").hidden = name !== "answer";
}

function applyLanguageUI() {
  const lang = getLang(state.langCode);
  document.documentElement.lang = state.langCode;
  document.documentElement.dir = lang.dir || "ltr";

  $("current-lang-label").textContent = lang.nativeName;
  $("home-tagline-sub").textContent = t(state.langCode, "taglineSub");
  $("home-mic-label").textContent = t(state.langCode, "tapAndSpeak");
  $("home-hint-example").textContent = t(state.langCode, "hintExample");
  $("btn-toggle-type").textContent = t(state.langCode, "typeInstead");
  $("home-type-input").placeholder = t(state.langCode, "typePlaceholder");
  $("btn-submit-text").textContent = t(state.langCode, "submitText");
  $("home-nothing-saved").textContent = t(state.langCode, "nothingSaved");

  $("listen-mic-label").textContent = t(state.langCode, "tapWhenDone");
  $("btn-listen-back").textContent = t(state.langCode, "backHome");
  $("transcript-caption").textContent = t(state.langCode, "liveTranscriptLabel");
  $("answer-mic-caption").textContent = t(state.langCode, "answerMicCaption");
  $("btn-ans-yes").textContent = state.awaitingFactConfirm ? t(state.langCode, "correctBtn") : t(state.langCode, "yes");
  $("btn-ans-no").textContent = state.awaitingFactConfirm ? t(state.langCode, "wrongBtn") : t(state.langCode, "no");
  $("btn-ans-skip").textContent = t(state.langCode, "notSureBtn");
  $("btn-try-again").textContent = t(state.langCode, "tryAgain");
  $("listen-type-input").placeholder = t(state.langCode, "typePlaceholder");
  $("btn-listen-submit-text").textContent = t(state.langCode, "submitText");

  $("do-this-now-title").textContent = t(state.langCode, "doThisNow");
  $("step-hang-up").textContent = t(state.langCode, "stepHangUp");
  $("step-no-docs").textContent = t(state.langCode, "stepNoDocs");
  $("step-no-money").textContent = t(state.langCode, "stepNoMoney");

  $("emergency-title").textContent = t(state.langCode, "emergencyTitle");
  $("emergency-step-1").textContent = t(state.langCode, "emergencyStep1");
  $("emergency-step-2").textContent = t(state.langCode, "emergencyStep2");
  $("emergency-step-3").textContent = t(state.langCode, "emergencyStep3");

  const helplineNum = state.config?.helplines?.national_cyber_helpline || "1930";
  const helplineTel = state.config?.helplines?.national_cyber_tel || `tel:${helplineNum}`;
  $("btn-call-1930").href = helplineTel;
  $("label-call-1930").textContent = t(state.langCode, "call1930");
  $("label-tell-family").textContent = t(state.langCode, "tellFamily");
  $("label-say-again").textContent = t(state.langCode, "sayItAgain");
  $("label-already-paid").textContent = t(state.langCode, "alreadyPaidBtn");
  $("btn-answer-restart").textContent = t(state.langCode, "checkAnother");

  $("family-msg-text").value = buildFamilyMessage();
  $("modal-family-title").textContent = t(state.langCode, "familyTitle");
  $("btn-copy-family").textContent = t(state.langCode, "copyMsg");
  $("btn-share-family").textContent = t(state.langCode, "shareMsg");

  // Always show required footer (and localized version if non-English)
  const localFooter = t(state.langCode, "footer");
  $("footer-text").textContent =
    state.langCode === "en"
      ? localFooter
      : `${localFooter} • Guidance only. In an emergency, call ${helplineNum}.`;

  // Weak speech recognition guidance
  if (lang.speechSupport === "weak" || !isSpeechRecognitionSupported()) {
    $("weak-lang-card").hidden = false;
    $("weak-lang-text").textContent = t(state.langCode, "weakSpeechNotice");
  } else {
    $("weak-lang-card").hidden = true;
  }

  // Update active state in language picker
  document.querySelectorAll(".lang-option").forEach((el) => {
    el.classList.toggle("active", el.dataset.code === state.langCode);
  });
}

function setQuestionPrompt(localText, englishText) {
  $("listening-prompt-text").textContent = localText;
  if (state.langCode !== "en" && englishText && englishText !== localText) {
    $("listening-prompt-en").textContent = englishText;
    $("listening-prompt-en").hidden = false;
  } else {
    $("listening-prompt-en").textContent = "";
    $("listening-prompt-en").hidden = true;
  }
}

function showBanner(text, yesLabel, onYes, noLabel, onNo) {
  $("banner-slot").hidden = false;
  $("notice-text").textContent = text;
  const actions = $("notice-actions");
  if (yesLabel && onYes) {
    actions.hidden = false;
    $("btn-notice-yes").textContent = yesLabel;
    $("btn-notice-yes").onclick = () => {
      hideBanner();
      onYes();
    };
    $("btn-notice-no").textContent = noLabel || "No";
    $("btn-notice-no").onclick = () => {
      hideBanner();
      onNo?.();
    };
  } else {
    actions.hidden = true;
  }
}

function hideBanner() {
  $("banner-slot").hidden = true;
  $("notice-actions").hidden = true;
}

function resetSessionData() {
  voice.stopListening();
  voice.stopSpeaking();
  state.transcript = "";
  state.signals = createEmptySignals();
  state.askedFollowups = [];
  state.activeFollowup = null;
  state.awaitingFactConfirm = false;
  state.speechFailureCount = 0;
  state.lastConfidence = 1;
  state.result = null;
  state.llmReason = null;
  state.detectedOtherLang = null;
  $("home-type-input").value = "";
  $("listen-type-input").value = "";
  $("live-transcript").textContent = "...";
  $("retry-card").hidden = true;
  $("yesno-row").hidden = true;
  $("listen-type-form").hidden = true;
  hideBanner();
}

function renderLanguageGrid() {
  const grid = $("lang-grid");
  grid.innerHTML = "";
  for (const lang of LANGUAGES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lang-option";
    btn.dataset.code = lang.code;
    btn.innerHTML = `<span class="lang-native">${lang.nativeName}</span><span class="lang-eng">${lang.englishName}</span>`;
    btn.addEventListener("click", () => {
      state.langCode = lang.code;
      applyLanguageUI();
      closeModal("modal-lang");
      if (state.screen === "answer" && state.result) {
        state.result = scoreSignals(state.signals, state.rules, state.langCode);
        renderAnswerScreen();
        speakAnswerAloud();
      } else if (state.screen === "listening" && state.activeFollowup) {
        const qText = t(state.langCode, state.activeFollowup.promptKey);
        setQuestionPrompt(qText, t("en", state.activeFollowup.promptKey));
        voice.speak(qText, state.langCode);
      } else if (state.screen === "listening" && state.awaitingFactConfirm) {
        const confirmText = buildFactConfirmation(state.signals, state.langCode);
        if (confirmText) {
          setQuestionPrompt(confirmText, buildFactConfirmation(state.signals, "en"));
          voice.speak(confirmText, state.langCode);
        }
      } else if (state.screen === "listening") {
        setQuestionPrompt(t(state.langCode, "listenHint"), t("en", "listenHint"));
        voice.speak(t(state.langCode, "listenHint"), state.langCode);
      } else {
        voice.speak(t(state.langCode, "greeting"), state.langCode);
      }
    });
    grid.appendChild(btn);
  }
}

function renderDemoList() {
  const list = $("demo-list");
  list.innerHTML = "";
  for (const demo of DEMO_SCENARIOS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "demo-item";
    btn.innerHTML = `
      <span class="demo-tag">${demo.badgeLabel}</span>
      <span class="demo-title">${demo.title}</span>
      <span class="demo-preview">${demo.transcript}</span>
    `;
    btn.addEventListener("click", () => {
      closeModal("modal-demo");
      runDemoScenario(demo);
    });
    list.appendChild(btn);
  }
}

async function runDemoScenario(demo) {
  resetSessionData();
  state.langCode = demo.langCode;
  applyLanguageUI();
  await handleUserInput(demo.transcript, 0.95, true);
}

function startMainVoiceFlow() {
  resetSessionData();
  showScreen("listening");
  setQuestionPrompt(t(state.langCode, "listenHint"), t("en", "listenHint"));
  $("live-transcript").textContent = "...";
  startVoiceCapture();
}

function startVoiceCapture() {
  const lang = getLang(state.langCode);
  if (!isSpeechRecognitionSupported() || state.speechFailureCount >= (state.config?.speech?.max_speech_failures ?? 2)) {
    activateButtonsAndTypingFallback();
    return;
  }

  $("retry-card").hidden = true;
  $("listen-mic-ring").classList.add("pulsing");
  $("sound-bars").classList.add("active");
  $("listen-mic-label").textContent = t(state.langCode, "tapWhenDone");

  voice.startListening({
    langCode: state.langCode,
    onInterim: (finalPart, interimPart) => {
      const combined = [finalPart, interimPart].filter(Boolean).join(" ");
      const { cleanedText, detectedSensitive } = sanitizeSensitiveInput(combined);
      if (detectedSensitive) {
        triggerSensitiveGuard();
      }
      $("live-transcript").textContent = cleanedText || "...";
    },
    onSilence: () => {
      const msg = t(state.langCode, "silencePrompt");
      showBanner(msg);
      voice.speak(msg, state.langCode);
    },
    onLowConfidence: (partialText) => {
      stopVisualListening();
      handleSpeechFailure(partialText);
    },
    onError: (err) => {
      stopVisualListening();
      if (err === "unsupported" || err === "permission_denied") {
        activateButtonsAndTypingFallback();
      } else {
        handleSpeechFailure("");
      }
    },
    onFinal: async (finalText, confidence) => {
      stopVisualListening();
      await processSpokenResult(finalText, confidence);
    },
    onBarLevels: (bars) => {
      const barEls = $("sound-bars").querySelectorAll(".bar");
      bars.forEach((lvl, idx) => {
        if (barEls[idx]) {
          barEls[idx].style.height = `${Math.max(8, Math.round(8 + lvl * 22))}px`;
        }
      });
    }
  });

  if (lang.speechSupport === "weak") {
    $("listen-type-form").hidden = false;
  }
}

function stopVisualListening() {
  $("listen-mic-ring").classList.remove("pulsing");
  $("sound-bars").classList.remove("active");
}

function handleSpeechFailure(partialText) {
  state.speechFailureCount += 1;
  if (partialText) {
    const { cleanedText, detectedSensitive } = sanitizeSensitiveInput(partialText);
    if (detectedSensitive) triggerSensitiveGuard();
    $("live-transcript").textContent = cleanedText;
  }

  const maxFail = state.config?.speech?.max_speech_failures ?? 2;
  if (state.speechFailureCount >= maxFail) {
    activateButtonsAndTypingFallback();
    return;
  }

  const msg = t(state.langCode, "lowConfidence");
  $("retry-card").hidden = false;
  $("retry-message").textContent = msg;
  $("listen-mic-label").textContent = t(state.langCode, "tapAndSpeak");
  voice.speak(msg, state.langCode);
}

function activateButtonsAndTypingFallback() {
  stopVisualListening();
  $("retry-card").hidden = true;
  $("listen-type-form").hidden = false;
  showBanner(t(state.langCode, "fallbackModeNote"));

  // Immediately present Yes/No follow-up question if signals aren't evaluated yet
  if (!state.activeFollowup) {
    const nextQ = getNextFollowupQuestion(
      state.signals,
      state.askedFollowups,
      state.config?.flow?.max_followup_questions ?? 3
    );
    if (nextQ) {
      askFollowupQuestion(nextQ);
    }
  }
}

function triggerSensitiveGuard() {
  const warn = t(state.langCode, "dontTellOtp");
  showBanner(warn);
  voice.speak(warn, state.langCode);
}

async function processSpokenResult(rawText, confidence) {
  const { cleanedText, detectedSensitive } = sanitizeSensitiveInput(rawText);
  if (detectedSensitive) {
    triggerSensitiveGuard();
  }

  if (state.awaitingFactConfirm) {
    const yn = parseYesNoVoice(cleanedText);
    if (yn === true) {
      await handleFactConfirmAnswer(true);
      return;
    } else if (yn === false) {
      await handleFactConfirmAnswer(false);
      return;
    }
  }

  if (state.activeFollowup) {
    const yn = parseYesNoVoice(cleanedText);
    if (yn !== null) {
      await handleFollowupAnswer(yn);
      return;
    }
  }

  await handleUserInput(cleanedText, confidence, false);
}

async function handleUserInput(rawText, confidence = 0.9, isDemo = false) {
  const { cleanedText, detectedSensitive } = sanitizeSensitiveInput(rawText);
  if (detectedSensitive) {
    triggerSensitiveGuard();
  }

  if (!cleanedText.trim()) {
    handleSpeechFailure("");
    return;
  }

  state.transcript = state.transcript
    ? `${state.transcript} ${cleanedText}`.trim()
    : cleanedText.trim();
  state.lastConfidence = confidence;

  showScreen("listening");
  $("live-transcript").textContent = state.transcript;
  $("retry-card").hidden = true;

  // Check for language switch ("Continue in Telugu?")
  const detectedLang = detectLanguageFromText(cleanedText, state.langCode);
  if (detectedLang && !isDemo) {
    const targetLang = getLang(detectedLang);
    const currentLang = getLang(state.langCode);
    showBanner(
      t(state.langCode, "continueInLang", { lang: targetLang.nativeName }),
      targetLang.nativeName,
      () => {
        state.langCode = detectedLang;
        applyLanguageUI();
      },
      t(state.langCode, "keepCurrentLang", { lang: currentLang.nativeName }),
      () => {}
    );
  }

  const lang = getLang(state.langCode);
  const { signals, llmReason } = await extractSignalsWithOptionalLLM(
    state.transcript,
    lang.englishName,
    state.llmConfig.apiKey ? state.llmConfig : null
  );
  state.signals = mergeSignals(state.signals, signals);
  if (llmReason) state.llmReason = llmReason;

  // If accent / moderate confidence (<0.72) and not demo, confirm 2 key facts via voice + Yes/No
  if (!isDemo && confidence < 0.72) {
    const confirmText = buildFactConfirmation(state.signals, state.langCode);
    if (confirmText) {
      state.awaitingFactConfirm = true;
      setQuestionPrompt(confirmText, buildFactConfirmation(state.signals, "en"));
      $("yesno-row").hidden = false;
      $("btn-ans-yes").textContent = t(state.langCode, "correctBtn");
      $("btn-ans-no").textContent = t(state.langCode, "wrongBtn");
      $("btn-ans-skip").textContent = t(state.langCode, "notSureBtn");
      voice.speak(confirmText, state.langCode);
      return;
    }
  }

  await continueFlowOrScore();
}

function mergeSignals(base, incoming) {
  const out = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    if (k === "channel") {
      if (v && v !== "unknown") out.channel = v;
    } else if (v !== null && v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

async function handleFactConfirmAnswer(isCorrect) {
  state.awaitingFactConfirm = false;
  $("yesno-row").hidden = true;
  $("btn-ans-yes").textContent = t(state.langCode, "yes");
  $("btn-ans-no").textContent = t(state.langCode, "no");

  if (!isCorrect) {
    // Reset uncertain inferred signals and move straight to crisp Yes/No follow-up questions
    state.signals = createEmptySignals();
    state.askedFollowups = [];
  }
  await continueFlowOrScore();
}

async function continueFlowOrScore() {
  const prelim = scoreSignals(state.signals, state.rules, state.langCode);
  const maxQ = state.config?.flow?.max_followup_questions ?? 3;

  // If risk is already clearly High or Low (explicit safe negations), go straight to Answer
  // Otherwise ask up to 3 short follow-up questions if key signals are missing
  const shouldAskMore =
    prelim.risk === "Not sure" ||
    (prelim.risk === "Medium" && state.askedFollowups.length < maxQ) ||
    (state.signals.asks_for_money === true && state.signals.already_paid === null && state.askedFollowups.length < maxQ);

  if (shouldAskMore) {
    const nextQ = getNextFollowupQuestion(state.signals, state.askedFollowups, maxQ);
    if (nextQ) {
      askFollowupQuestion(nextQ);
      return;
    }
  }

  finalizeAndShowAnswer();
}

function askFollowupQuestion(qItem) {
  state.activeFollowup = qItem;
  state.askedFollowups.push(qItem.key);
  const qText = t(state.langCode, qItem.promptKey);
  const qEnglish = t("en", qItem.promptKey);
  setQuestionPrompt(qText, qEnglish);
  $("yesno-row").hidden = false;
  $("btn-ans-yes").textContent = t(state.langCode, "yes");
  $("btn-ans-no").textContent = t(state.langCode, "no");
  $("btn-ans-skip").textContent = t(state.langCode, "notSureBtn");
  $("listen-mic-label").textContent = t(state.langCode, "tapAndSpeak");
  voice.speak(qText, state.langCode);
}

async function handleFollowupAnswer(answerBoolOrNull) {
  const currentQ = state.activeFollowup;
  state.activeFollowup = null;
  $("yesno-row").hidden = true;

  if (currentQ && answerBoolOrNull !== null) {
    state.signals[currentQ.key] = answerBoolOrNull;
  }

  await continueFlowOrScore();
}

function finalizeAndShowAnswer() {
  voice.stopListening();
  state.result = scoreSignals(state.signals, state.rules, state.langCode);
  renderAnswerScreen();
  showScreen("answer");
  speakAnswerAloud();
}

function renderAnswerScreen() {
  const res = state.result;
  if (!res) return;

  const badge = $("answer-risk-badge");
  badge.className = "risk-badge";

  if (res.risk === "High") {
    badge.classList.add("badge-high");
    badge.textContent = t(state.langCode, "riskHigh");
  } else if (res.risk === "Medium") {
    badge.classList.add("badge-medium");
    badge.textContent = t(state.langCode, "riskMedium");
  } else if (res.risk === "Low") {
    badge.classList.add("badge-low");
    badge.textContent = t(state.langCode, "riskLow");
  } else {
    badge.classList.add("badge-notsure");
    badge.textContent = t(state.langCode, "riskNotSure");
  }

  const verdict = state.llmReason || res.verdictText;
  $("answer-verdict-text").textContent = verdict;

  const paid = state.signals.already_paid === true || res.alreadyPaid;
  $("emergency-steps-card").hidden = !paid;
  $("standard-steps-card").hidden = paid;
  $("btn-already-paid").hidden = paid;
}

function speakAnswerAloud() {
  if (!state.result) return;
  const verdict = state.llmReason || state.result.verdictText;
  const paid = state.signals.already_paid === true || state.result.alreadyPaid;

  const spokenSteps = paid
    ? [
        t(state.langCode, "emergencyTitle"),
        t(state.langCode, "emergencyStep1"),
        t(state.langCode, "emergencyStep2"),
        t(state.langCode, "emergencyStep3")
      ]
    : [
        t(state.langCode, "doThisNow"),
        t(state.langCode, "stepHangUp"),
        t(state.langCode, "stepNoDocs"),
        t(state.langCode, "stepNoMoney")
      ];

  voice.speak(`${verdict}. ${spokenSteps.join(". ")}`, state.langCode);
}

function buildFamilyMessage() {
  const channelKey = `channel_${state.signals.channel || "unknown"}`;
  const channelLabel = t(state.langCode, channelKey);
  const paid = state.signals.already_paid === true || state.result?.alreadyPaid;

  if (paid) {
    return t(state.langCode, "familyTemplatePaid", { channel: channelLabel });
  }

  if (state.result?.risk === "High" || state.result?.risk === "Medium") {
    const reasons = [];
    if (state.signals.threatens_arrest) reasons.push(t(state.langCode, "fact_arrest"));
    if (state.signals.asks_for_otp_or_pin) reasons.push(t(state.langCode, "fact_otp"));
    if (state.signals.asks_for_money) reasons.push(t(state.langCode, "fact_money"));
    if (reasons.length === 0) reasons.push(t(state.langCode, "fact_authority"));
    return t(state.langCode, "familyTemplateHigh", {
      channel: channelLabel,
      reason: reasons[0]
    });
  }

  return t(state.langCode, "familyTemplateDefault", { channel: channelLabel });
}

function openModal(id) {
  $(id).hidden = false;
}

function closeModal(id) {
  $(id).hidden = true;
}

function bindEvents() {
  // Home Mic (104px)
  $("mic-home").addEventListener("click", () => {
    startMainVoiceFlow();
  });

  $("btn-play-greeting").addEventListener("click", () => {
    voice.speak(t(state.langCode, "greeting"), state.langCode);
  });

  // Type Instead on Home
  $("btn-toggle-type").addEventListener("click", () => {
    const form = $("home-type-form");
    form.hidden = !form.hidden;
    if (!form.hidden) $("home-type-input").focus();
  });

  $("home-type-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = $("home-type-input").value.trim();
    if (!val) return;
    resetSessionData();
    await handleUserInput(val, 0.95, false);
  });

  // Listening Mic (104px) — toggles finish or starts listening again
  $("mic-listening").addEventListener("click", async () => {
    if (voice.isListening) {
      const done = voice.finishListening();
      stopVisualListening();
      const liveText = $("live-transcript").textContent.trim();
      const fallbackText = liveText && liveText !== "..." ? liveText : "";
      const spokenText = (done && done.text) ? done.text : fallbackText;
      if (spokenText) {
        await processSpokenResult(spokenText, done?.confidence ?? 0.78);
      } else {
        handleSpeechFailure("");
      }
    } else {
      startVoiceCapture();
    }
  });

  $("btn-try-again").addEventListener("click", () => {
    startVoiceCapture();
  });

  $("listen-type-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = $("listen-type-input").value.trim();
    if (!val) return;
    $("listen-type-input").value = "";
    await processSpokenResult(val, 0.95);
  });

  $("btn-ans-yes").addEventListener("click", async () => {
    if (state.awaitingFactConfirm) {
      await handleFactConfirmAnswer(true);
    } else if (state.activeFollowup) {
      await handleFollowupAnswer(true);
    }
  });

  $("btn-ans-no").addEventListener("click", async () => {
    if (state.awaitingFactConfirm) {
      await handleFactConfirmAnswer(false);
    } else if (state.activeFollowup) {
      await handleFollowupAnswer(false);
    }
  });

  $("btn-ans-skip").addEventListener("click", async () => {
    if (state.awaitingFactConfirm) {
      await handleFactConfirmAnswer(false);
    } else if (state.activeFollowup) {
      await handleFollowupAnswer(null);
    }
  });

  $("btn-listen-back").addEventListener("click", () => {
    resetSessionData();
    showScreen("home");
  });

  // Answer Screen Actions
  $("btn-say-again").addEventListener("click", speakAnswerAloud);

  $("btn-already-paid").addEventListener("click", () => {
    state.signals.already_paid = true;
    state.result = scoreSignals(state.signals, state.rules, state.langCode);
    renderAnswerScreen();
    speakAnswerAloud();
  });

  $("btn-tell-family").addEventListener("click", () => {
    $("family-msg-text").value = buildFamilyMessage();
    $("family-copied-toast").hidden = true;
    openModal("modal-family");
  });

  $("btn-copy-family").addEventListener("click", async () => {
    const msg = $("family-msg-text").value;
    try {
      await navigator.clipboard.writeText(msg);
      $("family-copied-toast").textContent = t(state.langCode, "copiedToast");
      $("family-copied-toast").hidden = false;
    } catch {
      $("family-msg-text").select();
    }
  });

  $("btn-share-family").addEventListener("click", async () => {
    const msg = $("family-msg-text").value;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Dhokha Roko", text: msg });
        return;
      } catch {
        // fallback to WhatsApp URL
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  });

  $("btn-answer-restart").addEventListener("click", () => {
    resetSessionData();
    showScreen("home");
  });

  // Small 58px Mic on Answer screen starts a fresh voice check
  $("mic-answer").addEventListener("click", () => {
    startMainVoiceFlow();
  });

  // Modals
  $("btn-open-lang").addEventListener("click", () => openModal("modal-lang"));
  $("btn-open-demo").addEventListener("click", () => openModal("modal-demo"));
  $("btn-open-ai-settings").addEventListener("click", () => openModal("modal-ai"));

  $("btn-save-ai").addEventListener("click", () => {
    state.llmConfig.provider = $("ai-provider").value;
    state.llmConfig.endpoint = $("ai-endpoint").value.trim();
    state.llmConfig.apiKey = $("ai-key").value.trim();
    closeModal("modal-ai");
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
  });

  // Guarantee zero persistence on leave
  window.addEventListener("pagehide", resetSessionData);
}

init();
