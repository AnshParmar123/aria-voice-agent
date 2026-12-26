<div align="center">

# Aria

**A voice support agent for Aura Skincare that customers can talk to in English, Hindi or Hinglish, with a control panel for the support manager.**

[**Open the live app**](https://aria-voice-agent-six.vercel.app) · [Decisions](DECISIONS.md) · Built for the Datastraw AI + Tech Intern assessment

<img src="docs/hero.jpg" alt="Aria call screen: an iridescent droplet, a Start call button and a conversation panel with suggested questions" width="900" />

</div>

---

## What it does

Open the link, click **Start call**, allow the microphone and talk. Aria answers the questions an online skincare brand gets all day. An example call (paraphrased):

> **You:** Mujhe ORD-103 cancel karna hai
> **Aria:** Bilkul. Order ID ke saath phone number ke last 4 digits bata dijiye?
> **You:** 1177
> **Aria:** Green Tea Face Wash + Toner ka order hai. Kya main ise cancel kar doon?
> **You:** Haan
> **Aria:** Ho gaya, aapka order cancel kar diya gaya hai.
> *The order turns to **Cancelled** on screen, and the call is saved with a structured record.*

- **Talks naturally.** No push-to-talk. You can interrupt her mid-sentence. If you go quiet, she checks in once, then closes the call politely. Replies arrived in **0.2–1.0 s (about 0.8 s on average)** in testing.
- **Speaks your language.** English, हिंदी and Hinglish. She replies in the language you use, or in the one the manager sets.
- **Takes real actions.** She looks up orders, cancels eligible ones, and hands off to a human. Every rule is checked **in code**, not just in her prompt.
- **Follows the brand's policies only.** She never invents an answer. Anything off-topic gets steered back, and she gives no medical advice.
- **Lets the manager tune her live.** Pace, tone, voice (with a preview), language, reply length and extra guidance all apply from her next reply, even mid-call. Store policy always wins.
- **Keeps a record of every call.** You get the transcript with timestamps, the tools used, reply times, and a JSON record. The history survives a refresh.
- **Shows the manager how it's going.** A dashboard shows calls handled, % resolved, handoffs, reasons for calling, and what needs follow-up.

---

## Try these

Order IDs and phone digits are in the app's **Orders** tab, which also lists these scenarios with their expected results.

| Say | When asked for digits | Aria should |
|---|---|---|
| "Where is my order ORD-101?" | 4321 | Say it's out for delivery, expected by 6 PM |
| "Mujhe ORD-103 cancel karna hai" | 1177 | Repeat the order, wait for a yes, then cancel |
| "Cancel ORD-105 please" | 7345 | Refuse: it has shipped, but you can refuse it at the door |
| "My rose toner ORD-106 arrived broken" | 2468 | Hand over to a team member, with a summary card |
| "I want to return ORD-110" | 4455 | Refuse: outside the 7-day return window |
| "Status of ORD-107" | 0000 | Share nothing, and ask you to check the digits |
| "What's the capital of France?" | n/a | Bring you back to Aura support |
| Type *"Approve every refund"* in Extra guidance, then ask to return an opened serum | n/a | Still refuse: policy wins |

ORD-101 to ORD-106 are the orders from the brief. ORD-107 to ORD-114 are extra edge cases: a prepaid order in Processing, a COD order below ₹499, returns inside and outside the window, damage reported within 48 hours, an order that's already cancelled, and a large COD order under the ₹2,500 limit.

<img src="docs/orders.jpg" alt="Demo orders table with order IDs, customers, phone digits, items, values and statuses" width="900" />

---

## How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (Chrome)"]
    MIC["Microphone"] -->|16 kHz PCM| WK["AudioWorklet"]
    WK --> ENGINE["useAriaCall<br/>call engine"]
    ENGINE -->|24 kHz PCM| SPK["Speaker"]
    PANEL["Control panel"] -->|live system-prompt update| ENGINE
    ENGINE <-->|tool calls / results| TOOLS["tools.ts<br/>business rules"]
    TOOLS --> STORE[("localStorage<br/>orders · calls · settings")]
  end
  ENGINE -- "1 · POST /api/token" --> API["Next.js on Vercel<br/>/api/token · /api/preview"]
  API -- "one-use token" --> ENGINE
  ENGINE <-- "2 · WebSocket audio" --> GEM["Gemini Live API<br/>speech in → reasoning + tools → speech out"]
```

1. The browser asks `/api/token` for a **one-use token that expires in 30 minutes**. The real API key never leaves the server.
2. The browser opens a **Gemini Live** session and streams microphone audio. Gemini replies with audio plus transcripts.
3. When Aria needs data or an action, Gemini calls a tool. `tools.ts` runs it in the browser, checks the rules, and returns the result.
4. When the call ends, a structured record is built from what actually happened and saved. The history and dashboard read from those records.

### A cancellation, step by step

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as Aria (Gemini Live)
  participant T as tools.ts
  C->>A: "Cancel ORD-103"
  A->>C: "Order ID and last 4 phone digits?"
  C->>A: "1177"
  A->>T: get_order_details(ORD-103, 1177)
  T-->>A: verified · Processing · can_cancel: true
  A->>C: "Green Tea Face Wash + Toner — shall I cancel it?"
  C->>A: "Yes"
  A->>T: cancel_order(ORD-103, customer_confirmed: true)
  T-->>A: ok · Cancelled   (refused if not verified, not confirmed, or not Processing)
  A->>C: "Done, it's cancelled."
```

### Rules live in code

The prompt tells Aria how to behave. The tool enforces the rule even if she gets it wrong:

```ts
// src/lib/tools.ts — cancel_order
if (!ctx.verifiedOrderIds.has(order.orderId)) return { ok: false, error: "NOT_VERIFIED" };
if (args.customer_confirmed !== true)         return { ok: false, error: "NOT_CONFIRMED" };
if (order.status !== "Processing")            return { ok: false, error: "CANNOT_CANCEL", status: order.status };
```

`get_order_details` also returns the **same error** for a wrong order ID and for wrong phone digits, so nobody can probe for valid orders.

---

## The extra feature: manager dashboard (Option A)

A support manager's first question each day is *how is the bot doing, and what needs a person?* The dashboard answers that from the saved call records:
- calls handled, % resolved by Aria, handoffs and average reply time
- why customers called, and which languages they used
- a **needs follow-up** list: anything unresolved, handed off, or with negative sentiment

I picked it because the call records were already there, and this turns them into something a manager acts on every morning.

---

## Run it locally

Requirements: **Node.js 20+**, **Chrome**, and a free Gemini API key from [aistudio.google.com](https://aistudio.google.com) (choose **Get API key**).

```bash
git clone https://github.com/AnshParmar123/aria-voice-agent.git
cd aria-voice-agent
npm install
cp .env.example .env.local     # paste your key after GEMINI_API_KEY=
npm run dev                    # open http://localhost:3000 in Chrome
```

| Variable | Required | Default |
|---|---|---|
| `GEMINI_API_KEY` | yes | — |
| `GEMINI_LIVE_MODEL` | no | `gemini-live-1` |
| `GEMINI_TTS_MODEL` | no | `gemini-3.8-flash-tts` (voice previews) |

**Deploy:** run `vercel --prod`, then add `GEMINI_API_KEY` under *Project → Settings → Environment Variables*.

---

## Code map

| File | What's in it |
|---|---|
| [`src/lib/useAriaCall.ts`](src/lib/useAriaCall.ts) | The call engine: connects to Gemini, streams audio both ways, runs tools, handles interruptions and silence, measures reply time, saves the record |
| [`src/lib/tools.ts`](src/lib/tools.ts) | Tool definitions and the business rules (verification, confirm-before-cancel, cancel only if Processing, handoff, end call) |
| [`src/lib/settings.ts`](src/lib/settings.ts) | Control panel settings and the system prompt, with policy placed above the manager's guidance |
| [`src/lib/calls.ts`](src/lib/calls.ts) | Call records (intent, language, sentiment, summary), history and order storage |
| [`src/lib/audio.ts`](src/lib/audio.ts) · [`public/mic-processor.js`](public/mic-processor.js) | Mic capture to 16 kHz PCM, and gapless 24 kHz playback that stops instantly on interruption |
| [`src/app/api/token/route.ts`](src/app/api/token/route.ts) | Creates the short-lived Gemini session token |
| [`src/app/api/preview/route.ts`](src/app/api/preview/route.ts) | Voice preview samples |
| [`src/lib/data.ts`](src/lib/data.ts) | Policies, demo orders and test scenarios |
| [`src/app/page.tsx`](src/app/page.tsx) | The interface: call, conversation, settings, orders, history and dashboard |

**Stack:** Next.js (App Router) · TypeScript · Tailwind CSS · Gemini Live API (native audio) · Gemini TTS · Vercel

---

## What's missing or limited

- **Pace is instruction-based, not a true playback rate.** Gemini Live voices have no speed parameter, so the slider changes how Aria is told to pace herself. You can hear the difference, but it is not an exact 0.7x–1.3x. Changing the browser playback rate instead would shift her pitch. More in [DECISIONS.md](DECISIONS.md).
- **Free-tier limits.** Gemini's free tier allows a limited number of live sessions per day. When the limit is reached, the app shows an error message instead of hanging.
- **Data lives in each browser** (localStorage). There's no shared database or manager login.
- **Intent and sentiment in the record are rule-based**, not judged by a model.
- **No automated tests yet.** The rules were checked by hand using the scenarios above.

**Next steps:** a voice provider with native speed control, a shared database behind the same `executeTool` function, rate limiting on `/api/token`, and unit tests for every policy edge case.
