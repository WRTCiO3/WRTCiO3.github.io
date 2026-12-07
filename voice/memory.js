// Langzeitgedächtnis mit Suche: Notizen liegen nur auf dem Gerät. Leo bekommt sie NICHT bei jeder Anfrage
// mit, sondern sucht gezielt darin (Werkzeug "gedaechtnis_suchen"). Nur wirklich passende Notizen
// (hohe Trefferquote) legt die App von sich aus kurz dazu.
// Alles hier ist so gebaut, dass es nie eine Ausnahme wirft: Fehler → leere Ergebnisse statt Absturz.

const KEY = "voice.notes";
const OLD_KEY = "voice.memory";
const MAX_NOTES = 500;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) return a.filter((n) => n && typeof n.t === "string" && n.t.trim()); }
    // Übernahme aus dem alten Gedächtnis (eine Notiz pro Zeile)
    const rawOld = localStorage.getItem(OLD_KEY);
    let old = null;
    try { old = JSON.parse(rawOld || "null"); } catch { old = rawOld; }
    if (typeof old === "string" && old.trim()) {
      const today = new Date().toISOString().slice(0, 10);
      const notes = old.split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).map((t, i) => ({ id: newId(i), t, d: today }));
      save(notes);
      return notes;
    }
  } catch {}
  return [];
}
function save(notes) {
  try { localStorage.setItem(KEY, JSON.stringify(notes.slice(-MAX_NOTES))); return true; } catch { return false; }
}
function newId(salt = 0) { return (Date.now() + salt).toString(36) + Math.random().toString(36).slice(2, 5); }

// ---------- Text → Suchwörter (deutsch, robust gegen Endungen und Umlaute) ----------
const STOP = new Set("der die das den dem des ein eine einen einem einer eines und oder aber auch noch schon nur sehr mal mir mich mein meine meinen meinem meiner dir dich dein deine du ich er sie es wir ihr ist sind war waren hat habe hast haben hatte wird werden wurde mit von vom zu zum zur im in am an auf aus bei für fur über uber unter nach vor wie was wer wo wann warum welche welcher welches dass nicht kein keine keinen so da dann denn doch ja nein gern gerne weißt weisst noch mehr man sich sein seine ihre ihren also etwa heute gestern morgen leo hey bitte mal heisst heissen hiess gibt kannst erinner erinnerst nochmal eigentlich los macht machen gerade immer".split(" "));
// Wortfamilien: "Hund" findet auch "Labrador", "Musik" auch "Rock" usw. (gefaltet und gekürzt wie tokens())
const CLUSTERS = [
  "hund katz haustier tier labrador welp dackel schaferhund kater hamster pferd vogel",
  "musik band song lied hort rock rap pop playlist konzert singt sang gitarr klavier",
  "urlaub reis ferien trip flug flieg",
  "beruf arbeit arbeitet job firma chef kolleg ausbildung studium studiert schul",
  "ess isst lieblingsess koch gericht pizza mag lecker trink",
  "famili mutter mama vater papa bruder schwest eltern kind sohn tocht oma opa frau mann freundin freund partner",
  "geburtstag jahr alt geboren",
  "wohn wohnt stadt ort adress umzug zieht",
  "hobby sport spiel fussball zock training lauf",
  "auto fahr wag fahrrad bahn",
  "krank gesund arzt allergi schmerz",
].map((c) => new Set(c.split(" ")));
function cluster(w) { for (const c of CLUSTERS) for (const x of c) if (w === x || (x.length >= 3 && w.startsWith(x)) || (x.length >= 5 && w.includes(x))) return c; return null; }
function fold(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
}
function stem(w) {
  // zwei Durchgänge: erst Wortendung ("liebsten" → "liebst"), dann Verbendung ("liebst" → "lieb")
  for (let pass = 0; pass < 2; pass++) {
    if (w.length <= 4) break;
    const sufs = pass === 0 ? ["ungen", "ung", "heit", "keit", "chen", "lich", "isch", "ern", "en", "er", "es", "em", "e", "n", "s"] : ["est", "st", "et", "t"];
    for (const suf of sufs) if (w.endsWith(suf) && w.length - suf.length >= 4) { w = w.slice(0, -suf.length); break; }
  }
  return w;
}
export function tokens(s) {
  return fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

// ---------- Suche (BM25 mit Teilwort-Treffern) ----------
export function searchNotes(query, k = 5) {
  try {
    const notes = load();
    if (!notes.length) return [];
    const q = [...new Set(tokens(query))];
    // leere oder allgemeine Suche ("alles", "was weißt du über mich"): die neuesten Notizen
    if (!q.length || q.every((w) => /^(alles|all|uberhaupt|wiss|weiss|nutzer|person|info|infos|inform|profil|gegenub|notiz|bekannt|fakt|ubersicht)/.test(w))) return notes.slice(-Math.max(k, 20)).reverse().map((n) => ({ ...n, score: 0 }));
    const docs = notes.map((n) => tokens(n.t));
    const N = docs.length, avg = docs.reduce((a, d) => a + d.length, 0) / N || 1;
    const df = (w) => docs.reduce((c, d) => c + (d.some((x) => match(x, w)) ? 1 : 0), 0);
    const idf = Object.fromEntries(q.map((w) => [w, Math.log(1 + (N - df(w) + 0.5) / (df(w) + 0.5))]));
    const scored = notes.map((n, i) => {
      const d = docs[i];
      let s = 0;
      for (const w of q) {
        let tf = 0;
        for (const x of d) tf += match(x, w);
        if (tf) s += idf[w] * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * d.length / avg));
      }
      return { ...n, score: s };
    }).filter((n) => n.score > 0);
    scored.sort((a, b) => b.score - a.score || (b.d || "").localeCompare(a.d || ""));
    return scored.slice(0, k);
  } catch { return []; }
}
// 1 = gleiches Wort, 0,6 = eins steckt im anderen ("hund" ↔ "hundefutter"), sonst 0
function match(x, w) {
  if (x === w) return 1;
  // Teilwort: "hund" ↔ "hundefutter", "musik" ↔ "lieblingsmusik"
  if (x.length >= 4 && w.length >= 4 && (x.includes(w) || w.includes(x))) return 0.6;
  const c = cluster(w);
  if (c && c === cluster(x)) return 0.45;
  return 0;
}

// ---------- Ändern ----------
function similar(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return fold(a).trim() === fold(b).trim() ? 1 : 0;
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  // eine Notiz steckt fast ganz in der anderen ("Hat Labrador Bello" ⊂ "Hat Labrador Bello, 3 Jahre alt")
  // (nur wenn höchstens 2 neue Wörter dazukommen – sonst ist es ein neuer Fakt, keine Ergänzung)
  if (inter / Math.min(A.size, B.size) >= 0.85 && Math.min(A.size, B.size) >= 2 && Math.max(A.size, B.size) - inter <= 2) return 1;
  return inter / (A.size + B.size - inter);
}
export function addNote(text) {
  try {
    const t = String(text || "").replace(/^\s*[-•*]\s*/, "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (t.length < 3) return { ok: false, grund: "leer" };
    const notes = load();
    const today = new Date().toISOString().slice(0, 10);
    const dup = notes.find((n) => similar(n.t, t) >= 0.75);
    if (dup) { if (t.length >= dup.t.length * 0.6) dup.t = t; dup.d = today; save(notes); return { ok: true, aktualisiert: true }; }
    notes.push({ id: newId(), t, d: today });
    save(notes);
    return { ok: true };
  } catch { return { ok: false, grund: "Speicher voll oder gesperrt" }; }
}
export function updateNote(id, text) {
  try {
    const notes = load(), n = notes.find((x) => x.id === id);
    if (!n) return addNote(text);
    n.t = String(text).trim().slice(0, 300); n.d = new Date().toISOString().slice(0, 10);
    save(notes); return { ok: true };
  } catch { return { ok: false }; }
}
export function deleteNote(id) {
  try { const notes = load(); const i = notes.findIndex((x) => x.id === id); if (i < 0) return false; notes.splice(i, 1); save(notes); return true; } catch { return false; }
}
export function allNotes() { return load(); }
export function noteCount() { return load().length; }
// Einstellungen: alle Notizen als Zeilen bearbeiten (unveränderte behalten ihr Datum)
export function notesAsText() { return load().map((n) => `- ${n.t}`).join("\n"); }
export function setNotesFromText(text) {
  try {
    const old = load(), today = new Date().toISOString().slice(0, 10);
    const lines = String(text || "").split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
    save(lines.map((t, i) => old.find((n) => n.t === t) || { id: newId(i), t, d: today }));
    localStorage.removeItem(OLD_KEY);
  } catch {}
}
export function clearNotes() { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch {} }

// ---------- Werkzeuge für Leo ----------
export const MEMORY_TOOLS = [
  { type: "function", function: {
    name: "gedaechtnis_suchen",
    description: "Durchsucht deine Notizen über dein Gegenüber aus früheren Gesprächen (Name, Familie, Haustiere, Vorlieben, Pläne, Erlebnisse). Nutze es, sobald etwas Persönliches gefragt ist oder dir Wissen über die Person helfen würde. Suche mit 1 bis 4 Stichworten.",
    parameters: { type: "object", properties: { suche: { type: "string", description: "Stichworte, z. B. 'Hund Name' oder 'Lieblingsmusik'" } }, required: ["suche"] },
  } },
  { type: "function", function: {
    name: "gedaechtnis_merken",
    description: "Speichert eine dauerhafte Notiz über dein Gegenüber, z. B. wenn es sagt 'merk dir …' oder etwas Wichtiges über sich erzählt. Ein kurzer Satz in der dritten Person mit Datum, wenn es zeitlich ist.",
    parameters: { type: "object", properties: { notiz: { type: "string", description: "z. B. 'Hat einen Labrador namens Bello.'" } }, required: ["notiz"] },
  } },
  { type: "function", function: {
    name: "gedaechtnis_vergessen",
    description: "Löscht eine Notiz, wenn dein Gegenüber ausdrücklich sagt, dass du etwas vergessen sollst oder es nicht mehr stimmt.",
    parameters: { type: "object", properties: { suche: { type: "string", description: "Stichworte der Notiz, die weg soll" } }, required: ["suche"] },
  } },
];
// Führt ein Werkzeug aus. Gibt IMMER einen kurzen JSON-Text zurück (auch bei kaputten Argumenten).
export function runMemoryTool(name, argsText) {
  let args = {};
  try { args = typeof argsText === "string" ? JSON.parse(argsText || "{}") : argsText || {}; }
  catch { const m = String(argsText || "").match(/"(?:suche|notiz)"\s*:\s*"([^"]*)/); if (m) args = { suche: m[1], notiz: m[1] }; }
  const out = (o) => JSON.stringify(o);
  try {
    if (name === "gedaechtnis_suchen") {
      const hits = searchNotes(args.suche || args.query || "", 6);
      if (!noteCount()) return out({ treffer: [], hinweis: "Noch keine Notizen – ihr lernt euch gerade erst kennen." });
      if (!hits.length) {
        // Nichts Passendes? Bei überschaubarem Gedächtnis lieber alles zeigen als etwas übersehen
        const all = allNotes();
        if (all.length && all.length <= 40) return out({ treffer: [], alle_notizen: all.map((n) => `(${n.d || "?"}) ${n.t}`), hinweis: "Kein direkter Treffer – hier alle Notizen, prüf selbst, ob etwas passt." });
        return out({ treffer: [], hinweis: "Dazu steht nichts in deinen Notizen. Frag ruhig nach." });
      }
      return out({ treffer: hits.map((h) => `(${h.d || "?"}) ${h.t}`) });
    }
    if (name === "gedaechtnis_merken") {
      const r = addNote(args.notiz || args.text || args.suche || "");
      return out(r.ok ? { gespeichert: true, aktualisiert: !!r.aktualisiert } : { gespeichert: false, grund: r.grund });
    }
    if (name === "gedaechtnis_vergessen") {
      const [best] = searchNotes(args.suche || args.notiz || "", 1);
      if (!best || best.score < 0.5) return out({ geloescht: false, hinweis: "Keine passende Notiz gefunden." });
      deleteNote(best.id);
      return out({ geloescht: true, notiz: best.t });
    }
    return out({ fehler: `Unbekanntes Werkzeug ${name}` });
  } catch (e) {
    return out({ fehler: "Gedächtnis gerade nicht lesbar", detail: String(e?.message || e).slice(0, 80) });
  }
}
// Sehr gut passende Notizen von sich aus dazulegen (klein halten: höchstens 3, nur bei klarem Treffer)
export function autoRecall(text) {
  const hits = searchNotes(text, 3).filter((h) => h.score >= 0.5);
  return hits.length ? `Notiz aus deinem Gedächtnis, die gerade passen könnte:\n${hits.map((h) => `- (${h.d}) ${h.t}`).join("\n")}` : "";
}
