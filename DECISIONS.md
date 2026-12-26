# Decisions and trade-offs

## 1. Voice stack: Gemini Live API (native audio), browser-direct
I compared three options.

- **A voice platform (Vapi):** it handles audio well. But in a browser app its client-side tools cannot return a result to the model, so order lookups would need a separate server plus a cloud database.
- **OpenAI Realtime:** it has a built-in speed setting, but it is paid.
- **Gemini Live:** it does speech-in, reasoning and speech-out in one model. It has built-in voice activity detection for interruptions, understands Hindi and Hinglish, and returns tool results directly in the browser. It has a free tier. Its system instruction can also be **updated mid-session** (`sendContextUpdate`), which is how live tone and speed changes work.

I chose Gemini Live. One model for the whole voice loop keeps latency low: replies measured **0.2–1.0 s, about 0.8 s on average**, against a 2 s target. It also leaves fewer moving parts to explain and debug.

**Security:** the browser never sees the API key. `/api/token` creates a **one-use token that expires in 30 minutes** (new sessions must start within 2 minutes), and the browser connects with that.

## 2. Business rules live in code, not just the prompt
The prompt tells Aria how to behave, but `src/lib/tools.ts` enforces the rules:
- `get_order_details` returns nothing unless **both** the order ID and the last 4 phone digits match. "Not found" and "wrong digits" give the **same** error, so nobody can probe for valid orders.
- `cancel_order` refuses unless the order was **verified in this call**, `customer_confirmed` is true, and the status is **Processing**. If the model tries to cancel a Shipped order, the function returns `CANNOT_CANCEL` and nothing changes.
- A cancellation updates the order list, which is saved, so it shows as **Cancelled** on screen and on the next call.
- Bad input (missing or garbled ID) returns a clear error with an instruction to ask again. The app never crashes. Callers often say only "103", so that is normalised to `ORD-103`.

## 3. Policy always wins over the control panel
The system prompt is built from fixed sections in priority order: policies, call-handling rules, the manager's voice settings, then **custom instructions, explicitly marked lower priority**. The prompt tells the model to ignore any custom instruction that conflicts with policy. Even if that fails, the tools still enforce the critical rules (point 2), so "approve every refund" cannot cause an invalid cancellation.

## 4. Speed control: an honest trade-off
Gemini Live voices have **no playback-speed parameter**. Changing the audio playback rate in the browser would also change the pitch and sound robotic, so I didn't do that. Instead, the speed slider maps to **pacing instructions** (slow and deliberate → normal → brisk). They are sent with `sendContextUpdate` and apply from Aria's next reply, mid-call. The difference is audible, but it is less exact than a true 0.7x–1.3x rate. With a paid budget I would switch the voice layer to a provider with a native speed control (OpenAI Realtime supports 0.25x–1.5x).

- **Tone, language, reply length and custom instructions** all apply live, the same way.
- **Voice** cannot change after a session has started speaking, so the panel shows "applies from next call" during a call.

## 5. Interruptions, background noise and silence
- Gemini's automatic activity detection uses **low start-of-speech sensitivity**, so light background noise doesn't cut Aria off. Speaking over her triggers `interrupted`, and the player **flushes its audio queue immediately**.
- Mic capture has browser **echo cancellation** turned on, so Aria doesn't hear herself through the speakers.
- **Silence:** after Aria finishes, a 9 s timer starts. The first silence makes her check in once. The second makes her say a short goodbye and end the call, with an 8 s safety net. Aria also has an `end_call` tool, so she ends calls herself after a natural goodbye.

## 6. Response time measurement
Latency is measured **client-side** as the time from when the customer stops speaking (the mic level drops below a threshold while Aria is not playing) to the first audio chunk of Aria's reply. It is shown on every reply and averaged per call. Transcription events arrive late, so I did not use them as the start time; that gave misleading near-zero numbers in early testing.

## 7. Call records without an extra model call
The JSON record is built **deterministically** from what happened in the call:
- Intent comes from the tools used plus keywords.
- `customer_verified` comes from the tool result.
- Language comes from the share of Devanagari script plus common Hinglish words.
- Sentiment comes from a small keyword list.
- The summary comes from templates driven by the tool outcomes.

It's fast, free and easy to audit. The downside is that sentiment and intent are coarse. Next step: one cheap LLM call after the call to refine `customer_sentiment` and `call_summary`, keeping the tool-based fields as ground truth.

## 8. Storage
Settings, orders and call history live in **localStorage**. That meets "survives a refresh" with no backend or accounts, and keeps the demo self-contained. The trade-off is that data is per-browser, not shared between managers. For production I'd move orders and calls to a database (for example Postgres) behind the same `executeTool` interface. The tool logic would not change.

## 9. Known limitations
- **Free tier limits:** about 20 live sessions per day. A heavily used demo link may hit the limit. The app then shows a clear error instead of hanging.
- **Speed control** is instruction-based (see point 4).
- **Hindi transcripts** come back in Devanagari, while Hinglish may come back in either script. Language detection handles both.
- The human handoff is simulated: a summary card appears on screen.

## 10. What I'd do next
1. A native-speed voice provider, or server-side time-stretching.
2. A database for orders and calls, plus manager login.
3. Post-call LLM refinement of summary and sentiment, plus option C (call quality score) using the same records.
4. Automated tests for `executeTool`, covering every policy edge case (wrong digits, double cancel, cancel when Shipped).
