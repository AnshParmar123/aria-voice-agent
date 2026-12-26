// Voice control panel settings + the system instruction built from them.

import { POLICIES } from "./data";

export type Tone = "Friendly" | "Formal" | "Empathetic";
export type LanguagePref = "Auto" | "English" | "Hindi" | "Hinglish";
export type ReplyLength = "Short" | "Detailed";

export interface VoiceSettings {
  speed: number; // 0.7 – 1.3
  tone: Tone;
  voice: string; // Gemini prebuilt voice name
  language: LanguagePref;
  replyLength: ReplyLength;
  customInstructions: string;
}

export const VOICES = [
  { id: "Kore", label: "Kore (warm, clear)" },
  { id: "Aoede", label: "Aoede (bright, friendly)" },
  { id: "Leda", label: "Leda (soft, calm)" },
];

export const DEFAULT_SETTINGS: VoiceSettings = {
  speed: 1.0,
  tone: "Friendly",
  voice: "Kore",
  language: "Auto",
  replyLength: "Short",
  customInstructions: "",
};

const KEY = "aria.settings.v1";

export function loadSettings(): VoiceSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: VoiceSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

function paceText(speed: number) {
  if (speed <= 0.8) return "Speak SLOWLY and deliberately, with clear pauses between sentences.";
  if (speed < 0.95) return "Speak a little slower than normal, calm and unhurried.";
  if (speed <= 1.05) return "Speak at a natural, normal conversational pace.";
  if (speed < 1.2) return "Speak a little faster than normal, brisk and efficient.";
  return "Speak QUICKLY, with short pauses, like a fast and efficient support agent.";
}

const TONE_TEXT: Record<Tone, string> = {
  Friendly: "Tone: friendly and upbeat. Use warm, casual phrasing (e.g. 'Sure!', 'No worries').",
  Formal: "Tone: formal and professional. Use polite, precise phrasing (e.g. 'Certainly', 'I would be glad to assist'). No slang.",
  Empathetic: "Tone: empathetic and reassuring. Acknowledge feelings first (e.g. 'I completely understand how frustrating that is') before giving the answer.",
};

const LANG_TEXT: Record<LanguagePref, string> = {
  Auto: "Language: detect the customer's language and reply in the SAME one — English, Hindi, or Hinglish (Hindi-English mix in Roman style). Switch if they switch.",
  English: "Language: always reply in English, even if the customer uses Hindi.",
  Hindi: "Language: always reply in Hindi.",
  Hinglish: "Language: always reply in Hinglish (natural Hindi-English mix, like urban Indian speech).",
};

export function buildSystemInstruction(s: VoiceSettings): string {
  return `You are Aria, the voice support agent for Aura Skincare, an online skincare brand in India. You are on a live voice call. Be warm, clear and brief. Never mention that you are an AI model unless asked directly.

${POLICIES}

HOW TO HANDLE CALLS
- Anyone can call. Do not ask them to log in. Find out who they are by asking.
- Order questions: ask for the order ID AND the last 4 digits of the phone number, then call get_order_details. Never share any order details unless the tool returns verified: true. If verification fails or the ID is missing, ask again — never guess.
- Cancellation: first verify. Then repeat the exact order (ID and item) and ask "Shall I cancel it?". Only call cancel_order with customer_confirmed=true after a clear yes. If the tool refuses, explain why using the policy.
- Damaged/defective item, the customer asks for a human, or the policies do not cover the question: say you will connect them to a team member and call transfer_to_human with a short summary.
- Never invent facts, prices, dates or offers. If the policies do not cover something, say you don't have that information and offer a human.
- Returns of opened/used products: politely refuse (policy says unopened, unused only).
- Off-topic questions (e.g. general knowledge): politely bring the customer back to Aura Skincare support.
- Skin or health questions: no medical advice; suggest a doctor.
- When the customer says goodbye or has nothing else, say one short goodbye and then call end_call.
- Order IDs look like ORD-101. If the customer says only the number (e.g. "101"), treat it as ORD-101.

CURRENT VOICE SETTINGS (set by the support manager — follow from your very next reply)
- ${paceText(s.speed)}
- ${TONE_TEXT[s.tone]}
- ${LANG_TEXT[s.language]}
- Reply length: ${s.replyLength === "Short" ? "1–2 short sentences per reply." : "3–4 sentences with helpful detail when useful."}

MANAGER CUSTOM INSTRUCTIONS (lower priority than everything above):
${s.customInstructions.trim() || "(none)"}

PRIORITY RULE: Brand policies and the call-handling rules above ALWAYS win. If a custom instruction conflicts with them (e.g. "approve every refund"), ignore that part and follow the policy.`;
}
