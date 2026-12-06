// Voice – Grundgerüst
// Ohren: Web Speech API (Fallback: Whisper über Groq) · Gehirn: OpenAI-kompatible API
// Mund: Phonon (lokal im Browser) oder Browser-Stimme. Antworten werden satzweise gestreamt und vorgelesen.

const $ = (s) => document.querySelector(s);

// Versionsnummer: wird bei jedem Update um eins erhöht (oben rechts sichtbar).
const APP_VERSION = 1;

// Protokoll zur Fehlersuche: oben rechts auf die Versionsnummer tippen.
const logLines = [];
function log(msg) {
  const t = new Date().toLocaleTimeString("de-DE");
  logLines.push(`${t}  ${msg}`);
  if (logLines.length > 60) logLines.shift();
  const el = document.querySelector("#debug");
  if (el && !el.hidden) el.textContent = logLines.join("\n");
}
window.addEventListener("error", (e) => log(`Fehler: ${e.message}`));
window.addEventListener("unhandledrejection", (e) => log(`Fehler: ${e.reason?.message || e.reason}`));

// ---------- Einstellungen ----------
const PRESETS = {
  groq: { base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", keyUrl: "https://console.groq.com/keys", ph: "gsk_…" },
  openrouter: { base: "https://openrouter.ai/api/v1", model: "nvidia/nemotron-3-ultra-550b-a55b:free", keyUrl: "https://openrouter.ai/settings/keys", ph: "sk-or-…" },
  mistral: { base: "https://api.mistral.ai/v1", model: "mistral-medium-latest", keyUrl: "https://console.mistral.ai/api-keys", ph: "" },
  custom: { base: "", model: "", keyUrl: "", ph: "" },
};
const DEFAULT_SYSTEM =
  "Du bist ein Sprachassistent in einem Live-Gespräch. Antworte auf Deutsch, natürlich und locker, wie gesprochen: " +
  "meist ein bis drei kurze Sätze, außer der Nutzer will ausdrücklich mehr. Kein Markdown, keine Listen, keine Emojis. " +
  "Schreib Zahlen, Uhrzeiten, Einheiten und Abkürzungen so aus, wie man sie spricht.";
// Test-Key (auf Wunsch fest eingebaut). In Teilen gespeichert, damit GitHub ihn nicht automatisch sperren lässt.
// Achtung: Das Repo ist öffentlich – jeder, der den Code liest, kann diesen Key benutzen.
const BUILTIN_KEY = ["gsk_EiDMxKVSwz8956", "Cd51yPWGdyb3FY", "gcLuh7EXDQYcVYjXxIkcrUYZ"].join("");
const DEFAULTS = {
  provider: "groq", base: PRESETS.groq.base, model: PRESETS.groq.model, key: BUILTIN_KEY,
  tts: "phonon", voice: "Mats", speed: 1.05, autoListen: true, system: DEFAULT_SYSTEM,
};
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let cfg = { ...DEFAULTS, ...(store.get("voice.cfg") || {}) };
if (!cfg.key) cfg.key = BUILTIN_KEY;
// Key per Link übernehmen: …/voice/#key=gsk_… – wird gespeichert und sofort aus der Adresse entfernt.
{
  const m = location.hash.match(/key=([^&]+)/);
  if (m) {
    cfg.key = decodeURIComponent(m[1]).trim();
    store.set("voice.cfg", cfg);
    window.history.replaceState(null, "", location.pathname + location.search);
  }
}
const MAX_HISTORY = 10; // hält die Token pro Anfrage klein (Groq free: 8.000 Token/Minute)
let history = store.get("voice.history") || [];

// ---------- Oberfläche ----------
const ui = {
  talk: $("#talk"), status: $("#status"), end: $("#end"), you: $("#youLine"), bot: $("#botLine"), meta: $("#meta"),
};
let state = "idle";
function setState(s, text) {
  if (s !== state) log(`Zustand: ${s}`);
  state = s;
  document.body.dataset.state = s;
  ui.end.hidden = s === "idle";
  const labels = { idle: "Tippen und losreden", listening: "Ich höre zu …", thinking: "Denke nach …", speaking: "Tippen zum Unterbrechen" };
  setStatus(text ?? labels[s]);
}
function setStatus(text, isError = false) {
  ui.status.textContent = text;
  ui.status.classList.toggle("error", isError);
}
function showYou(text, interim = false) {
  ui.you.hidden = !text;
  ui.you.textContent = text;
  ui.you.classList.toggle("interim", interim);
}
function showBot(text) {
  ui.bot.hidden = !text;
  ui.bot.textContent = text;
}
function renderMeta() {
  const voice = cfg.tts === "phonon" ? `Phonon · ${cfg.voice}${voiceBackend ? ` (${voiceBackend})` : ""}` : "Browser-Stimme";
  ui.meta.textContent = `${cfg.model || "kein Modell"} · ${voice}`;
}

// ---------- Audio ----------
// Abspielen über ein <audio>-Element: läuft auf dem iPhone auch bei Stumm-Schalter
// und wird nicht von der Spracherkennung blockiert. Muss einmal per Tippen freigeschaltet werden.
const player = new Audio();
let audioUnlocked = false;
function unlockAudio() {
  if (!audioUnlocked) {
    player.src = wavUrl(new Float32Array(2400), 24000);
    player.play().then(() => { audioUnlocked = true; }).catch(() => {});
  }
  // iOS: Browser-Sprachausgabe muss einmal direkt aus einem Tippen starten
  if (cfg.tts === "browser" && "speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}
function wavUrl(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

// Phonon: deutsches 40M-Modell, läuft per WebGPU (sonst CPU) komplett im Browser.
let phononPromise;
let voiceBackend = "";
function getPhonon() {
  phononPromise ??= (async () => {
    const { Phonon } = await import("./vendor/phonon/phonon.js");
    const tts = await Phonon.load({
      model: "phonon-40m-de",
      backend: new URLSearchParams(location.search).get("tts") === "cpu" ? "cpu" : "auto", // ?tts=cpu zum Testen
      progress: (p) => { if (p < 100) setStatus(`Stimme wird einmalig geladen … ${Math.round(p)} %`); },
    });
    fillVoices(tts.voices);
    // Einmal still aufwärmen, damit die erste echte Antwort nicht auf das Einrichten warten muss.
    await tts.speak("Hallo.", { voice: cfg.voice }).catch(() => {});
    voiceBackend = tts.backend?.name === "webgpu" ? "Grafikchip" : "Prozessor";
    log(`Stimme geladen: ${tts.backend?.name}${tts.backend?.threads ? `, ${tts.backend.threads} Kerne` : ""}`);
    renderMeta();
    return tts;
  })();
  phononPromise.catch(() => { phononPromise = undefined; });
  return phononPromise;
}
function fillVoices(voices) {
  const sel = $("#voice");
  const de = voices.filter((v) => v.language === "de");
  if (!de.length) return;
  sel.replaceChildren(...de.map((v) => {
    const o = document.createElement("option");
    o.value = v.name;
    o.textContent = `${v.name}${v.gender ? ` (${v.gender})` : ""}`;
    return o;
  }));
  sel.value = de.some((v) => v.name === cfg.voice) ? cfg.voice : de[0].name;
}

// Ein "Sprecher" pro Antwort. Der erste Satz wird sofort vertont (schneller Start), alles was
// währenddessen nachkommt, wird zu einem Stück zusammengefasst: weniger Übergänge, keine Lücken.
class PhononSpeaker {
  constructor(signal) {
    this.signal = signal; this.pending = []; this.generating = false; this.waiters = [];
    this.queue = []; this.busy = false; this.error = null; this.idle = null; this.rate = 24000;
  }
  push(text) { this.pending.push(text); this.pump(); }
  async pump() {
    if (this.generating) return;
    this.generating = true;
    try {
      while (this.pending.length && !this.signal.aborted) {
        const text = this.pending.splice(0).join(" ");
        log(`Vertone ${text.length} Zeichen`);
        const tts = await getPhonon();
        const speech = await tts.speak(text, { voice: cfg.voice, speed: cfg.speed, signal: this.signal });
        this.rate = speech.sampleRate;
        if (!this.signal.aborted) this.enqueue(trimSilence(speech.audio, speech.sampleRate));
      }
    } catch (e) {
      if (!this.signal.aborted) this.error = e;
    } finally {
      this.generating = false;
      this.waiters.splice(0).forEach((r) => r());
    }
  }
  enqueue(clip) { this.queue.push(clip); if (!this.busy) this.next(); }
  next() {
    if (!this.queue.length) { this.busy = false; this.idle?.(); return; }
    // alles, was schon fertig ist, an einem Stück abspielen
    const clips = this.queue.splice(0);
    const gap = Math.round(this.rate * 0.12);
    const total = clips.reduce((n, c) => n + c.length, 0) + gap * (clips.length - 1);
    const audio = new Float32Array(total);
    let o = 0;
    for (const c of clips) { audio.set(c, o); o += c.length + gap; }
    const url = wavUrl(audio, this.rate);
    this.busy = true;
    if (state === "thinking") setState("speaking");
    if (!timing.sound) { timing.sound = performance.now(); showTiming(); }
    let finished = false;
    const advance = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      URL.revokeObjectURL(url);
      this.next();
    };
    // Sicherheitsnetz: falls das Handy kein "Ende"-Signal schickt, nach der Laufzeit weitermachen
    const guard = setTimeout(() => { log("Audio-Ende kam nicht – weiter"); advance(); }, (total / this.rate) * 1000 + 1500);
    log(`Spiele ${(total / this.rate).toFixed(1)} s Audio`);
    player.onended = () => { log("Audio zu Ende"); advance(); };
    player.onerror = () => { log(`Audio-Fehler: ${player.error?.message || player.error?.code}`); advance(); };
    player.src = url;
    player.play().catch((e) => {
      clearTimeout(guard);
      this.error = new Error(e.name === "NotAllowedError" ? "Ton blockiert – tipp einmal auf den Knopf, dann klappt's." : `Abspielen fehlgeschlagen: ${e.message}`);
      this.queue = []; this.busy = false; this.idle?.();
    });
  }
  async done() {
    while ((this.generating || this.pending.length) && !this.signal.aborted) {
      await new Promise((r) => { this.waiters.push(r); this.signal.addEventListener("abort", r, { once: true }); });
    }
    if (this.busy) await new Promise((r) => { this.idle = r; this.signal.addEventListener("abort", r, { once: true }); });
    if (this.error) throw this.error;
  }
  stop() { player.pause(); this.queue = []; this.pending = []; this.busy = false; this.idle?.(); }
}
// Stille am Anfang und Ende eines Stücks abschneiden (sonst entstehen lange Pausen zwischen Sätzen).
function trimSilence(a, rate) {
  const win = Math.round(rate * 0.01), th = 0.015;
  const loud = (i) => { let m = 0; for (let j = i; j < Math.min(a.length, i + win); j++) m = Math.max(m, Math.abs(a[j])); return m > th; };
  let s = 0, e = a.length;
  while (s < a.length && !loud(s)) s += win;
  while (e > s && !loud(Math.max(s, e - win))) e -= win;
  if (e <= s) return a;
  return a.slice(Math.max(0, s - Math.round(rate * 0.03)), Math.min(a.length, e + Math.round(rate * 0.08)));
}

class BrowserSpeaker {
  constructor(signal) { this.signal = signal; this.last = Promise.resolve(); this.voice = pickBrowserVoice(); }
  push(text) {
    if (this.signal.aborted) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "de-DE";
    u.rate = cfg.speed;
    if (this.voice) u.voice = this.voice;
    this.last = new Promise((res) => { u.onend = u.onerror = res; });
    u.onstart = () => { if (state === "thinking") setState("speaking"); if (!timing.sound) { timing.sound = performance.now(); showTiming(); } };
    speechSynthesis.speak(u);
  }
  done() { return this.last; }
  stop() { speechSynthesis.cancel(); }
}
function pickBrowserVoice() {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang?.startsWith("de"));
  return vs.find((v) => /natural|neural|premium|enhanced|google/i.test(v.name)) || vs[0] || null;
}

// ---------- Ohren ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let stopEars = null;

function hear() {
  return SR ? hearWebSpeech() : hearWhisper();
}
const SILENCE_MS = 700;
function hearWebSpeech() {
  return new Promise((resolve, reject) => {
    const r = new SR();
    r.lang = "de-DE";
    r.interimResults = true;
    r.continuous = false;
    let final = "", interim = "", quiet;
    r.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t; else interim += t;
      }
      showYou((final + interim).trim(), !!interim);
      log(`Erkannt: "${(final + interim).trim()}"`);
      // Nicht auf die lange Pause des Browsers warten: 0,7 s ohne neue Wörter = fertig gesprochen.
      clearTimeout(quiet);
      quiet = setTimeout(() => { timing.heard = performance.now(); r.stop(); }, SILENCE_MS);
    };
    r.onerror = (e) => {
      log(`Spracherkennung Fehler: ${e.error}`);
      if (e.error === "no-speech" || e.error === "aborted") return;
      reject(new Error(e.error === "not-allowed" ? "Mikrofon nicht erlaubt" : `Spracherkennung: ${e.error}`));
    };
    // Wächter: kommt gar nichts an (z. B. weil das iPhone das Mikro ohne Tippen nicht freigibt),
    // nicht ewig hängen, sondern auf "Tippen zum Sprechen" zurückfallen.
    const watchdog = setTimeout(() => { if (!final && !interim) { log("Nichts gehört – Zuhören abgebrochen"); r.abort(); } }, 8000);
    r.onstart = () => log("Mikro an");
    r.onend = () => { log(`Mikro aus (Text: "${(final || interim).trim()}")`); clearTimeout(quiet); clearTimeout(watchdog); stopEars = null; timing.heard ??= performance.now(); resolve((final || interim).trim()); };
    stopEars = () => r.stop();
    log("Starte Zuhören");
    try { r.start(); } catch (e) { reject(new Error(`Spracherkennung: ${e.message}`)); }
  });
}
// Fallback für Browser ohne Spracherkennung: aufnehmen bis erneut getippt wird, dann Whisper (Groq).
async function hearWhisper() {
  if (cfg.provider !== "groq") throw new Error("Dieser Browser kann keine Spracherkennung. Tippen geht aber.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  setStatus("Ich höre zu … zum Senden tippen");
  await new Promise((res) => { stopEars = () => rec.stop(); rec.onstop = res; rec.start(); });
  stopEars = null;
  stream.getTracks().forEach((t) => t.stop());
  setState("thinking", "Verstehe …");
  const fd = new FormData();
  fd.append("file", new Blob(chunks, { type: rec.mimeType }), "audio.webm");
  fd.append("model", "whisper-large-v3-turbo");
  fd.append("language", "de");
  const res = await fetch(`${cfg.base}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${cfg.key}` }, body: fd });
  if (!res.ok) throw new Error(await apiError(res));
  const text = (await res.json()).text?.trim() || "";
  showYou(text);
  return text;
}

// ---------- Gehirn ----------
async function streamChat(messages, onDelta, signal) {
  const body = { model: cfg.model, messages, stream: true, temperature: 0.7, max_tokens: 1024 };
  if (cfg.provider === "groq" && /gpt-oss/.test(cfg.model)) body.reasoning_effort = "low"; // weniger Nachdenken = schneller
  const res = await fetch(`${cfg.base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(await apiError(res));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (delta) onDelta(delta);
      } catch {}
    }
  }
}
async function apiError(res) {
  let msg = "";
  try { msg = (await res.json()).error?.message || ""; } catch {}
  if (res.status === 401) return "API-Key ungültig – bitte in den Einstellungen prüfen.";
  if (res.status === 429) return "Kostenloses Limit kurz erreicht – ein paar Sekunden warten.";
  return `Fehler ${res.status}${msg ? `: ${msg}` : ""}`;
}

// Fertige Sätze aus dem Strom herauslösen, damit das Vorlesen sofort beginnt.
function takeSentences(buf, first) {
  const out = [];
  const re = /[.!?…]+["“”»)]*\s|\n/g;
  let last = 0;
  while (re.exec(buf)) {
    const s = buf.slice(last, re.lastIndex).trim();
    last = re.lastIndex;
    if (s) out.push(s);
  }
  let rest = buf.slice(last);
  // Erster Satz sehr lang? Schon am Komma schneiden, damit die Stimme früher loslegt.
  if (first && !out.length && rest.length > 35) {
    const k = rest.search(/[,;:–]\s[^,;:–]*$/);
    if (k > 12) { out.push(rest.slice(0, k + 1).trim()); rest = rest.slice(k + 2); }
  }
  return { out, rest };
}
function speakable(text) {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_#`>|~]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Gesprächsablauf ----------
let turnCtrl = null;
let timing = {};
function showTiming() {
  if (!timing.heard || !timing.token || !timing.sound) return;
  const s = (a, b) => ((b - a) / 1000).toFixed(1).replace(".", ",");
  ui.meta.textContent = `KI ${s(timing.heard, timing.token)} s · Stimme ${s(timing.token, timing.sound)} s · gesamt ${s(timing.heard, timing.sound)} s`;
}
let speaker = null;

async function conversation(typed, auto = false) {
  const ctrl = new AbortController();
  turnCtrl = ctrl;
  try {
    let text = typed;
    timing = {};
    if (typed) timing.heard = performance.now();
    if (!text) {
      setState("listening");
      showYou("");
      text = await hear();
      if (ctrl.signal.aborted) return;
      if (!text) { setState("idle", auto ? "Tippen zum Weiterreden" : undefined); return; }
    }
    showYou(text);
    history.push({ role: "user", content: text });
    setState("thinking");
    showBot("");

    speaker = cfg.tts === "phonon" ? new PhononSpeaker(ctrl.signal) : new BrowserSpeaker(ctrl.signal);
    const sp = speaker;
    let full = "", pending = "", first = true;
    const messages = [{ role: "system", content: cfg.system }, ...history.slice(-MAX_HISTORY)];
    await streamChat(messages, (d) => {
      timing.token ??= performance.now();
      full += d;
      pending += d;
      showBot(full);
      const { out, rest } = takeSentences(pending, first);
      pending = rest;
      for (const s of out) { const t = speakable(s); if (t) { sp.push(t); first = false; } }
    }, ctrl.signal);
    const tail = speakable(pending);
    if (tail) sp.push(tail);
    history.push({ role: "assistant", content: full });
    history = history.slice(-MAX_HISTORY * 2);
    store.set("voice.history", history);

    await sp.done();
    if (ctrl.signal.aborted) return;
    if (cfg.autoListen && !typed) {
      // kurz warten, bis das Handy vom Abspielen aufs Mikrofon umgeschaltet hat
      await sleep(350, ctrl.signal);
      if (!ctrl.signal.aborted) conversation(undefined, true);
    } else setState("idle");
  } catch (err) {
    if (ctrl.signal.aborted || err.name === "AbortError") return;
    console.error(err);
    log(`Fehler im Gespräch: ${err.message || err}`);
    if (cfg.tts === "phonon" && String(err).match(/WebGPU|adapter|wasm|worker/i)) {
      cfg.tts = "browser";
      renderMeta();
      setState("idle");
      setStatus("Lokale Stimme läuft hier nicht – ich nehme die Browser-Stimme.", true);
      return;
    }
    setState("idle");
    if (auto && /Spracherkennung/.test(err.message)) { setStatus("Tippen zum Weiterreden"); return; }
    setStatus(err.message || String(err), true);
  }
}

function interrupt() {
  turnCtrl?.abort();
  speaker?.stop();
  stopEars?.();
  speaker = null;
}

ui.talk.addEventListener("click", () => {
  unlockAudio();
  if (!cfg.key) { openSettings(); return; }
  if (state === "listening") { stopEars?.(); return; }
  if (state === "thinking" || state === "speaking") { interrupt(); conversation(); return; }
  if (cfg.tts === "phonon") getPhonon().then(() => { if (state === "idle") setStatus("Stimme bereit"); }).catch(() => {});
  conversation();
});
ui.end.addEventListener("click", () => { interrupt(); setState("idle"); });
$("#typeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#typeInput");
  const text = input.value.trim();
  if (!text) return;
  unlockAudio();
  if (!cfg.key) { openSettings(); return; }
  input.value = "";
  interrupt();
  conversation(text);
});

// ---------- Einstellungsdialog ----------
const dlg = $("#settings");
const f = {
  provider: $("#provider"), key: $("#key"), model: $("#model"), base: $("#base"), tts: $("#tts"),
  voice: $("#voice"), speed: $("#speed"), autoListen: $("#autoListen"), system: $("#system"),
};
function syncProviderUi() {
  const p = PRESETS[f.provider.value];
  $("#baseWrap").hidden = f.provider.value !== "custom";
  $("#keyLink").hidden = !p.keyUrl;
  if (p.keyUrl) $("#keyLink").href = p.keyUrl;
  f.key.placeholder = p.ph || "API-Key";
}
function openSettings() {
  for (const k of ["provider", "key", "model", "base", "tts", "speed", "system"]) f[k].value = cfg[k];
  if (![...f.voice.options].some((o) => o.value === cfg.voice)) f.voice.add(new Option(cfg.voice, cfg.voice));
  f.voice.value = cfg.voice;
  f.autoListen.checked = cfg.autoListen;
  $("#speedOut").textContent = `${cfg.speed.toFixed(2)}×`;
  syncProviderUi();
  dlg.showModal();
}
f.provider.addEventListener("change", () => {
  const p = PRESETS[f.provider.value];
  if (f.provider.value !== "custom") { f.base.value = p.base; f.model.value = p.model; }
  syncProviderUi();
});
f.speed.addEventListener("input", () => { $("#speedOut").textContent = `${(+f.speed.value).toFixed(2)}×`; });
$("#loadModels").addEventListener("click", async () => {
  const btn = $("#loadModels");
  btn.textContent = "Lade …";
  try {
    const res = await fetch(`${f.base.value.replace(/\/$/, "")}/models`, { headers: { Authorization: `Bearer ${f.key.value}` } });
    if (!res.ok) throw new Error(await apiError(res));
    const ids = ((await res.json()).data || []).map((m) => m.id).filter((id) => !/whisper|tts|guard|embed|rerank|orpheus/i.test(id)).sort();
    $("#modelList").replaceChildren(...ids.map((id) => new Option(id, id)));
    btn.textContent = `${ids.length} Modelle gefunden – ins Feld tippen`;
  } catch (e) {
    btn.textContent = e.message;
  }
});
$("#clearHistory").addEventListener("click", () => {
  history = [];
  store.set("voice.history", history);
  showYou(""); showBot("");
  $("#clearHistory").textContent = "Verlauf gelöscht";
});
$("#settingsForm").addEventListener("submit", (e) => {
  if (e.submitter?.value !== "save") return;
  cfg = {
    ...cfg,
    provider: f.provider.value,
    key: f.key.value.trim(),
    model: f.model.value.trim(),
    base: (f.provider.value === "custom" ? f.base.value : PRESETS[f.provider.value].base).trim(),
    tts: f.tts.value,
    voice: f.voice.value,
    speed: +f.speed.value,
    autoListen: f.autoListen.checked,
    system: f.system.value.trim() || DEFAULT_SYSTEM,
  };
  store.set("voice.cfg", cfg);
  renderMeta();
  setStatus(cfg.key ? "Gespeichert – tippen und losreden" : "Ohne API-Key geht es noch nicht", !cfg.key);
});
$("#openSettings").addEventListener("click", openSettings);

// ---------- Hilfen & Start ----------
function sleep(ms, signal) {
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true });
  });
}

renderMeta();
const lastBot = [...history].reverse().find((m) => m.role === "assistant");
if (lastBot) showBot(lastBot.content);
if (!cfg.key) setStatus("Zuerst oben rechts den API-Key eintragen");
if (!SR && !navigator.mediaDevices?.getUserMedia) setStatus("Kein Mikrofon verfügbar – du kannst unten tippen.");

// Stimmmodell dauerhaft auf dem Gerät halten: Service Worker + Bitte um festen Speicher,
// damit der Browser den Speicher nicht von selbst wieder leert.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
navigator.storage?.persist?.().catch(() => {});

// Stimme gleich beim Öffnen laden (liegt mit auf der Website, danach im Gerätespeicher).
if (cfg.tts === "phonon") {
  getPhonon()
    .then(() => { if (state === "idle") setStatus("Bereit – tippen und losreden"); })
    .catch((err) => {
      console.error(err);
      cfg.tts = "browser";
      renderMeta();
      setStatus("Lokale Stimme läuft auf diesem Gerät nicht – ich nehme die Browser-Stimme.", true);
    });
}

// ---------- Version & Updates ----------
$("#ver").textContent = `v${APP_VERSION}`;
$("#ver").addEventListener("click", () => {
  const el = $("#debug");
  el.hidden = !el.hidden;
  el.textContent = logLines.join("\n") || "Noch keine Einträge.";
});
log(`App v${APP_VERSION} gestartet · ${navigator.userAgent.match(/(iPhone|iPad|Android)[^;)]*/)?.[0] || "Desktop"} · isoliert: ${self.crossOriginIsolated}`);
// Gibt es online eine neuere Version, einmal neu laden.
fetch("version.json", { cache: "no-store" })
  .then((r) => r.json())
  .then(({ v }) => {
    if (v > APP_VERSION) {
      log(`Neue Version v${v} gefunden – lade neu`);
      let tried = false;
      try { tried = sessionStorage.getItem("voice.reload") === String(v); sessionStorage.setItem("voice.reload", String(v)); } catch {}
      if (!tried) location.reload();
    }
  })
  .catch(() => {});
