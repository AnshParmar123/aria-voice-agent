"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAriaCall, type CallStatus } from "@/lib/useAriaCall";
import { DEFAULT_SETTINGS, VOICES, loadSettings, saveSettings, type VoiceSettings } from "@/lib/settings";
import { INITIAL_ORDERS, TEST_SCENARIOS, type Order } from "@/lib/data";
import { loadCalls, loadOrders, resetOrders, saveCalls, type StoredCall, type TranscriptLine } from "@/lib/calls";
import { PcmPlayer } from "@/lib/audio";

const HEADLINE: Record<CallStatus, string> = {
  idle: "Talk to Aria",
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  ending: "Wrapping up",
};
const HINT: Record<CallStatus, string> = {
  idle: "Ask about an order, a cancellation, returns or shipping. English, हिंदी or Hinglish all work, and you can interrupt her anytime.",
  connecting: "Setting up a secure voice line.",
  listening: "Go ahead, she's listening.",
  thinking: "Checking that for you.",
  speaking: "Speak over her to interrupt.",
  ending: "Saving the call record.",
};
const DOT: Record<CallStatus, string> = {
  idle: "bg-mist",
  connecting: "bg-peach animate-pulse",
  listening: "bg-dew",
  thinking: "bg-lilac animate-pulse",
  speaking: "bg-peach",
  ending: "bg-mist",
};

const TRY_LINES = ["Where is my order ORD-101?", "Mujhe ORD-103 cancel karna hai", "My rose toner arrived broken", "Can I return an opened serum?"];

export default function Home() {
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_SETTINGS);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [calls, setCalls] = useState<StoredCall[]>([]);
  const [openCall, setOpenCall] = useState<StoredCall | null>(null);
  const [tab, setTab] = useState<"orders" | "history" | "dashboard">("orders");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSettings(loadSettings());
    setOrders(loadOrders());
    setCalls(loadCalls());
  }, []);

  const updateSettings = (patch: Partial<VoiceSettings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });

  const onCallSaved = useCallback((c: StoredCall) => {
    setCalls(loadCalls());
    setOpenCall(c);
    setTab("history");
  }, []);

  const call = useAriaCall({ settings, orders, setOrders, onCallSaved });
  const inCall = call.status !== "idle";

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [call.transcript]);

  const preview = async (voice: string) => {
    setPreviewError(null);
    setPreviewing(voice);
    try {
      const key = `aria.preview.${voice}`;
      let audio = sessionStorage.getItem(key);
      if (!audio) {
        const res = await fetch("/api/preview", { method: "POST", body: JSON.stringify({ voice }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        audio = data.audio as string;
        sessionStorage.setItem(key, audio);
      }
      const p = new PcmPlayer();
      await p.resume();
      p.onIdle = () => {
        p.close();
        setPreviewing(null);
      };
      p.play(audio);
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : String(e));
      setPreviewing(null);
    }
  };

  // The latest thing being said, shown as a large live caption under the droplet.
  const caption = [...call.transcript].reverse().find((l) => l.role !== "system" && l.text.trim());
  const replyTimes = call.transcript.filter((l) => l.latencyMs != null).map((l) => l.latencyMs!);
  const avgReply = replyTimes.length ? replyTimes.reduce((a, b) => a + b, 0) / replyTimes.length : null;

  const dropScale = call.status === "listening" ? 1 + Math.min(0.16, call.micLevel * 2.4) : 1;

  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 pb-16 sm:px-8">
      {/* Header */}
      <header className="flex items-center justify-between py-6">
        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-semibold tracking-tight" style={{ fontVariationSettings: '"wdth" 85' }}>aura</span>
          <span className="text-sm text-mist">Customer care</span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-pearl/10 bg-plum/60 px-3.5 py-1.5 text-sm">
          <span className={`h-2 w-2 rounded-full ${DOT[call.status]}`} />
          {inCall ? "On a call" : "Aria is available"}
        </div>
      </header>

      {/* Hero: the call */}
      <section className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="surface flex flex-col items-center rounded-[32px] px-6 pb-8 pt-10 text-center">
          <div className={`drop-wrap ${call.status === "speaking" ? "is-speaking" : ""}`}>
            <span className="drop-halo" />
            <span className="wave" />
            <span className="wave w2" />
            <span className="wave w3" />
            <div
              className={`drop ${call.status === "speaking" ? "speaking" : call.status === "thinking" || call.status === "connecting" ? "thinking" : call.status === "listening" ? "" : "idle"}`}
              style={{ transform: `scale(${dropScale})` }}
            />
          </div>

          <h1 className="mt-6 text-[44px] font-semibold leading-none tracking-tight" style={{ fontVariationSettings: '"wdth" 80' }}>
            {HEADLINE[call.status]}
          </h1>
          <p className="mt-3 max-w-[34ch] text-[15px] leading-relaxed text-mist">{HINT[call.status]}</p>

          <div className="mt-6 min-h-[64px] w-full max-w-md">
            {inCall && caption && (
              <p key={caption.text.length > 0 ? caption.at : "x"} className="arrive text-lg leading-snug">
                <span className={caption.role === "aria" ? "text-lilac" : "text-dew"}>{caption.role === "aria" ? "Aria" : "You"}</span>{" "}
                <span className="text-pearl/90">{caption.text.length > 140 ? "…" + caption.text.slice(-140) : caption.text}</span>
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {!inCall ? (
              <button onClick={call.start} className="group flex items-center gap-2 rounded-full bg-pearl px-8 py-3.5 text-base font-semibold text-night shadow-[0_12px_40px_-12px_rgba(200,184,255,0.8)] transition hover:bg-lilac">
                <span className="h-2.5 w-2.5 rounded-full bg-dew ring-4 ring-dew/30" /> Start call
              </button>
            ) : (
              <button onClick={call.end} disabled={call.status === "ending"} className="rounded-full border border-peach/50 bg-peach/10 px-8 py-3.5 text-base font-semibold text-peach transition hover:bg-peach/20 disabled:opacity-50">
                End call
              </button>
            )}
          </div>

          {!inCall && (
            <a href="#test-data" onClick={() => setTab("orders")} className="mt-5 inline-flex items-center gap-2 rounded-full border border-dew/30 bg-dew/10 px-4 py-2 text-sm text-dew hover:bg-dew/20">
              Test orders, phone digits and 12 scenarios are below
              <span aria-hidden>↓</span>
            </a>
          )}

          {call.error && (
            <div role="alert" className="mt-5 w-full rounded-2xl border border-peach/40 bg-peach/10 px-4 py-3 text-left text-sm text-peach">
              {call.error}
            </div>
          )}
        </div>

        {/* Conversation */}
        <div className="surface flex min-h-[560px] flex-col rounded-[32px] p-2">
          <div className="flex items-center justify-between px-5 pb-3 pt-4">
            <h2 className="text-lg font-semibold">Conversation</h2>
            <div className="flex items-center gap-3 text-sm text-mist">
              {avgReply != null && (
                <span className={avgReply < 2000 ? "text-dew" : "text-peach"}>Avg reply {(avgReply / 1000).toFixed(2)}s</span>
              )}
              {inCall && <MicMeter level={call.micLevel} />}
            </div>
          </div>

          {call.handoff && <HandoffCard h={call.handoff} />}

          <div className="well scroll-thin flex-1 overflow-y-auto rounded-[26px] px-4 py-4 sm:px-6" style={{ maxHeight: 520 }}>
            {call.transcript.length === 0 ? (
              <div className="flex h-full flex-col justify-center gap-3 py-10">
                <p className="text-mist">Start a call, then try one of these:</p>
                <ul className="flex flex-wrap gap-2">
                  {TRY_LINES.map((t) => (
                    <li key={t} className="rounded-full border border-pearl/10 bg-plum/60 px-3.5 py-1.5 text-sm text-pearl/85">“{t}”</li>
                  ))}
                </ul>
                <a href="#test-data" onClick={() => setTab("orders")} className="mt-2 text-sm text-dew underline-offset-4 hover:underline">See all test orders, phone digits and expected results below</a>
              </div>
            ) : (
              <ol className="space-y-3">
                {call.transcript.map((l, i) => (
                  <Line key={i} l={l} />
                ))}
              </ol>
            )}
            <div ref={logEnd} />
          </div>
        </div>
      </section>

      {/* Voice settings */}
      <section className="surface mt-6 rounded-[32px] p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">How Aria sounds</h2>
            <p className="mt-1 text-sm text-mist">Changes reach Aria on her next reply, even mid-call. Store policy always overrides these settings.</p>
          </div>
          <button onClick={() => { saveSettings(DEFAULT_SETTINGS); setSettings(DEFAULT_SETTINGS); }} className="rounded-full border border-pearl/15 px-4 py-2 text-sm text-pearl/80 hover:bg-pearl/5">
            Restore defaults
          </button>
        </div>

        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          <Field label="Speaking pace" note={`${settings.speed.toFixed(2)}x`}>
            <input aria-label="Speaking pace" type="range" min={0.7} max={1.3} step={0.05} value={settings.speed} onChange={(e) => updateSettings({ speed: parseFloat(e.target.value) })} className="mt-3 w-full" />
            <div className="mt-2 flex justify-between text-xs text-mist"><span>Slower</span><span>Faster</span></div>
          </Field>

          <Field label="Tone">
            <Segmented options={["Friendly", "Formal", "Empathetic"] as const} value={settings.tone} onChange={(tone) => updateSettings({ tone })} />
          </Field>

          <Field label="Reply length">
            <Segmented options={["Short", "Detailed"] as const} value={settings.replyLength} onChange={(replyLength) => updateSettings({ replyLength })} />
          </Field>

          <Field label="Voice" note={inCall ? "Takes effect on the next call" : undefined}>
            <div className="space-y-2">
              {VOICES.map((v) => (
                <div key={v.id} className={`flex items-center justify-between rounded-2xl border px-3 py-2 ${settings.voice === v.id ? "border-lilac/60 bg-lilac/10" : "border-pearl/10"}`}>
                  <button onClick={() => updateSettings({ voice: v.id })} className="flex-1 text-left text-sm">
                    <span className="font-medium">{v.id}</span> <span className="text-mist">{v.label.replace(/^\w+ /, "").replace(/[()]/g, "")}</span>
                  </button>
                  <button onClick={() => preview(v.id)} disabled={previewing !== null} aria-label={`Preview ${v.id}`} className="rounded-full bg-pearl/10 px-3 py-1 text-xs hover:bg-pearl/20 disabled:opacity-40">
                    {previewing === v.id ? "Playing" : "Listen"}
                  </button>
                </div>
              ))}
              {previewError && <p className="text-xs text-peach">{previewError}</p>}
            </div>
          </Field>

          <Field label="Language">
            <select aria-label="Language" value={settings.language} onChange={(e) => updateSettings({ language: e.target.value as VoiceSettings["language"] })} className="w-full rounded-2xl border border-pearl/10 bg-night/60 px-3 py-2.5 text-sm">
              <option value="Auto">Match the caller</option>
              <option>English</option>
              <option>Hindi</option>
              <option>Hinglish</option>
            </select>
          </Field>

          <Field label="Extra guidance for Aria">
            <textarea
              aria-label="Extra guidance for Aria"
              value={settings.customInstructions}
              onChange={(e) => updateSettings({ customInstructions: e.target.value })}
              rows={4}
              placeholder="For example: mention this week's offer, 10% off orders above ₹999."
              className="w-full resize-none rounded-2xl border border-pearl/10 bg-night/60 px-3 py-2.5 text-sm placeholder:text-mist/60"
            />
          </Field>
        </div>
      </section>

      {/* Orders / history / dashboard */}
      <section id="test-data" className="surface mt-6 scroll-mt-6 rounded-[32px] p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {([
            ["orders", "Orders"],
            ["history", `Call history${calls.length ? ` (${calls.length})` : ""}`],
            ["dashboard", "Dashboard"],
          ] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-medium transition ${tab === k ? "bg-pearl text-night" : "text-pearl/70 hover:bg-pearl/5"}`}>
              {label}
            </button>
          ))}
          <div className="ml-auto">
            {tab === "orders" && (
              <button onClick={() => setOrders(resetOrders())} disabled={inCall} className="rounded-full border border-pearl/15 px-4 py-2 text-sm text-pearl/80 hover:bg-pearl/5 disabled:opacity-40">Reset demo orders</button>
            )}
            {tab === "history" && calls.length > 0 && (
              <button onClick={() => { if (confirm("Delete all saved calls?")) { saveCalls([]); setCalls([]); setOpenCall(null); } }} className="text-sm text-mist hover:text-peach">Clear history</button>
            )}
          </div>
        </div>
        {tab === "orders" && <Orders orders={orders} />}
        {tab === "history" && <History calls={calls} open={openCall} setOpen={setOpenCall} />}
        {tab === "dashboard" && <Dashboard calls={calls} />}
      </section>
    </main>
  );
}

/* ---------------- Conversation pieces ---------------- */

function Line({ l }: { l: TranscriptLine }) {
  const time = new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (l.role === "system") {
    if (l.tool) return <ActionCard tool={l.tool} time={time} />;
    return <li className="arrive py-1 text-center text-xs text-mist">{l.text}</li>;
  }
  if (l.role === "customer") {
    return (
      <li className="arrive flex justify-end">
        <div className="max-w-[78%]">
          <p className="rounded-[22px] rounded-br-md bg-dew/15 px-4 py-2.5 text-[15px] leading-relaxed text-pearl">{l.text}</p>
          <p className="mt-1 pr-1 text-right text-[11px] text-mist">You, {time}</p>
        </div>
      </li>
    );
  }
  return (
    <li className="arrive flex gap-3">
      <span aria-hidden className="mt-1 h-7 w-7 shrink-0 rounded-[48%_52%_50%_50%] bg-[conic-gradient(from_210deg,#c8b8ff,#a6edd5,#ffd3c2,#c8b8ff)] shadow-[inset_-4px_-5px_8px_rgba(30,18,38,0.5)]" />
      <div className="max-w-[78%]">
        <p className="rounded-[22px] rounded-tl-md bg-pearl/[0.07] px-4 py-2.5 text-[15px] leading-relaxed">{l.text || <span className="text-mist">…</span>}</p>
        <p className="mt-1 pl-1 text-[11px] text-mist">
          Aria, {time}
          {l.latencyMs != null && (
            <span className={`ml-2 rounded-full px-1.5 py-px ${l.latencyMs < 2000 ? "bg-dew/10 text-dew" : "bg-peach/10 text-peach"}`}>replied in {(l.latencyMs / 1000).toFixed(2)}s</span>
          )}
        </p>
      </div>
    </li>
  );
}

function describeTool(tool: NonNullable<TranscriptLine["tool"]>): { title: string; detail: string; tone: "ok" | "warn" | "info" } {
  const r = tool.result;
  const id = String(r.order_id ?? tool.args.order_id ?? "").toUpperCase();
  switch (tool.name) {
    case "get_order_details":
      return r.ok
        ? { title: `Verified ${r.order_id} for ${r.customer}`, detail: `${r.item} · ${r.status}`, tone: "ok" }
        : { title: "Couldn't verify the order", detail: r.error === "VERIFICATION_FAILED" ? "Order ID and phone digits didn't match, so no details were shared." : "Order ID or phone digits missing, so Aria asked again.", tone: "warn" };
    case "cancel_order":
      return r.ok
        ? { title: `Cancelled ${r.order_id}`, detail: "The order now shows as Cancelled.", tone: "ok" }
        : { title: `Cancellation refused for ${id || "the order"}`, detail: r.error === "CANNOT_CANCEL" ? `Status is ${r.status}. Only Processing orders can be cancelled.` : r.error === "NOT_CONFIRMED" ? "Waiting for the customer to say yes." : "The order has to be verified first.", tone: "warn" };
    case "transfer_to_human":
      return { title: "Handed over to a team member", detail: String(tool.args.reason ?? ""), tone: "info" };
    case "end_call":
      return { title: "Aria ended the call", detail: "The customer had nothing else to ask.", tone: "info" };
    default:
      return { title: tool.name, detail: "", tone: "info" };
  }
}

function ActionCard({ tool, time }: { tool: NonNullable<TranscriptLine["tool"]>; time: string }) {
  const d = describeTool(tool);
  const accent = d.tone === "ok" ? "border-dew/40 text-dew" : d.tone === "warn" ? "border-peach/40 text-peach" : "border-lilac/40 text-lilac";
  return (
    <li className="arrive ml-10">
      <div className={`rounded-2xl border border-dashed ${accent} bg-night/40 px-4 py-2.5`}>
        <p className="text-sm font-medium">{d.title}</p>
        {d.detail && <p className="text-xs text-pearl/70">{d.detail}</p>}
        <p className="mt-1 text-[11px] text-mist">Tool {tool.name}, {time}</p>
      </div>
    </li>
  );
}

function HandoffCard({ h }: { h: { reason: string; orderId: string; customerName: string; summary: string } }) {
  return (
    <div className="mx-3 mb-3 rounded-[22px] border border-lilac/40 bg-lilac/10 p-4 text-sm">
      <p className="font-semibold text-lilac">Transferred to a team member</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-pearl/85">
        <dt className="text-mist">Customer</dt><dd>{h.customerName}</dd>
        <dt className="text-mist">Order</dt><dd>{h.orderId}</dd>
        <dt className="text-mist">Reason</dt><dd>{h.reason}</dd>
        <dt className="text-mist">Summary</dt><dd>{h.summary}</dd>
      </dl>
    </div>
  );
}

function MicMeter({ level }: { level: number }) {
  const bars = 5;
  const lit = Math.round(Math.min(1, level * 12) * bars);
  return (
    <span aria-label="Microphone level" className="flex items-end gap-0.5">
      {Array.from({ length: bars }).map((_, i) => (
        <span key={i} className={`w-1 rounded-full transition-all ${i < lit ? "bg-dew" : "bg-pearl/15"}`} style={{ height: 6 + i * 3 }} />
      ))}
    </span>
  );
}

/* ---------------- Settings pieces ---------------- */

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="font-medium">{label}</span>
        {note && <span className="text-sm text-mist">{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="flex rounded-full border border-pearl/10 bg-night/50 p-1">
      {options.map((o) => (
        <button key={o} role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`flex-1 rounded-full px-3 py-2 text-sm transition ${value === o ? "bg-lilac text-night font-semibold" : "text-pearl/75 hover:text-pearl"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Lower tabs ---------------- */

function Orders({ orders }: { orders: Order[] }) {
  const statusColor = (s: Order["status"]) =>
    s === "Cancelled" ? "text-peach" : s === "Processing" ? "text-dew" : s === "Delivered" ? "text-mist" : "text-lilac";
  return (
    <div className="overflow-x-auto">
      <h3 className="mb-1 font-semibold">Things to try</h3>
      <p className="mb-4 text-sm text-mist">Say the line, give the phone digits when Aria asks, and check she does what's expected.</p>
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TEST_SCENARIOS.map((t) => (
          <li key={t.title} className="well rounded-2xl px-4 py-3">
            <p className="text-sm font-semibold">{t.title}</p>
            <p className="mt-1 text-sm text-pearl/90">“{t.say}”{t.digits && <span className="text-mist">, digits {t.digits}</span>}</p>
            <p className="mt-1 text-xs text-dew">Expect: {t.expect}</p>
          </li>
        ))}
      </ul>
      <h3 className="mb-1 font-semibold">Demo orders</h3>
      <p className="mb-4 text-sm text-mist">ORD-101 to ORD-106 come from the brief; ORD-107 to ORD-114 are extra cases for testing.</p>
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-mist">
          <tr className="border-b border-pearl/10">
            <th className="py-2 pr-4 font-normal">Order</th>
            <th className="pr-4 font-normal">Customer</th>
            <th className="pr-4 font-normal">Phone digits</th>
            <th className="pr-4 font-normal">Item</th>
            <th className="pr-4 font-normal">Value</th>
            <th className="pr-4 font-normal">Status</th>
            <th className="font-normal">Notes</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.orderId} className="border-b border-pearl/5 last:border-0">
              <td className="whitespace-nowrap py-3 pr-4 font-semibold">{o.orderId}</td>
              <td className="pr-4">{o.customer}</td>
              <td className="pr-4 tabular-nums">{o.phoneLast4}</td>
              <td className="pr-4">{o.item}</td>
              <td className="pr-4 tabular-nums">{o.value} <span className="text-mist">{o.payment}</span></td>
              <td className={`pr-4 font-medium ${statusColor(o.status)}`}>{o.status}</td>
              <td className="text-xs text-mist">{o.notes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function History({ calls, open, setOpen }: { calls: StoredCall[]; open: StoredCall | null; setOpen: (c: StoredCall) => void }) {
  if (calls.length === 0) return <p className="text-mist">Finished calls show up here with their transcript and record, and stay after a refresh.</p>;
  return (
    <div className="grid gap-6 md:grid-cols-[280px_1fr]">
      <ul className="scroll-thin max-h-[560px] space-y-2 overflow-y-auto pr-1">
        {calls.map((c) => (
          <li key={c.record.call_id}>
            <button onClick={() => setOpen(c)} className={`w-full rounded-2xl border px-4 py-3 text-left transition ${open?.record.call_id === c.record.call_id ? "border-lilac/60 bg-lilac/10" : "border-pearl/10 hover:bg-pearl/5"}`}>
              <div className="flex justify-between text-sm font-semibold">
                <span>{c.record.call_id}</span>
                <span className={c.record.resolution_status === "RESOLVED" ? "text-dew" : "text-peach"}>{c.record.resolution_status.toLowerCase().replace("_", " ")}</span>
              </div>
              <div className="mt-0.5 text-xs text-mist">{new Date(c.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
              <div className="mt-1 line-clamp-2 text-xs text-pearl/70">{c.record.call_summary}</div>
            </button>
          </li>
        ))}
      </ul>
      {!open ? (
        <p className="text-mist">Pick a call to see what happened.</p>
      ) : (
        <div className="space-y-6">
          <div>
            <h3 className="mb-2 font-semibold">Call record</h3>
            <pre className="well scroll-thin overflow-x-auto rounded-2xl p-4 text-xs leading-relaxed text-lilac">{JSON.stringify(open.record, null, 2)}</pre>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Transcript {open.avgLatencyMs != null && <span className="font-normal text-mist">, average reply {(open.avgLatencyMs / 1000).toFixed(2)}s</span>}</h3>
            <ol className="well scroll-thin max-h-80 space-y-3 overflow-y-auto rounded-2xl p-4">
              {open.transcript.map((l, i) => (
                <Line key={i} l={l} />
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

// Option A: manager dashboard, built from saved call records.
function Dashboard({ calls }: { calls: StoredCall[] }) {
  const s = useMemo(() => {
    const total = calls.length;
    const resolved = calls.filter((c) => c.record.resolution_status === "RESOLVED").length;
    const handedOff = calls.filter((c) => c.record.handed_off_to_human).length;
    const lat = calls.map((c) => c.avgLatencyMs).filter((x): x is number => x != null);
    const count = (f: (c: StoredCall) => string) => Object.entries(calls.reduce<Record<string, number>>((m, c) => ((m[f(c)] = (m[f(c)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
    return {
      total,
      resolvedPct: total ? Math.round((resolved / total) * 100) : 0,
      handedOff,
      avgLatency: lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : null,
      reasons: count((c) => c.record.customer_intent),
      langs: count((c) => c.record.language),
      followUp: calls.filter((c) => c.record.resolution_status !== "RESOLVED" || c.record.customer_sentiment === "NEGATIVE"),
    };
  }, [calls]);

  if (s.total === 0) return <p className="text-mist">The dashboard fills in after the first call.</p>;
  const max = Math.max(...s.reasons.map((r) => r[1]));
  const pretty = (x: string) => x.toLowerCase().replace(/_/g, " ");
  return (
    <div className="space-y-8">
      <p className="max-w-[60ch] text-lg leading-relaxed">
        Aria handled <b className="text-lilac">{s.total} call{s.total === 1 ? "" : "s"}</b> and resolved <b className="text-dew">{s.resolvedPct}%</b> on her own.{" "}
        {s.handedOff > 0 ? <>{s.handedOff} went to a team member. </> : <>None needed a team member. </>}
        {s.avgLatency != null && <>She replied in <b>{(s.avgLatency / 1000).toFixed(2)}s</b> on average.</>}
      </p>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="mb-3 font-semibold">Why customers called</h3>
          <div className="space-y-2.5">
            {s.reasons.map(([r, n]) => (
              <div key={r} className="grid grid-cols-[130px_1fr_24px] items-center gap-3 text-sm">
                <span className="capitalize text-pearl/80">{pretty(r)}</span>
                <div className="h-2.5 rounded-full bg-pearl/10"><div className="h-2.5 rounded-full bg-gradient-to-r from-lilac to-dew" style={{ width: `${(n / max) * 100}%` }} /></div>
                <span className="text-right tabular-nums text-mist">{n}</span>
              </div>
            ))}
          </div>
          <h3 className="mb-2 mt-6 font-semibold">Languages</h3>
          <p className="text-sm text-pearl/80">{s.langs.map(([l, n]) => `${l} ${n}`).join(", ")}</p>
        </div>
        <div>
          <h3 className="mb-3 font-semibold">Needs follow-up {s.followUp.length > 0 && <span className="text-peach">({s.followUp.length})</span>}</h3>
          {s.followUp.length === 0 ? (
            <p className="text-sm text-mist">Nothing waiting on the team.</p>
          ) : (
            <ul className="space-y-2">
              {s.followUp.map((c) => (
                <li key={c.record.call_id} className="rounded-2xl border border-peach/30 bg-peach/5 px-4 py-3 text-sm">
                  <span className="font-semibold">{c.record.call_id}</span> <span className="text-peach">{pretty(c.record.resolution_status)}</span>
                  <p className="mt-0.5 text-xs text-pearl/70">{c.record.call_summary}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
