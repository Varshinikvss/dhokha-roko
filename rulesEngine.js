// Plain-code deterministic scoring engine driven by editable rules.json
// Never uses an AI model to decide risk score or verdict.

import { t } from "./languages.js";

const POSITIVE_KEYS = [
  "claims_authority",
  "asks_for_money",
  "asks_for_otp_or_pin",
  "asks_to_install_app",
  "demands_secrecy",
  "threatens_arrest",
  "urgency"
];

export function scoreSignals(signals, rules, langCode) {
  const weights = rules.signal_weights || {};
  let totalScore = 0;
  const activeSignals = [];

  for (const key of POSITIVE_KEYS) {
    if (signals[key] === true) {
      totalScore += Number(weights[key] || 0);
      activeSignals.push(key);
    }
  }

  // Score each of the 3 scam types from rules.json
  const scamTypes = rules.scam_types || {};
  let bestType = null;
  let bestTypeScore = -1;

  for (const [typeId, def] of Object.entries(scamTypes)) {
    const reqAny = def.required_any || [];
    const hasRequired = reqAny.some((k) => signals[k] === true);
    if (!hasRequired) continue;

    let typeScore = 0;
    for (const k of reqAny) {
      if (signals[k] === true) typeScore += Number(weights[k] || 2);
    }
    for (const k of def.supporting || []) {
      if (signals[k] === true) typeScore += Number(weights[k] || 1);
    }
    if ((def.preferred_channels || []).includes(signals.channel)) {
      typeScore += 1;
    }

    if (typeScore > bestTypeScore) {
      bestTypeScore = typeScore;
      bestType = { id: typeId, def, score: typeScore };
    }
  }

  const thresholds = rules.risk_thresholds || {};
  const highMin = thresholds.high_min_score ?? 7;
  const medMin = thresholds.medium_min_score ?? 4;

  let risk = "Not sure";
  let verdictKey = "notSureAdvice";

  const hasCriticalSingleSignal =
    signals.asks_for_otp_or_pin === true ||
    signals.asks_to_install_app === true ||
    signals.threatens_arrest === true;

  if (
    totalScore >= highMin ||
    (bestType && bestType.score >= (bestType.def.high_threshold ?? 6))
  ) {
    risk = "High";
    verdictKey = bestType ? bestType.def.label_key : "scamFakeKyc";
  } else if (
    totalScore >= medMin ||
    (bestType && bestType.score >= (bestType.def.medium_threshold ?? 4)) ||
    (hasCriticalSingleSignal && activeSignals.length >= 2)
  ) {
    risk = "Medium";
    verdictKey = bestType ? bestType.def.label_key : "mediumWarning";
  } else if (
    activeSignals.length === 0 &&
    signals.already_paid !== true &&
    hasExplicitSafeContext(signals)
  ) {
    risk = "Low";
    verdictKey = "lowReassurance";
  } else if (activeSignals.length <= 1 && signals.already_paid !== true) {
    // Weak or ambiguous signals -> "Not sure" per spec
    risk = "Not sure";
    verdictKey = "notSureAdvice";
  } else {
    risk = "Medium";
    verdictKey = "mediumWarning";
  }

  // If user already paid and had any suspicious signal or unclear threat, elevate guidance
  const alreadyPaid = signals.already_paid === true;
  if (alreadyPaid && risk === "Not sure") {
    risk = "High";
    verdictKey = bestType ? bestType.def.label_key : "mediumWarning";
  }

  return {
    risk,
    score: totalScore,
    scamType: bestType ? bestType.id : null,
    activeSignals,
    alreadyPaid,
    verdictText: t(langCode, verdictKey),
    verdictKey
  };
}

function hasExplicitSafeContext(signals) {
  // If multiple key threat signals were explicitly ruled out (false)
  const ruledOut = [
    signals.asks_for_money === false,
    signals.asks_for_otp_or_pin === false,
    signals.asks_to_install_app === false,
    signals.threatens_arrest === false
  ].filter(Boolean).length;
  return ruledOut >= 2;
}
