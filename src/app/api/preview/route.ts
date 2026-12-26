// Generates a short voice sample for the control panel's "Preview" buttons (Gemini TTS, REST).

const TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const ALLOWED = new Set(["Kore", "Aoede", "Leda"]);

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return Response.json({ error: "Server is missing GEMINI_API_KEY." }, { status: 500 });
  const { voice } = await req.json().catch(() => ({ voice: "" }));
  if (!ALLOWED.has(voice)) return Response.json({ error: "Unknown voice." }, { status: 400 });

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Say warmly: Hi, I'm Aria from Aura Skincare. How can I help you today?" }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
    const data = json?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data?: string } }) => p.inlineData?.data)?.inlineData?.data;
    if (!data) throw new Error("No audio returned.");
    return Response.json({ audio: data }); // base64, 24 kHz 16-bit mono PCM
  } catch (e) {
    return Response.json({ error: `Preview unavailable: ${e instanceof Error ? e.message : e}` }, { status: 502 });
  }
}
