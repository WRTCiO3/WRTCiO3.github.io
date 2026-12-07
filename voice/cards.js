// Chat-Karten: Dinge, die Leo nicht vorliest, sondern in den Chat legt (E-Mail, Text zum Kopieren, Code,
// Links, Termine, Karten, Telefonnummern, Timer). Leo schreibt sie in einfachen Markierungen, die App macht
// daraus Karten mit Knöpfen. Alles, was in einer Markierung steht, wird NICHT gesprochen.
//
//   ```email            ```text Titel        ```termin                ```python
//   An: max@web.de      beliebiger Text      Titel: Zahnarzt          print("hi")
//   Betreff: Hallo      ```                  Start: 2026-12-08 15:00  ```
//                                            Ende: 2026-12-08 16:00
//   Liebe Grüße …                            Ort: Hauptstr. 5
//   ```                                      ```
//
//   [[link: Titel | https://…]]   [[karte: Ort]]   [[anrufen: Name | +49 …]]   [[timer: 10 Minuten | Nudeln]]

const FENCE = /```([^\n`]*)\n([\s\S]*?)```/g;
const ACTION = /\[\[\s*(link|karte|anrufen|timer)\s*:\s*([^\]]*?)\s*\]\]/gi;
const MDLINK = /\[([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+)\)/g;

// Text zerlegen: was gesprochen/angezeigt wird, und welche Karten fertig sind.
// Funktioniert auch auf halb gestreamtem Text: eine noch offene Markierung wird abgeschnitten.
export function parseRich(raw) {
  const blocks = [];
  let text = raw.replace(FENCE, (m, info, body) => { blocks.push(fenceBlock(info.trim(), body.replace(/\n$/, ""))); return " "; });
  // offener Codeblock: Rest noch nicht anzeigen/sprechen
  const open = text.indexOf("```");
  if (open >= 0) text = text.slice(0, open);
  text = text.replace(ACTION, (m, kind, args) => { const b = actionBlock(kind.toLowerCase(), args); if (b) blocks.push(b); return " "; });
  text = text.replace(MDLINK, (m, title, url) => { blocks.push({ type: "link", title, url }); return title; });
  const o2 = text.indexOf("[[");
  if (o2 >= 0) text = text.slice(0, o2);
  // halb gestreamter Markdown-Link "[Titel](https://…" erst zeigen, wenn er fertig ist
  const md = text.match(/\[[^\]\n]{0,80}(\](\([^)\s]*)?)?$/);
  if (md) text = text.slice(0, md.index);
  text = text.replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?])/g, "$1").replace(/\n{3,}/g, "\n\n");
  return { text, blocks };
}

function fenceBlock(info, body) {
  const [kind, ...rest] = info.split(/\s+/);
  const k = (kind || "").toLowerCase();
  if (k === "email" || k === "mail" || k === "e-mail") {
    const lines = body.split("\n");
    const fields = {};
    let i = 0;
    for (; i < lines.length; i++) {
      const m = lines[i].match(/^\s*(An|To|CC|Betreff|Subject)\s*:\s*(.*)$/i);
      if (!m) break;
      fields[m[1].toLowerCase().replace("to", "an").replace("subject", "betreff")] = m[2].trim();
    }
    return { type: "email", to: fields.an || "", cc: fields.cc || "", subject: fields.betreff || "", body: lines.slice(i).join("\n").trim() };
  }
  if (k === "termin" || k === "event" || k === "kalender") {
    const f = {};
    for (const l of body.split("\n")) { const m = l.match(/^\s*([\wäöü]+)\s*:\s*(.*)$/i); if (m) f[m[1].toLowerCase()] = m[2].trim(); }
    return { type: "termin", title: f.titel || f.title || "Termin", start: f.start || f.beginn || "", end: f.ende || f.end || "", place: f.ort || f.location || "", note: f.notiz || f.beschreibung || "" };
  }
  if (k === "text" || k === "kopieren" || k === "nachricht" || k === "notiz" || k === "liste" || k === "") {
    return { type: "text", title: rest.join(" ") || (k && k !== "text" ? k[0].toUpperCase() + k.slice(1) : "Text"), body };
  }
  return { type: "code", lang: kind, body };
}

function actionBlock(kind, args) {
  const [a, b] = args.split("|").map((s) => s.trim());
  if (kind === "link") {
    const url = /^https?:\/\//i.test(b || "") ? b : /^https?:\/\//i.test(a) ? a : null;
    return url ? { type: "link", title: url === a ? hostOf(url) : a, url } : null;
  }
  if (kind === "karte") return a ? { type: "karte", place: a } : null;
  if (kind === "anrufen") { const num = (b || a || "").replace(/[^\d+]/g, ""); return num ? { type: "anrufen", name: b ? a : num, number: num } : null; }
  if (kind === "timer") { const secs = parseDuration(a); return secs ? { type: "timer", secs, label: b || "" } : null; }
  return null;
}

export function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } }

// "10 Minuten", "1 Stunde 30 Minuten", "90 sek", "5 min", "1:30"
export function parseDuration(s) {
  if (!s) return 0;
  const t = s.toLowerCase().replace(",", ".");
  const mmss = t.match(/^(\d+):(\d{2})$/);
  if (mmss) return +mmss[1] * 60 + +mmss[2];
  let secs = 0, hit = false;
  const add = (re, f) => { const m = t.match(re); if (m) { secs += parseFloat(m[1]) * f; hit = true; } };
  add(/(\d+(?:\.\d+)?)\s*(?:h|std|stunde)/, 3600);
  add(/(\d+(?:\.\d+)?)\s*(?:m(?!s)|min)/, 60);
  add(/(\d+(?:\.\d+)?)\s*(?:sek|sec|sekunde|s\b)/, 1);
  if (!hit && /^\d+(\.\d+)?$/.test(t.trim())) secs = parseFloat(t) * 60;
  return Math.round(secs);
}

// ---------- Darstellung ----------
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

async function copyText(t, btn) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = el("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.append(ta); ta.select(); try { document.execCommand("copy"); } catch {} ta.remove();
  }
  if (btn) { const old = btn.textContent; btn.textContent = "Kopiert ✓"; btn.classList.add("ok"); setTimeout(() => { btn.textContent = old; btn.classList.remove("ok"); }, 1600); }
}
const copyBtn = (label, getText) => { const b = el("button", "cbtn", label); b.type = "button"; b.addEventListener("click", () => copyText(getText(), b)); return b; };
const linkBtn = (label, href, cls = "cbtn") => { const a = el("a", cls, label); a.href = href; if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; } return a; };

function icsDate(s) {
  // "2026-12-08 15:00" / "08.12.2026 15:00" → 20261208T150000 (Ortszeit)
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (!m) { const g = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s*(\d{1,2}):(\d{2}))?/); if (g) m = [g[0], g[3], g[2].padStart(2, "0"), g[1].padStart(2, "0"), g[4], g[5]]; }
  if (!m) return null;
  return { date: `${m[1]}${m[2]}${m[3]}`, time: m[4] != null ? `${m[4].padStart(2, "0")}${m[5]}00` : null };
}
function icsFor(b) {
  const s = icsDate(b.start), e = icsDate(b.end || "") ;
  if (!s) return null;
  const esc = (t) => String(t).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  let dtS, dtE;
  if (s.time) { dtS = `DTSTART:${s.date}T${s.time}`; const en = e?.time ? e : { date: s.date, time: String(+s.time.slice(0, 2) + 1).padStart(2, "0") + s.time.slice(2) }; dtE = `DTEND:${en.date}T${en.time}`; }
  else { dtS = `DTSTART;VALUE=DATE:${s.date}`; dtE = ""; }
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Leo//DE", "BEGIN:VEVENT", `UID:${Date.now()}@leo`, dtS, dtE, `SUMMARY:${esc(b.title)}`, b.place ? `LOCATION:${esc(b.place)}` : "", b.note ? `DESCRIPTION:${esc(b.note)}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
}

// onTimer(block, cardEl) startet einen Timer (die App kümmert sich ums Klingeln)
export function renderCards(blocks, { onTimer, live = false } = {}) {
  const wrap = el("div", "cards");
  for (const b of blocks) {
    let c;
    if (b.type === "email") {
      c = el("div", "card mail");
      c.append(el("div", "ctag", "E-Mail"));
      if (b.to) { const r = el("div", "crow"); r.append(el("span", "ck", "An"), el("span", "cv", b.to)); c.append(r); }
      if (b.subject) { const r = el("div", "crow"); r.append(el("span", "ck", "Betreff"), el("span", "cv strong", b.subject)); c.append(r); }
      c.append(el("div", "cbody", b.body));
      const bar = el("div", "cbar");
      if (b.subject) bar.append(copyBtn("Betreff kopieren", () => b.subject));
      bar.append(copyBtn("Text kopieren", () => b.body));
      const href = `mailto:${encodeURIComponent(b.to)}?${b.cc ? `cc=${encodeURIComponent(b.cc)}&` : ""}subject=${encodeURIComponent(b.subject)}&body=${encodeURIComponent(b.body)}`;
      bar.append(linkBtn("In Mail öffnen", href, "cbtn primary"));
      c.append(bar);
    } else if (b.type === "text") {
      c = el("div", "card");
      c.append(el("div", "ctag", b.title), el("div", "cbody", b.body));
      const bar = el("div", "cbar");
      bar.append(copyBtn("Kopieren", () => b.body));
      if (navigator.share) { const s = el("button", "cbtn", "Teilen"); s.type = "button"; s.addEventListener("click", () => navigator.share({ text: b.body }).catch(() => {})); bar.append(s); }
      c.append(bar);
    } else if (b.type === "code") {
      c = el("div", "card code");
      const head = el("div", "chead");
      head.append(el("span", "ctag", b.lang || "Code"), copyBtn("Kopieren", () => b.body));
      const pre = el("pre"); pre.append(el("code", null, b.body));
      c.append(head, pre);
    } else if (b.type === "link") {
      c = linkBtn("", b.url, "card linkc");
      const t = el("span", "lt");
      t.append(el("b", null, b.title || hostOf(b.url)), el("small", null, hostOf(b.url)));
      c.append(el("span", "lico", "↗"), t);
    } else if (b.type === "karte") {
      c = linkBtn("", `https://maps.apple.com/?q=${encodeURIComponent(b.place)}`, "card linkc");
      const t = el("span", "lt"); t.append(el("b", null, b.place), el("small", null, "In Karten öffnen"));
      c.append(el("span", "lico", "⌖"), t);
    } else if (b.type === "anrufen") {
      c = linkBtn("", `tel:${b.number}`, "card linkc");
      const t = el("span", "lt"); t.append(el("b", null, b.name), el("small", null, b.number));
      c.append(el("span", "lico", "✆"), t);
    } else if (b.type === "termin") {
      c = el("div", "card");
      c.append(el("div", "ctag", "Termin"), el("div", "cv strong", b.title));
      c.append(el("div", "csub", [b.start, b.end && `bis ${b.end}`, b.place].filter(Boolean).join(" · ")));
      const ics = icsFor(b);
      const bar = el("div", "cbar");
      if (ics) { const a = linkBtn("Zum Kalender hinzufügen", `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`, "cbtn primary"); a.download = "termin.ics"; bar.append(a); }
      bar.append(copyBtn("Kopieren", () => [b.title, b.start, b.end, b.place].filter(Boolean).join("\n")));
      c.append(bar);
    } else if (b.type === "timer") {
      c = el("div", "card timer");
      const left = el("div", "tleft", fmt(b.secs));
      c.append(el("div", "ctag", `Timer${b.label ? ` · ${b.label}` : ""}`), left);
      if (live && onTimer) onTimer(b, left, c);
      else if (!live) left.textContent = `${fmt(b.secs)} (aus einem früheren Gespräch)`;
    }
    if (c) wrap.append(c);
  }
  return wrap;
}
export function fmt(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
}
