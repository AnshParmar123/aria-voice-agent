# DECISIONS

## Who uses this
Two people. A **customer** of Aura Skincare who wants a quick, correct answer about an order in English, Hindi or Hinglish, without logging in. And the **support manager**, who sets how Aria sounds (pace, tone, voice, language, length, offers) and checks what happened on each call in the history and dashboard.

## Three choices I made, and what I rejected

**1. Gemini Live as the whole voice loop, connected straight from the browser.**
- I rejected **Vapi**. Its browser-side tools can't send a result back to the model, so an order lookup would have needed an extra server and a cloud database.
- I rejected **OpenAI Realtime**. It has a real speed setting, but it is paid.
- Gemini Live gives speech in, reasoning, tools and speech out in one model, on a free tier. Replies came back in about 0.8 s on average in testing.
- The cost: Gemini has **no native speed control**. My slider changes Aria's pacing instructions instead. It's audible but not an exact rate, and it's my weakest requirement.
- The API key stays on the server. The browser only gets a one-use token that expires in 30 minutes.

**2. Business rules live in code, not only in the prompt.**
- `cancel_order` refuses unless the order was verified in this call, the customer confirmed, and the status is Processing.
- `get_order_details` shares nothing unless the order ID and the last four phone digits match. A wrong ID and wrong digits get the same error, so nobody can probe for orders.
- I rejected relying on the prompt alone, because a prompt can be talked around. Custom instructions like "approve every refund" can change the wording, never the rule.

**3. Storage in the browser, and call records built from what actually happened.**
- I rejected adding a database for a demo. localStorage meets "survives a refresh" with no setup for the evaluator.
- The JSON record comes from the tool results (verified, cancelled, handed off) plus simple language and sentiment rules. I rejected a second AI call to summarise each call: it adds cost and delay, and it can make things up.

## One thing the AI got wrong, and how I caught it
The first version measured response time from the moment a **transcript** of my speech arrived. On my first test call the screen showed replies in **0.01 s**, which is impossible. I worked out that transcripts arrive late, often at the same time as Aria's audio. So I changed the measurement to start when the **microphone goes quiet**, which gave realistic numbers of 0.2–1.0 s.

The same test call caught two more problems:
- Saying just "101" was rejected instead of being read as ORD-101.
- Aria said goodbye but never ended the call, so it wasn't saved. I added an `end_call` tool and a safety timeout.

## What breaks first with 50 calls at once
**The Gemini free tier.** It allows only a few concurrent live sessions and a limited number per day, so most of the 50 callers would get a "voice service unavailable" error. That error shows clearly; the app doesn't hang. After that:
- My `/api/token` route has no rate limiting, so one person could use up the quota.
- Orders live in each caller's browser, so one caller's cancellation isn't visible to another.

**Fix:** a paid tier, rate limiting on `/api/token`, and moving orders and calls into a shared database behind the same `executeTool` function.
