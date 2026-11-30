// Web Speech API + Web Audio API sound bars + 6s silence timer + slow TTS
// Zero audio or transcripts are ever saved or uploaded.

import { getLang } from "./languages.js";

const SpeechRecognitionCtor =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function isSpeechRecognitionSupported() {
  return Boolean(SpeechRecognitionCtor);
}

export class VoiceController {
  constructor(config) {
    this.config = config;
    this.recognition = null;
    this.isListening = false;
    this.silenceTimer = null;
    this.audioCtx = null;
    this.analyser = null;
    this.mediaStream = null;
    this.rafId = null;
    this.lastSpeechAt = 0;
  }

  speak(text, langCode, onEnd) {
    if (!("speechSynthesis" in window) || !text) {
      if (onEnd) onEnd();
      return;
    }
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      const doSpeak = () => {
        const utter = new SpeechSynthesisUtterance(text);
        const lang = getLang(langCode);
        utter.lang = lang.ttsLocale || "hi-IN";
        utter.rate = this.config?.speech?.tts_rate ?? 0.85; // Read aloud slowly
        utter.pitch = this.config?.speech?.tts_pitch ?? 1.0;

        // Pick best matching voice if available on device
        const voices = window.speechSynthesis.getVoices();
        if (voices.length > 0) {
          const baseCode = utter.lang.split("-")[0];
          const match =
            voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ||
            voices.find((v) => v.lang.toLowerCase().startsWith(baseCode)) ||
            voices.find((v) => v.lang.toLowerCase().startsWith("hi")) ||
            voices[0];
          if (match) utter.voice = match;
        }

        if (onEnd) {
          utter.onend = onEnd;
          utter.onerror = onEnd;
        }
        window.speechSynthesis.speak(utter);
      };

      setTimeout(doSpeak, 50);
    } catch {
      if (onEnd) onEnd();
    }
  }

  stopSpeaking() {
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  async startListening({
    langCode,
    onInterim,
    onFinal,
    onSilence,
    onLowConfidence,
    onError,
    onBarLevels
  }) {
    this.stopListening();
    this.stopSpeaking();

    if (!SpeechRecognitionCtor) {
      onError?.("unsupported");
      return;
    }

    const lang = getLang(langCode);
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = lang.speechLocale || "hi-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    this.recognition = recognition;
    this.isListening = true;
    this.lastSpeechAt = Date.now();

    let finalTranscript = "";
    let latestInterim = "";
    let confidences = [];
    let gotAnyResult = false;
    let silencePrompted = false;
    let pauseSubmitTimer = null;

    const getCombinedTranscript = () =>
      [finalTranscript, latestInterim].filter(Boolean).join(" ").trim();

    const getAvgConf = () =>
      confidences.length > 0
        ? confidences.reduce((a, b) => a + b, 0) / confidences.length
        : 0.78;

    const finalizeNow = () => {
      if (!this.isListening) return;
      const text = getCombinedTranscript();
      const avgConf = getAvgConf();
      const threshold = this.config?.speech?.low_confidence_threshold ?? 0.48;
      this.stopListening();
      clearTimeout(pauseSubmitTimer);

      if (!text || avgConf < threshold) {
        onLowConfidence?.(text, "low_confidence");
      } else {
        onFinal?.(text, avgConf);
      }
    };

    const resetSilenceTimer = () => {
      clearTimeout(this.silenceTimer);
      const timeoutMs = this.config?.speech?.silence_timeout_ms ?? 6000;
      this.silenceTimer = setTimeout(() => {
        if (this.isListening && !silencePrompted && !gotAnyResult) {
          silencePrompted = true;
          onSilence?.();
        }
      }, timeoutMs);
    };

    const armPauseSubmitTimer = () => {
      clearTimeout(pauseSubmitTimer);
      pauseSubmitTimer = setTimeout(() => {
        if (this.isListening && getCombinedTranscript().length > 0) {
          finalizeNow();
        }
      }, 2200);
    };

    resetSilenceTimer();
    this._startAudioBars(onBarLevels);

    recognition.onresult = (event) => {
      gotAnyResult = true;
      this.lastSpeechAt = Date.now();
      clearTimeout(this.silenceTimer);

      let rebuiltFinal = "";
      let rebuiltInterim = "";
      const newConfs = [];

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const text = (res[0]?.transcript || "").trim();
        if (!text) continue;
        if (res.isFinal) {
          rebuiltFinal += (rebuiltFinal ? " " : "") + text;
          if (typeof res[0]?.confidence === "number" && res[0].confidence > 0) {
            newConfs.push(res[0].confidence);
          }
        } else {
          rebuiltInterim += (rebuiltInterim ? " " : "") + text;
        }
      }

      finalTranscript = rebuiltFinal;
      latestInterim = rebuiltInterim;
      if (newConfs.length > 0) confidences = newConfs;

      onInterim?.(finalTranscript, latestInterim);
      armPauseSubmitTimer();
    };

    recognition.onerror = (event) => {
      if (!this.isListening) return;
      clearTimeout(pauseSubmitTimer);
      const err = event.error || "unknown";
      const text = getCombinedTranscript();
      if (text && (err === "no-speech" || err === "aborted")) {
        finalizeNow();
        return;
      }
      if (err === "no-speech" || err === "audio-capture" || err === "network") {
        this.stopListening();
        onLowConfidence?.(text, err);
      } else if (err === "not-allowed" || err === "service-not-allowed") {
        this.stopListening();
        onError?.("permission_denied");
      }
    };

    recognition.onend = () => {
      if (!this.isListening) return;
      clearTimeout(pauseSubmitTimer);
      finalizeNow();
    };

    try {
      recognition.start();
    } catch {
      clearTimeout(pauseSubmitTimer);
      this.stopListening();
      onError?.("start_failed");
    }

    this._clearPauseTimer = () => clearTimeout(pauseSubmitTimer);
    this._getLatestTranscript = getCombinedTranscript;
    this._getAvgConfidence = getAvgConf;
  }

  finishListening() {
    if (!this.isListening) return null;
    if (this._clearPauseTimer) this._clearPauseTimer();
    const text = this._getLatestTranscript ? this._getLatestTranscript() : "";
    const conf = this._getAvgConfidence ? this._getAvgConfidence() : 0.78;
    this.stopListening();
    return { text, confidence: conf };
  }

  stopListening() {
    this.isListening = false;
    clearTimeout(this.silenceTimer);
    if (this._clearPauseTimer) this._clearPauseTimer();
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.onerror = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this._stopAudioBars();
  }

  async _startAudioBars(onBarLevels) {
    if (!onBarLevels || !navigator.mediaDevices?.getUserMedia) return;
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();
      const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 32;
      source.connect(this.analyser);
      const data = new Uint8Array(this.analyser.frequencyBinCount);

      const tick = () => {
        if (!this.isListening || !this.analyser) return;
        this.analyser.getByteFrequencyData(data);
        const bars = [
          data[1] / 255,
          data[3] / 255,
          data[5] / 255,
          data[7] / 255,
          data[9] / 255
        ];
        onBarLevels(bars);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch {
      // Fallback CSS animation handles sound bars smoothly if mic stream analyser is unavailable
    }
  }

  _stopAudioBars() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((tr) => tr.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
    this.analyser = null;
  }
}
