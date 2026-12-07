// Cloud-Stimmen: derselbe Leo (gleiches Gehirn, gleicher Systemprompt), aber die Stimme kommt aus dem Netz.
// Schlüssel: eigener aus den Einstellungen zuerst, dazu die lokalen aus keys.local.js (nicht im Git).

// Referenz-Aufnahmen der beiden HD-Stimmen (Zyphra, Apache 2.0) zum Nachbilden der Stimme.
// Die Sprecher lesen darin einen englischen Satz – das ist die passende Abschrift.
const REF_TEXT = "Current state-of-the-art on-device TTS models sacrifice cloning quality, controllability and multilingual performance for the ability to operate in real time on weaker hardware.";
const REFS = {
  Wolfgang: "models/zonos/voices/German/Wolfgang_de_M_1.mp3",
  Liesel: "models/zonos/voices/German/Liesel_de_F_1.mp3",
};

// OpenRouter holt die Aufnahme selbst ab: dafür muss sie öffentlich erreichbar sein (auch beim Testen lokal)
const PUBLIC_BASE = /^(localhost|127\.|192\.168\.|tauri\.)/.test(location.hostname) ? "https://wrtcio3.github.io/voice/" : location.href;

// Leos feste Stimme: Fish Audio S3 Pro mit einer festen Stimme aus der Fish-Bibliothek (ohne feste Stimme
// würfelt Fish pro Satz neu – dann springt es zwischen Frau und Mann).
export const LEO_VOICE_ID = "e891954162584409bce5cf43aebd1726"; // "Bao DE2" aus der Fish-Bibliothek (vom Nutzer gewählt)
export const CLOUD_VOICES = [
  { id: "leo", group: "Leo", label: "Leo", note: "Fish Audio S3 Pro, feste Stimme", api: "openrouter", model: "fish-audio/s3-pro:free", voice: LEO_VOICE_ID, lang: "de", max: 1000 },
  // OpenRouter, gratis (Gratis-Konto: zusammen 50 Anfragen pro Tag)
  { id: "fish3-wolfgang", group: "OpenRouter · gratis", label: "Fish Audio S3 Pro · Wolfgang", note: "Sehr natürliches Deutsch, Stimme wie Leo HD", api: "openrouter", model: "fish-audio/s3-pro:free", ref: "Wolfgang", lang: "de", max: 400 },
  { id: "fish3-liesel", group: "OpenRouter · gratis", label: "Fish Audio S3 Pro · Liesel", note: "Weibliche Stimme, wie Liesel HD", api: "openrouter", model: "fish-audio/s3-pro:free", ref: "Liesel", lang: "de", max: 400 },
  { id: "fish3", group: "OpenRouter · gratis", label: "Fish Audio S3 Pro · eigene Stimme", note: "Standardstimme von Fish Audio", api: "openrouter", model: "fish-audio/s3-pro:free", lang: "de", max: 400 },
  { id: "fish21-wolfgang", group: "OpenRouter · gratis", label: "Fish Audio S2.1 Pro · Wolfgang", note: "Vorgängermodell zum Vergleich", api: "openrouter", model: "fish-audio/s2.1-pro-free:free", ref: "Wolfgang", lang: "de", max: 400 },
  // OpenRouter, kostet Guthaben
  { id: "gemini-puck", group: "OpenRouter · braucht Guthaben", label: "Google Gemini 2.5 Flash TTS · Puck", note: "Ausdrucksstark, kann Deutsch", api: "openrouter", model: "google/gemini-2.5-flash-tts", voice: "Puck", lang: "de", max: 600, instruct: true },
  { id: "gemini-kore", group: "OpenRouter · braucht Guthaben", label: "Google Gemini 2.5 Flash TTS · Kore", note: "Weibliche Stimme, kann Deutsch", api: "openrouter", model: "google/gemini-2.5-flash-tts", voice: "Kore", lang: "de", max: 600, instruct: true },
  // Groq (dein Groq-Schlüssel): Orpheus kann nur Englisch
  { id: "orpheus-troy", group: "Groq · nur Englisch", label: "Orpheus · Troy", note: "Leo spricht dann Englisch", api: "groq", model: "canopylabs/orpheus-v1-english", voice: "troy", lang: "en", max: 190 },
  { id: "orpheus-hannah", group: "Groq · nur Englisch", label: "Orpheus · Hannah", note: "Leo spricht dann Englisch", api: "groq", model: "canopylabs/orpheus-v1-english", voice: "hannah", lang: "en", max: 190 },
  { id: "orpheus-daniel", group: "Groq · nur Englisch", label: "Orpheus · Daniel", note: "Leo spricht dann Englisch", api: "groq", model: "canopylabs/orpheus-v1-english", voice: "daniel", lang: "en", max: 190 },
  // OpenAI (kostet Guthaben)
  { id: "oai-ash", group: "OpenAI · braucht Guthaben", label: "gpt-4o-mini-tts · Ash", note: "Stimme wie im ChatGPT-Umfeld, Deutsch", api: "openai", model: "gpt-4o-mini-tts", voice: "ash", lang: "de", max: 1000, instruct: true },
  { id: "oai-marin", group: "OpenAI · braucht Guthaben", label: "gpt-4o-mini-tts · Marin", note: "Weibliche Stimme, Deutsch", api: "openai", model: "gpt-4o-mini-tts", voice: "marin", lang: "de", max: 1000, instruct: true },
];
export const cloudVoice = (id) => CLOUD_VOICES.find((v) => v.id === id) || CLOUD_VOICES[0];
export const API_NAMES = { openrouter: "OpenRouter", groq: "Groq", openai: "OpenAI" };

// Stimmungs-Wort aus Leos Antwort → Regieanweisung
const EN_TAG = { froh: "cheerful", begeistert: "excited", ruhig: "warm", mitfühlend: "warm", überrascht: "surprised", nachdenklich: "thoughtful", verwirrt: "confused", flüsternd: "whisper" };
const DE_HOW = { froh: "fröhlich", begeistert: "begeistert und lebhaft", ruhig: "ruhig und entspannt", mitfühlend: "warm und mitfühlend", überrascht: "überrascht", nachdenklich: "nachdenklich, mit kleinen Denkpausen", verwirrt: "etwas verwirrt", flüsternd: "flüsternd" };

const FISH_MOOD = { neutral: "[relaxed, conversational]", froh: "[happy]", begeistert: "[excited]", ruhig: "[calm]", mitfühlend: "[sympathetic]", überrascht: "[surprised]", nachdenklich: "[thoughtful]", verwirrt: "[confused]", flüsternd: "[whispering]" };
const keyCool = new Map(); // Schlüssel → gesperrt bis (Zeitstempel)
export async function cloudSpeak(v, text, { keys, mood, speed = 1, signal }) {
  let url, key, body;
  if (v.api === "openrouter") {
    url = "https://openrouter.ai/api/v1/audio/speech";
    key = keys.openrouter;
    body = { model: v.model, input: text, response_format: "mp3" };
    if (v.voice) body.voice = v.voice;
    if (v.ref) body.input_references = [
      { type: "input_audio", input_audio: { url: new URL(REFS[v.ref], PUBLIC_BASE).href } },
      { type: "text", text: REF_TEXT },
    ];
    // Fish Audio versteht Regieanweisungen in eckigen Klammern am Satzanfang: Stimmung → Tonfall
    if (/^fish-audio\//.test(v.model) && FISH_MOOD[mood]) body.input = `${FISH_MOOD[mood]} ${text}`;
    if (v.instruct) body.instructions = `Sprich natürliches, lockeres Deutsch wie ein guter Freund am Telefon${DE_HOW[mood] ? `, ${DE_HOW[mood]}` : ""}.`;
  } else if (v.api === "groq") {
    url = "https://api.groq.com/openai/v1/audio/speech";
    key = keys.groq;
    body = { model: v.model, input: (EN_TAG[mood] ? `[${EN_TAG[mood]}] ` : "") + text, voice: v.voice, response_format: "wav" };
  } else {
    url = "https://api.openai.com/v1/audio/speech";
    key = keys.openai;
    body = { model: v.model, input: text, voice: v.voice, response_format: "mp3", speed: Math.max(0.8, Math.min(1.4, speed)),
      instructions: `Sprich natürliches, lockeres Deutsch wie ein guter Freund am Telefon, lebendig und mit natürlicher Satzmelodie${DE_HOW[mood] ? `, ${DE_HOW[mood]}` : ""}.` };
  }
  // Mehrere Schlüssel: ist einer leer, am Limit oder ungültig, geht derselbe Satz sofort mit dem nächsten raus
  const list = [].concat(key || []).filter(Boolean);
  if (!list.length) throw new Error(`Für diese Stimme fehlt der ${API_NAMES[v.api]}-Schlüssel (Einstellungen → Cloud-Stimmen).`);
  const now = Date.now();
  const order = [...list.filter((k) => (keyCool.get(k) || 0) <= now), ...list.filter((k) => (keyCool.get(k) || 0) > now)];
  let res;
  for (const [i, k] of order.entries()) {
    const headers = { Authorization: `Bearer ${k}`, "Content-Type": "application/json" };
    if (v.api === "openrouter") { headers["HTTP-Referer"] = location.origin; headers["X-Title"] = "Leo"; }
    res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
    if (res.ok || ![401, 402, 403, 429].includes(res.status) || i === order.length - 1) break;
    keyCool.set(k, Date.now() + (res.status === 429 ? 60e3 : 3600e3));
    console.log(`${API_NAMES[v.api]}-Schlüssel ${list.indexOf(k) + 1}/${list.length}: Fehler ${res.status} – nächster`);
  }
  if (!res.ok) {
    let msg = "", code = "";
    try { const j = await res.json(); msg = j.error?.message || ""; code = j.error?.code || ""; } catch {}
    throw new Error(cloudError(v, res.status, msg, code));
  }
  return res.arrayBuffer();
}

function cloudError(v, status, msg, code) {
  const who = API_NAMES[v.api];
  if (code === "model_terms_required") return "Groq: Orpheus einmal freischalten – auf console.groq.com im Playground das Modell öffnen und die Nutzungsbedingungen bestätigen.";
  if (status === 401) return `${who}: Schlüssel ungültig.`;
  // Gratis-Stimme leer (OpenRouter meldet das je nach Lage als 402 oder 429): App weicht dann auf eine kostenlose Stimme aus
  if (v.model?.endsWith(":free") && (status === 402 || status === 429 || /credit|quota|insufficient|limit/i.test(msg))) return "LIMIT: Gratis-Kontingent der Stimme für heute aufgebraucht.";
  if (status === 402 || /credit|quota|insufficient/i.test(msg)) return `${who}: kein Guthaben für diese Stimme.`;
  if (status === 429) return v.model?.endsWith(":free") ? "LIMIT: Gratis-Kontingent der Stimme für heute aufgebraucht (50 Anfragen)." : `${who}: Limit kurz erreicht, gleich nochmal.`;
  return `${who}-Stimme: Fehler ${status}${msg ? ` – ${msg.slice(0, 140)}` : ""}`;
}
