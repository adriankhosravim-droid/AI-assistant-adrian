import http from "node:http";
import { readFile } from "node:fs/promises";

const { GEMINI_API_KEY, APP_PASSWORD, GEMINI_MODEL = "gemini-3.5-flash-lite", PORT = 3000 } = process.env;

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function chat(req, res) {
  if (!GEMINI_API_KEY || !APP_PASSWORD) return send(res, 500, { error: "Set GEMINI_API_KEY and APP_PASSWORD on Render." });
  if (req.headers["x-app-password"] !== encodeURIComponent(APP_PASSWORD)) return send(res, 401, { error: "Wrong password." });

  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) return send(res, 413, { error: "Conversation is too long. Start a new one." });
  }
  const { messages } = JSON.parse(raw);
  const contents = messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.text) }] }));

  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: "You are Nexus, a helpful personal assistant. You cannot yet access email, calendar, files or the web. Say so if asked." }] },
      contents
    })
  });
  const data = await r.json();
  if (!r.ok) return send(res, 502, { error: data.error?.message || "Gemini request failed." });
  const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("");
  send(res, 200, { reply });
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/chat") return await chat(req, res);
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      return send(res, 200, await readFile(new URL("./index.html", import.meta.url)), "text/html");
    }
    send(res, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    send(res, 500, { error: "Server error." });
  }
}).listen(PORT, () => console.log("Nexus running on port " + PORT));
