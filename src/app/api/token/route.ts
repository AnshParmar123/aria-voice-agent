// Creates a short-lived Gemini Live token so the real API key never reaches the browser.
import { GoogleGenAI } from "@google/genai";


const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-live-1";

export async function POST() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "Server is missing GEMINI_API_KEY. Add it to .env.local (or Vercel env vars)." }, { status: 500 });
  }
  try {
    const client = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1alpha" } });
    const now = Date.now();
    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        httpOptions: { apiVersion: "v1alpha" },
      },
    });
    return Response.json({ token: token.name, model: LIVE_MODEL });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `Could not create a voice session token: ${msg}` }, { status: 502 });
  }
}
