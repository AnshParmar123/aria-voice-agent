# Aria — AI voice support agent for Aura Skincare

A browser-based voice agent that answers customer calls for a mock skincare brand, plus a control panel that lets a support manager change how the agent speaks. Built for the Datastraw AI + Tech Intern assessment.

**Live demo:** https://aria-voice-agent-six.vercel.app  ·  **Code:** https://github.com/AnshParmar123/aria-voice-agent

## Try it in 30 seconds
1. Open the link and click **📞 Start Call**. Allow the microphone.
2. Talk to Aria in **English, Hindi or Hinglish**. For example:
   - "Where is my order ORD-101?" → she asks for the last 4 phone digits (`4321`)
   - "Mujhe ORD-103 cancel karna hai" → phone `1177` → she repeats the order and waits for a yes
   - "My rose toner arrived broken" → she hands you to a human, with a summary on screen
   - "Can I return an opened serum?" → she refuses, per policy
3. Interrupt her mid-sentence. Go quiet and she checks in once, then ends the call politely.
4. Change **speed** or **tone** during the call. It applies from her next reply.
5. Open **Call history** for the transcript, tools used and the structured JSON record. Open **Manager dashboard** for totals.

Sample orders and phone digits are listed in the **Orders** tab, with 12 ready-made test scenarios and their expected results. ORD-101 to ORD-106 are the brief's orders; ORD-107 to ORD-114 are extra edge cases (prepaid Processing, COD below ₹499, return inside/outside 7 days, damage within 48 h, already cancelled, large COD under the ₹2,500 limit). **Reset demo orders** restores them.

## Features
| Requirement | Where |
|---|---|
| Real-time voice, interruptions, silence check-in, EN/HI/Hinglish | `src/lib/useAriaCall.ts`, `src/lib/audio.ts` |
| Voice control panel (speed, tone, voice + preview, language, length, custom instructions), live mid-call, saved after refresh, reset | `src/app/page.tsx`, `src/lib/settings.ts` |
| Policy-only answers, no guessing, off-topic redirect, policy beats custom instructions | `buildSystemInstruction()` in `src/lib/settings.ts` |
| Tools: `get_order_details`, `cancel_order`, `transfer_to_human` (+ `end_call`). Rules enforced in code | `src/lib/tools.ts` |
| Call record (JSON), transcript with timestamps, history after refresh | `src/lib/calls.ts` |
| Status (Listening / Thinking / Speaking), live transcript, per-reply response time, clear errors | `src/app/page.tsx` |

## Make It Your Own — Option A: Manager dashboard
A support manager's first question each morning is "how is the bot doing, and what needs a human?" The dashboard answers that from the saved call records: calls handled, % resolved by Aria, handoffs, average reply time, top reasons for calling, languages, and a **needs follow-up** list (unresolved, handed off, or negative sentiment). I chose it because it turns the call records I was already storing into something a manager acts on every day.

## Tech stack
- **Next.js (App Router, TypeScript, Tailwind)**, deployed on **Vercel**
- **Gemini Live API** (`gemini-live-1`, native audio) over a WebSocket from the browser, using a **short-lived ephemeral token** from `/api/token`. The real API key never reaches the browser.
- **Gemini TTS** (`/api/preview`) for the voice preview buttons
- **localStorage** for settings, orders and call history

## Architecture
```
                 ┌──────────────────────── Browser (Chrome) ─────────────────────────┐
 Mic ──16kHz PCM─▶  AudioWorklet ──▶ useAriaCall ◀──── Control panel (settings)      │
                 │        ▲              │   ▲            saved in localStorage        │
 Speaker ◀24kHz──│  PcmPlayer            │   │ tool calls                              │
                 │                       │   ▼                                         │
                 │                       │  tools.ts  (verify, cancel only if         │
                 │                       │            Processing, handoff, end call)   │
                 │                       │      │  orders + call history → localStorage│
                 └───────────────────────┼──────┼─────────────────────────────────────┘
          1. POST /api/token             │      │
   ┌─────────────────────────┐           │ 2. WebSocket (ephemeral token)
   │ Next.js server (Vercel) │           ▼
   │  /api/token  (key here) │     Gemini Live API  — speech in → reasoning + tools → speech out
   │  /api/preview (TTS)     │
   └─────────────────────────┘
```
1. The browser asks `/api/token` for a one-use, short-lived token. The real API key stays on the server.
2. The browser opens a Gemini Live session with that token and streams mic audio to it.
3. Gemini replies with audio and transcripts. When it calls a tool, `tools.ts` runs it in the browser, enforces the rules in code, and sends the result back.
4. When the call ends, a structured record is built and saved, and the dashboard reads from those records.

## Run locally
Requirements: Node.js 20+, Chrome, and a free Gemini API key from [aistudio.google.com](https://aistudio.google.com).
```bash
git clone https://github.com/AnshParmar123/aria-voice-agent.git
cd aria-voice-agent
npm install
cp .env.example .env.local      # then paste your key after GEMINI_API_KEY=
npm run dev                     # open http://localhost:3000 in Chrome
```
Optional env vars: `GEMINI_LIVE_MODEL` (default `gemini-live-1`), `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-tts`).

**Deploy:** `vercel --prod`, then add `GEMINI_API_KEY` under Project → Settings → Environment Variables.

## What's missing or limited
- **Speed is instruction-based, not a true playback rate.** Gemini Live voices have no speed parameter, so the slider changes Aria's pacing instructions. You can hear the difference, but it is not an exact 0.7x–1.3x. See DECISIONS.md.
- **Free-tier limits:** Gemini's free tier allows a limited number of live sessions per day. If the limit is reached, the app shows a clear error instead of hanging.
- **Data is per browser** (localStorage). There is no shared database or manager login.
- **Sentiment and intent in the call record are rule-based**, not model-judged.
- There are no automated tests yet; the business rules were tested by hand with the scenarios in the Orders tab.

## Project structure
```
src/app/page.tsx            UI: call panel, control panel, test helper, history, dashboard
src/app/api/token/route.ts  Creates a one-use, 30-min Gemini Live token
src/app/api/preview/route.ts Voice preview samples
src/lib/useAriaCall.ts      Call engine: audio in/out, tools, interruptions, silence, latency, records
src/lib/tools.ts            Tool schemas + business rules (verification, cancel only if Processing)
src/lib/settings.ts         Control panel settings + system prompt builder
src/lib/calls.ts            Call records, language/sentiment/intent detection, persistence
src/lib/audio.ts            Mic capture (16 kHz PCM) and gapless playback (24 kHz PCM)
public/mic-processor.js     AudioWorklet that converts the mic to 16 kHz PCM
src/lib/data.ts             Mock orders and policies
```

See **DECISIONS.md** for the trade-offs and what I'd do next.
