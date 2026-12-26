// Call records + persistence (localStorage) for history, orders and the manager dashboard.

import { INITIAL_ORDERS, type Order } from "./data";
import type { Handoff } from "./tools";
import type { VoiceSettings } from "./settings";

export interface TranscriptLine {
  role: "customer" | "aria" | "system";
  text: string;
  at: string; // ISO time
  latencyMs?: number; // for Aria replies: customer stopped -> Aria started
  tool?: { name: string; args: Record<string, unknown>; result: Record<string, unknown> };
}

export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  at: string;
}

export interface CallRecord {
  call_id: string;
  customer_intent: string;
  order_id: string | null;
  customer_verified: boolean;
  resolution_status: "RESOLVED" | "HANDED_OFF" | "UNRESOLVED";
  tools_used: string[];
  handed_off_to_human: boolean;
  language: "English" | "Hindi" | "Hinglish";
  customer_sentiment: "POSITIVE" | "NEUTRAL" | "NEGATIVE";
  voice_settings: { speed: number; tone: string; reply_length: string };
  call_summary: string;
}

export interface StoredCall {
  record: CallRecord;
  startedAt: string;
  endedAt: string;
  transcript: TranscriptLine[];
  toolEvents: ToolEvent[];
  handoff: Handoff | null;
  avgLatencyMs: number | null;
}

const ORDERS_KEY = "aria.orders.v1";
const CALLS_KEY = "aria.calls.v1";

export const loadOrders = (): Order[] => {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    if (!raw) return INITIAL_ORDERS;
    const saved: Order[] = JSON.parse(raw);
    // Add any demo orders introduced after this browser first saved its data.
    const missing = INITIAL_ORDERS.filter((o) => !saved.some((s) => s.orderId === o.orderId));
    return [...saved, ...missing];
  } catch {
    return INITIAL_ORDERS;
  }
};
export const saveOrders = (o: Order[]) => localStorage.setItem(ORDERS_KEY, JSON.stringify(o));
export const resetOrders = () => {
  saveOrders(INITIAL_ORDERS);
  return INITIAL_ORDERS;
};

export const loadCalls = (): StoredCall[] => {
  try {
    return JSON.parse(localStorage.getItem(CALLS_KEY) || "[]");
  } catch {
    return [];
  }
};
export const saveCalls = (c: StoredCall[]) => localStorage.setItem(CALLS_KEY, JSON.stringify(c));

export function nextCallId(calls: StoredCall[]) {
  const n = calls.reduce((m, c) => Math.max(m, parseInt(c.record.call_id.split("-")[1] || "0", 10)), 0) + 1;
  return `CALL-${String(n).padStart(4, "0")}`;
}

// ---- Deterministic analysis (transparent and explainable, no extra model call) ----

const HINDI_ROMAN = /\b(hai|hain|kya|nahi|nahin|mera|meri|mujhe|aap|kab|kaise|kar|karna|chahiye|haan|ji|order kab|bhai|accha|theek|kyun|abhi|wala|wali)\b/i;

export function detectLanguage(customerText: string): CallRecord["language"] {
  const deva = (customerText.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (customerText.match(/[a-zA-Z]/g) || []).length;
  if (deva > 0 && latin > deva * 0.5) return "Hinglish";
  if (deva > 0) return "Hindi";
  if (HINDI_ROMAN.test(customerText)) return "Hinglish";
  return "English";
}

export function detectSentiment(customerText: string): CallRecord["customer_sentiment"] {
  const t = customerText.toLowerCase();
  const neg = /(angry|frustrat|worst|terrible|bad|damaged|broken|late|delay|useless|not happy|pareshan|bekaar|kharab|gussa)/.test(t);
  const pos = /(thank|great|awesome|perfect|nice|good|shukriya|dhanyavaad|badhiya|accha)/.test(t);
  if (neg && !pos) return "NEGATIVE";
  if (pos && !neg) return "POSITIVE";
  return "NEUTRAL";
}

export function buildRecord(args: {
  callId: string;
  transcript: TranscriptLine[];
  toolEvents: ToolEvent[];
  handoff: Handoff | null;
  settings: VoiceSettings;
}): CallRecord {
  const { callId, transcript, toolEvents, handoff, settings } = args;
  const customerText = transcript.filter((l) => l.role === "customer").map((l) => l.text).join(" ");
  const tools = [...new Set(toolEvents.map((e) => e.name))];
  const verifiedEvent = toolEvents.find((e) => e.name === "get_order_details" && e.result.ok === true);
  const cancelled = toolEvents.find((e) => e.name === "cancel_order" && e.result.ok === true);
  const cancelTried = toolEvents.find((e) => e.name === "cancel_order");
  const orderId =
    (verifiedEvent?.result.order_id as string) ||
    (cancelTried?.args.order_id as string) ||
    (handoff && handoff.orderId !== "—" ? handoff.orderId : null) ||
    null;

  const t = customerText.toLowerCase();
  let intent = "GENERAL_QUERY";
  if (cancelTried || /cancel/.test(t)) intent = "CANCEL_ORDER";
  else if (handoff && /damag|defect|broken|toot/.test((handoff.reason + " " + t).toLowerCase())) intent = "DAMAGED_ITEM";
  else if (/return|refund|wapas/.test(t)) intent = "RETURN_REQUEST";
  else if (verifiedEvent || /order|where|kab|status|track/.test(t)) intent = "ORDER_STATUS";
  else if (/ship|deliver/.test(t)) intent = "SHIPPING_INFO";
  else if (handoff) intent = "HUMAN_REQUEST";

  const resolution: CallRecord["resolution_status"] = handoff
    ? "HANDED_OFF"
    : cancelled || verifiedEvent || (transcript.some((l) => l.role === "aria") && customerText.length > 0)
      ? "RESOLVED"
      : "UNRESOLVED";

  let summary: string;
  if (cancelled) summary = `Customer asked to cancel ${orderId}. Order was in Processing, so it was cancelled.`;
  else if (cancelTried) summary = `Customer asked to cancel ${orderId ?? "an order"}, but it could not be cancelled (${String(cancelTried.result.error ?? "not allowed")}).`;
  else if (handoff) summary = `Transferred to a human: ${handoff.reason}. ${handoff.summary}`;
  else if (verifiedEvent) summary = `Customer checked order ${orderId}; status was ${String(verifiedEvent.result.status)}.`;
  else if (customerText) summary = `Customer asked: "${customerText.slice(0, 140)}${customerText.length > 140 ? "…" : ""}"`;
  else summary = "Call ended without the customer speaking.";

  return {
    call_id: callId,
    customer_intent: intent,
    order_id: orderId,
    customer_verified: Boolean(verifiedEvent),
    resolution_status: resolution,
    tools_used: tools,
    handed_off_to_human: Boolean(handoff),
    language: detectLanguage(customerText),
    customer_sentiment: detectSentiment(customerText),
    voice_settings: { speed: settings.speed, tone: settings.tone, reply_length: settings.replyLength },
    call_summary: summary,
  };
}
