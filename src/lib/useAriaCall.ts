"use client";
// The call engine: connects the browser to Gemini Live, streams audio both ways,
// runs tools, handles interruptions/silence, and produces the call record.

import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality, StartSensitivity, EndSensitivity, type LiveServerMessage, type Session } from "@google/genai";
import { MicCapture, PcmPlayer } from "./audio";
import { TOOL_DECLARATIONS, executeTool, type Handoff, type ToolContext } from "./tools";
import { buildSystemInstruction, type VoiceSettings } from "./settings";
import { buildRecord, loadCalls, nextCallId, saveCalls, saveOrders, type StoredCall, type ToolEvent, type TranscriptLine } from "./calls";
import type { Order } from "./data";

export type CallStatus = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "ending";

const SILENCE_MS = 9000; // how long the customer can stay quiet before Aria checks in

export function useAriaCall(opts: {
  settings: VoiceSettings;
  orders: Order[];
  setOrders: (o: Order[]) => void;
  onCallSaved: (c: StoredCall) => void;
}) {
  const { settings, orders, setOrders, onCallSaved } = opts;
  const [status, setStatus] = useState<CallStatus>("idle");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  // Refs hold live values that callbacks need without re-rendering.
  const session = useRef<Session | null>(null);
  const mic = useRef<MicCapture | null>(null);
  const player = useRef<PcmPlayer | null>(null);
  const lines = useRef<TranscriptLine[]>([]);
  const tools = useRef<ToolEvent[]>([]);
  const handoffRef = useRef<Handoff | null>(null);
  const settingsRef = useRef(settings);
  const callSettings = useRef(settings); // voice used for this call
  const startedAt = useRef("");
  const lastVoiceAt = useRef(0); // last time the mic heard the customer speaking (client-side)
  const turnDoneAt = useRef(0); // when Aria's previous turn finished
  const awaitingFirstAudio = useRef(false);
  const lastSentInstruction = useRef("");
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceStrikes = useRef(0);
  const endAfterSpeaking = useRef(false);
  const ending = useRef(false);
  const toolCtx = useRef<ToolContext | null>(null);
  const pendingLatency = useRef<number | null>(null);
  const endRef = useRef<(() => void) | null>(null);

  const pushLines = () => setTranscript([...lines.current]);

  const appendText = (role: TranscriptLine["role"], text: string, latencyMs?: number) => {
    const last = lines.current[lines.current.length - 1];
    if (last && last.role === role && !last.text.endsWith("\u0000")) {
      last.text += text;
    } else {
      lines.current.push({ role, text, at: new Date().toISOString(), latencyMs });
    }
    pushLines();
  };

  // Mark the current line as finished so the next text starts a new line.
  const closeLine = () => {
    const last = lines.current[lines.current.length - 1];
    if (last && !last.text.endsWith("\u0000")) last.text = last.text.trim() + "\u0000";
  };

  const clearSilence = () => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    silenceTimer.current = null;
  };

  const armSilence = useCallback(() => {
    clearSilence();
    silenceTimer.current = setTimeout(() => {
      const s = session.current;
      if (!s || ending.current) return;
      silenceStrikes.current += 1;
      const text =
        silenceStrikes.current === 1
          ? "[The customer has been silent. Check in once, briefly, in their language: ask if they are still there.]"
          : "[The customer is still silent. Say a short, polite goodbye in one sentence. The call will then end.]";
      if (silenceStrikes.current >= 2) {
        endAfterSpeaking.current = true;
        setTimeout(() => endRef.current?.(), 8000); // safety net if no goodbye audio arrives
      }
      lines.current.push({ role: "system", text: silenceStrikes.current === 1 ? "No reply for a few seconds, so Aria checked in" : "Still no reply, so Aria is closing the call", at: new Date().toISOString() });
      pushLines();
      s.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
      setStatus("thinking");
    }, SILENCE_MS);
  }, []);

  const end = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    setStatus("ending");
    clearSilence();
    mic.current?.stop();
    try {
      session.current?.close();
    } catch {}
    session.current = null;
    player.current?.close();
    player.current = null;

    const transcriptClean = lines.current
      .map((l) => ({ ...l, text: l.text.replace(/\u0000/g, "").trim() }))
      .filter((l) => l.text);
    const calls = loadCalls();
    const record = buildRecord({
      callId: nextCallId(calls),
      transcript: transcriptClean,
      toolEvents: tools.current,
      handoff: handoffRef.current,
      settings: settingsRef.current,
    });
    const lat = transcriptClean.filter((l) => l.latencyMs != null).map((l) => l.latencyMs!);
    const stored: StoredCall = {
      record,
      startedAt: startedAt.current,
      endedAt: new Date().toISOString(),
      transcript: transcriptClean,
      toolEvents: tools.current,
      handoff: handoffRef.current,
      avgLatencyMs: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
    };
    if (transcriptClean.length > 0) {
      saveCalls([stored, ...calls]);
      onCallSaved(stored);
    }
    setStatus("idle");
  }, [onCallSaved]);

  endRef.current = end;

  const handleMessage = useCallback(
    (msg: LiveServerMessage) => {
      const sc = msg.serverContent;

      if (sc?.interrupted) {
        // Customer talked over Aria: stop her immediately and listen.
        player.current?.flush();
        closeLine();
        setStatus("listening");
      }

      if (sc?.inputTranscription?.text) {
        clearSilence();
        silenceStrikes.current = 0;
        appendText("customer", sc.inputTranscription.text);
        setStatus("thinking");
      }

      const parts = sc?.modelTurn?.parts || [];
      for (const p of parts) {
        if (p.inlineData?.data) {
          clearSilence();
          if (awaitingFirstAudio.current) {
            awaitingFirstAudio.current = false;
            // Response time = customer stopped speaking (mic went quiet) -> Aria's first audio.
            if (lastVoiceAt.current > turnDoneAt.current) {
              const latency = Math.round(performance.now() - lastVoiceAt.current);
              const last = lines.current[lines.current.length - 1];
              if (last && last.role === "aria" && !last.text.endsWith("\u0000")) last.latencyMs = latency;
              else {
                closeLine();
                lines.current.push({ role: "aria", text: "", at: new Date().toISOString(), latencyMs: latency });
              }
              pendingLatency.current = latency;
            }
          }
          player.current?.play(p.inlineData.data);
          setStatus("speaking");
        }
      }

      if (sc?.outputTranscription?.text) {
        appendText("aria", sc.outputTranscription.text);
        const last = lines.current[lines.current.length - 1];
        if (pendingLatency.current != null && last.latencyMs == null) last.latencyMs = pendingLatency.current;
        pendingLatency.current = null;
      }

      if (sc?.turnComplete) {
        closeLine();
        pushLines();
        turnDoneAt.current = performance.now();
        awaitingFirstAudio.current = true;
      }

      if (msg.toolCall?.functionCalls?.length) {
        const ctx = toolCtx.current!;
        const responses = msg.toolCall.functionCalls.map((fc) => {
          const args = (fc.args || {}) as Record<string, unknown>;
          let result: Record<string, unknown>;
          try {
            result = executeTool(fc.name || "", args, ctx);
          } catch (e) {
            result = { ok: false, error: "TOOL_CRASHED", detail: String(e) };
          }
          const ev: ToolEvent = { name: fc.name || "?", args, result, at: new Date().toISOString() };
          tools.current = [...tools.current, ev];
          setToolEvents(tools.current);
          // Put the tool line before Aria's in-progress sentence so it doesn't split her reply.
          const toolLine: TranscriptLine = { role: "system", text: `${ev.name} → ${result.ok ? "ok" : String(result.error)}`, at: ev.at, tool: { name: ev.name, args, result } };
          const last = lines.current[lines.current.length - 1];
          if (last && last.role === "aria" && !last.text.endsWith("\u0000")) lines.current.splice(lines.current.length - 1, 0, toolLine);
          else lines.current.push(toolLine);
          pushLines();
          return { id: fc.id, name: fc.name, response: result };
        });
        session.current?.sendToolResponse({ functionResponses: responses });
        setStatus("thinking");
      }
    },
    []
  );

  const start = useCallback(async () => {
    if (session.current) return;
    setError(null);
    setHandoff(null);
    setToolEvents([]);
    setTranscript([]);
    lines.current = [];
    tools.current = [];
    handoffRef.current = null;
    silenceStrikes.current = 0;
    endAfterSpeaking.current = false;
    ending.current = false;
    awaitingFirstAudio.current = false;
    lastVoiceAt.current = 0;
    turnDoneAt.current = 0;
    lastSentInstruction.current = buildSystemInstruction(settingsRef.current);
    callSettings.current = settingsRef.current;
    startedAt.current = new Date().toISOString();
    setStatus("connecting");

    // 1) Microphone permission first, so a blocked mic gives a clear message.
    mic.current = new MicCapture();
    player.current = new PcmPlayer();
    await player.current.resume();

    toolCtx.current = {
      orders,
      verifiedOrderIds: new Set(),
      onOrdersChanged: (o) => {
        saveOrders(o);
        setOrders(o);
      },
      onHandoff: (h) => {
        handoffRef.current = h;
        setHandoff(h);
        endAfterSpeaking.current = true;
      },
      onEndCall: () => {
        endAfterSpeaking.current = true;
        if (!player.current?.isPlaying) setTimeout(() => endRef.current?.(), 600);
      },
    };

    player.current.onIdle = () => {
      if (ending.current) return;
      if (endAfterSpeaking.current) {
        setTimeout(() => end(), 400);
        return;
      }
      setStatus("listening");
      armSilence();
    };

    try {
      // 2) Short-lived token from our server (the API key stays on the server).
      const res = await fetch("/api/token", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.token) throw new Error(data.error || "Voice service unavailable.");

      const ai = new GoogleGenAI({ apiKey: data.token, httpOptions: { apiVersion: "v1alpha" } });
      const s = await ai.live.connect({
        model: data.model,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: callSettings.current.voice } } },
          systemInstruction: buildSystemInstruction(settingsRef.current),
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          realtimeInputConfig: {
            automaticActivityDetection: {
              // Low start sensitivity: light background noise should not cut Aria off.
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
              silenceDurationMs: 600,
            },
          },
        },
        callbacks: {
          onopen: () => {},
          onmessage: handleMessage,
          onerror: (e: ErrorEvent) => setError(`Voice connection error: ${e.message || "unknown"}`),
          onclose: (e: CloseEvent) => {
            if (!ending.current) {
              if (e.code !== 1000) setError(`Voice service closed the call (${e.code}${e.reason ? ": " + e.reason : ""}).`);
              end();
            }
          },
        },
      });
      session.current = s;

      await mic.current.start((b64, level) => {
        setMicLevel(level);
        // Track when the customer is actually talking (ignore while Aria's audio plays).
        if (level > 0.015 && !player.current?.isPlaying) lastVoiceAt.current = performance.now();
        session.current?.sendRealtimeInput({ audio: { data: b64, mimeType: "audio/pcm;rate=16000" } });
      });

      // 3) Ask Aria to greet the caller.
      s.sendClientContent({
        turns: [{ role: "user", parts: [{ text: "[Call connected. Greet the caller as Aria from Aura Skincare in one short sentence and ask how you can help.]" }] }],
        turnComplete: true,
      });
      setStatus("thinking");
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === "NotAllowedError"
          ? "Microphone is blocked. Allow microphone access in your browser's address bar, then start the call again."
          : err.name === "NotFoundError"
            ? "No microphone found. Connect a microphone and try again."
            : err.message || "Could not start the call.";
      setError(msg);
      ending.current = true;
      mic.current?.stop();
      try {
        session.current?.close();
      } catch {}
      session.current = null;
      player.current?.close();
      player.current = null;
      setStatus("idle");
    }
  }, [orders, setOrders, handleMessage, armSilence, end]);

  // Live settings: when the manager changes tone/speed/length/language/instructions mid-call,
  // send the new system instruction so Aria follows it from her next reply.
  useEffect(() => {
    settingsRef.current = settings;
    const instruction = buildSystemInstruction(settings);
    if (session.current && !ending.current && instruction !== lastSentInstruction.current) {
      lastSentInstruction.current = instruction;
      try {
        session.current.sendContextUpdate({ systemInstruction: instruction });
        lines.current.push({ role: "system", text: `Settings applied live: ${settings.speed.toFixed(2)}x, ${settings.tone.toLowerCase()}, ${settings.replyLength.toLowerCase()} replies`, at: new Date().toISOString() });
        pushLines();
      } catch {}
    }
  }, [settings]);

  // Keep the tool context's order list in sync (e.g. after "Reset demo data").
  useEffect(() => {
    if (toolCtx.current) toolCtx.current.orders = orders;
  }, [orders]);

  useEffect(() => () => {
    ending.current = true;
    mic.current?.stop();
    try {
      session.current?.close();
    } catch {}
    player.current?.close();
  }, []);

  const cleanTranscript = transcript.map((l) => ({ ...l, text: l.text.replace(/\u0000/g, "") }));

  return {
    status,
    transcript: cleanTranscript,
    toolEvents,
    handoff,
    error,
    micLevel,
    callVoice: callSettings.current.voice,
    start,
    end,
  };
}
