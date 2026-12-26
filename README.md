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

## Run locally
```bash
npm install
echo "GEMINI_API_KEY=your_key_here" > .env.local   # free key from aistudio.google.com
npm run dev   # open http://localhost:3000
```
Optional env vars: `GEMINI_LIVE_MODEL` (default `gemini-live-1`), `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-tts`).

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
