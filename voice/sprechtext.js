// Text so umschreiben, dass die Stimme ihn sauber vorliest.
// Die HD-Stimme bekommt den Text roh (keine eingebaute deutsche Aufbereitung): Ziffern, Klammern,
// Abkürzungen, Uhrzeiten, Einheiten und Links liest sie sonst falsch, stockt oder hört mitten im Satz auf.

const ONES = ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
const TENS = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MONTH_RE = "(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Jan|Feb|Mär|Apr|Jun|Jul|Aug|Sep|Sept|Okt|Nov|Dez)";
// Wörter nach "3." die zeigen: das ist eine Ordnungszahl, kein Satzende
const ORD_NOUNS = `${MONTH_RE}|FC|FSV|SC|SV|VfB|VfL|TSV|TuS|BC|Jahrhunderts?|Jahrtausends?|Mal|Mals|Platz|Platzes|Stock|Stocks|Klasse|Liga|Advent|Weltkriegs?|Etage|Runde|Spieltag|Geburtstag|Tag|Tages|Woche|Kapitel|Staffel|Folge|Teil|Hälfte|Quartal|Semester|Grad|Version|Generation|Ausgabe|Auflage|Halbjahr|Bundesliga|Sinfonie|Symphonie|Person|Stelle|Rang|Ebene|Schritt|Punkt|Absatz|Artikel|Satz`;

function under1000(n) {
  let s = "";
  const h = Math.floor(n / 100), r = n % 100;
  if (h) s += (h === 1 ? "ein" : ONES[h]) + "hundert";
  if (r) {
    if (r < 20) s += ONES[r];
    else { const o = r % 10, t = Math.floor(r / 10); s += (o ? (o === 1 ? "ein" : ONES[o]) + "und" : "") + TENS[t]; }
  }
  return s;
}
// Ganze Zahl in Worten ("einundzwanzig", "zweitausendsechsundzwanzig")
export function zahl(n, { jahr = false } = {}) {
  n = Math.round(n);
  if (n < 0) return "minus " + zahl(-n);
  if (n === 0) return "null";
  if (jahr && n >= 1100 && n <= 1999) {
    const r = n % 100;
    return under1000(Math.floor(n / 100)) + "hundert" + (r ? under1000(r) : "");
  }
  if (n >= 1e12) return String(n).split("").map((d) => ONES[+d]).join(" ");
  const parts = [];
  const bil = Math.floor(n / 1e9), mil = Math.floor(n / 1e6) % 1000, th = Math.floor(n / 1000) % 1000, rest = n % 1000;
  if (bil) parts.push(bil === 1 ? "eine Milliarde" : under1000(bil) + " Milliarden");
  if (mil) parts.push(mil === 1 ? "eine Million" : under1000(mil) + " Millionen");
  let s = "";
  if (th) s += (th === 1 ? "ein" : under1000(th).replace(/eins$/, "ein")) + "tausend";
  if (rest) s += under1000(rest);
  if (s) parts.push(s);
  return parts.join(" ");
}
// Ordnungszahl mit Endung: ordnung(3, "en") → "dritten"
export function ordnung(n, end = "en") {
  const small = (k) => (k === 1 ? "erst" : k === 3 ? "dritt" : k === 7 ? "siebt" : k === 8 ? "acht" : ONES[k] + "t");
  if (n < 20) return small(n) + end;
  const r = n % 100;
  if (r > 0 && r < 20) return zahl(n - r) + small(r) + end;
  return zahl(n) + "st" + end;
}
// Ausgeschriebene Zahlwörter ("sechs", "einunddreißig", "zweitausend")
const NUMWORD = "(?:null|eins?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|sechzehn|siebzehn|zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig|hundert|tausend|und)+";
const NUMWORD_RE = new RegExp(`^${NUMWORD}$`, "i");
// "sechs" → "sechst", "einunddreißig" → "einunddreißigst"
function wortOrdnung(w, end) {
  const l = w.toLowerCase();
  let stem;
  if (/(zig|ßig|hundert|tausend)$/.test(l)) stem = w + "st";
  else if (/eins$/.test(l)) stem = w.slice(0, -4) + (l === "eins" ? "erst" : "ein") + (l === "eins" ? "" : "st");
  else if (/drei$/.test(l)) stem = w.slice(0, -4) + "dritt";
  else if (/sieben$/.test(l)) stem = w.slice(0, -6) + "siebt";
  else if (/acht$/.test(l)) stem = w;
  else stem = w + "t";
  return stem + end;
}
// Endung der Ordnungszahl aus dem Wort davor raten: "der 6." → sechste, "am 6." → sechsten
function ordEnd(before) {
  const w = (before.match(/(\p{L}+)\s*$/u) || [])[1]?.toLowerCase() || "";
  if (/^(der|die|das|jede|diese|seine|ihre|meine|deine|unsere|eure|welche)$/.test(w)) return "e";
  if (/^(ein)$/.test(w)) return "er";
  if (/^(eines|des|dieses|jedes|den|dem|am|im|vom|zum|beim|ab|bis|seit|vor|nach|an|in|von|für|um|zur|unter|über)$/.test(w)) return "en";
  // kein Artikel davor ("Montag, 3. Dezember", "1. FC Köln"): Grundform
  return "er";
}

// Abkürzungen: Muster → gesprochene Form (Reihenfolge wichtig: lange zuerst)
const ABBR = [
  [/\bu\.\s?v\.\s?m\./g, "und vieles mehr"],
  [/\bi\.\s?d\.\s?R\./g, "in der Regel"],
  [/\bz\.\s?B\./g, "zum Beispiel"],
  [/\bZ\.\s?B\./g, "Zum Beispiel"],
  [/\bd\.\s?h\./g, "das heißt"],
  [/\bD\.\s?h\./g, "Das heißt"],
  [/\bu\.\s?a\./g, "unter anderem"],
  [/\bo\.\s?Ä\./g, "oder Ähnliches"],
  [/\bu\.\s?U\./g, "unter Umständen"],
  [/\bv\.\s?a\./g, "vor allem"],
  [/\bz\.\s?T\./g, "zum Teil"],
  [/\bs\.\s?o\./g, "siehe oben"],
  [/\bs\.\s?u\./g, "siehe unten"],
  [/\be\.\s?V\./g, "eingetragener Verein"],
  [/\bn\.\s?Chr\./g, "nach Christus"],
  [/\bv\.\s?Chr\./g, "vor Christus"],
  [/\bbzw\./g, "beziehungsweise"],
  [/\busw\.(?=\s*$|\s+\p{Lu})/gu, "und so weiter."],
  [/\betc\.(?=\s*$|\s+\p{Lu})/gu, "et cetera."],
  [/\busw\./g, "und so weiter"],
  [/\betc\./g, "et cetera"],
  [/\bMwSt\./g, "Mehrwertsteuer"],
  [/\bS\.\s?(?=\d)/g, "Seite "],
  [/(\p{Ll})str\./gu, "$1straße"],
  [/\bBhf\./g, "Bahnhof"],
  [/\bHbf\./g, "Hauptbahnhof"],
  [/\bca\./g, "circa"],
  [/\bNr\./g, "Nummer"],
  [/\bDr\./g, "Doktor"],
  [/\bProf\./g, "Professor"],
  [/\bSt\.(?=\s\p{Lu})/gu, "Sankt"],
  [/\bStr\./g, "Straße"],
  [/\binkl\./g, "inklusive"],
  [/\bexkl\./g, "exklusive"],
  [/\bggf\./g, "gegebenenfalls"],
  [/\bevtl\./g, "eventuell"],
  [/\bvgl\./g, "vergleiche"],
  [/\bbspw\./g, "beispielsweise"],
  [/\bsog\./g, "sogenannte"],
  [/\bugs\./g, "umgangssprachlich"],
  [/\bJh\./g, "Jahrhundert"],
  [/\bJhd\./g, "Jahrhundert"],
  [/\bStd\./g, "Stunden"],
  [/\bMin\./g, "Minuten"],
  [/\bSek\./g, "Sekunden"],
  [/\bmax\./g, "maximal"],
  [/\bmind\./g, "mindestens"],
  [/\bzzgl\./g, "zuzüglich"],
  [/\bbzgl\./g, "bezüglich"],
  [/\bTel\./g, "Telefon"],
  [/\bAbs\./g, "Absatz"],
  [/\bAbb\./g, "Abbildung"],
  [/\ballg\./g, "allgemein"],
  [/\bHr\./g, "Herr"],
  [/\bgeb\./g, "geboren"],
  [/\bgest\./g, "gestorben"],
  [/\bvs\./g, "gegen"],
  [/\bTsd\./g, "tausend"],
  [/\bMio\./g, "Millionen"],
  [/\bMrd\./g, "Milliarden"],
];
// Wörter, nach denen ein Punkt KEIN Satzende ist (für das Zerlegen in Sätze)
const NO_END = /(?:^|[\s(„"])(?:z|B|d|h|u|a|o|Ä|U|v|T|s|e|V|i|R|m|n|Chr|bzw|usw|etc|ca|Nr|Dr|Prof|St|Str|inkl|exkl|ggf|evtl|vgl|bspw|sog|ugs|Jh|Jhd|Std|Min|Sek|max|mind|zzgl|bzgl|Tel|Abs|Abb|allg|Hr|Fr|geb|gest|vs|Tsd|Mio|Mrd|Mo|Di|Mi|Do|Sa|So|Jan|Feb|Apr|Aug|Sep|Sept|Okt|Nov|Dez)\.$/;

// Darf nach diesem Punkt geschnitten werden? before = Text bis inkl. Punkt, after = Text danach
export function sentenceEndOk(before, after) {
  // Innerhalb einer offenen Klammer nie schneiden (sonst kommt die Klammer zerrissen bei der Stimme an)
  if ((before.match(/[([{]/g) || []).length > (before.match(/[)\]}]/g) || []).length) return false;
  // "(04.12.)" oder „…z. B.“: Klammer/Anführung nach dem Punkt zählt nicht als eigenes Satzzeichen
  const closed = /[)\]]$/.test(before);
  before = before.replace(/["“”»)\]]+$/, "");
  if (!/\.$/.test(before)) return true; // ! ? … immer
  // Kleinbuchstabe danach: im Deutschen fast nie ein neuer Satz
  if (/^\s*\p{Ll}/u.test(after) && !/^\s*(und|aber|oder|also|naja|na)\b/.test(after)) return false;
  if (closed) {
    const inner = (before.match(/[([]([^()[\]]*)$/) || [])[1] || "";
    if (inner.trim().split(/\s+/).length < 4) return false;
  }
  // Nach einem Punkt erst entscheiden, wenn das nächste Wort komplett da ist ("5. D…" → Dezember?)
  if (!/^\s*\S+[\s,.;:!?)]/.test(after) && after.length < 24) return false;
  if (/\b(usw|etc)\.$/.test(before) && /^\s*\p{Lu}/u.test(after)) return true;
  if (NO_END.test(before) || /\p{Ll}str\.$/u.test(before)) return false;
  if (/\b(der|die|das|am|den|dem|vom|zum|beim|im)\s\d{1,2}\.$/i.test(before)) return false;
  // "3. Dezember", "am 2. Weltkrieg", "1. Punkt" (Aufzählung am Zeilenanfang)
  if (/(^|\s)\d{1,4}\.$/.test(before)) {
    if (new RegExp(`^\\s*(?:${ORD_NOUNS})\\b`, "u").test(after)) return false;
    if (/^\s*\p{Ll}/u.test(after)) return false;
    if (/(^|\n)\s*\d{1,2}\.$/.test(before)) return false;
  }
  // Ausgeschriebene Ordnungszahl: "am sechs. August", "der einunddreißig. September"
  const lw = (before.match(/(\p{L}+)\.$/u) || [])[1];
  if (lw && NUMWORD_RE.test(lw) && (new RegExp(`^\\s*(?:${ORD_NOUNS})\\b`, "u").test(after) || /^\s*\p{Ll}/u.test(after))) return false;
  // Datum ohne Jahr "6.12." mitten im Satz
  if (/\d{1,2}\.\d{1,2}\.$/.test(before) && /^\s*(\d|\p{Ll})/u.test(after)) return false;
  // klein weiter = kein neuer Satz (z.B. nach "ca." oder Tippfehler)
  if (/^\s*\p{Ll}/u.test(after) && !/^\s*(und|aber|oder)\b/.test(after) && /\b\p{L}{1,4}\.$/u.test(before)) return false;
  return true;
}

const UNITS = [
  ["km/h", "Kilometer pro Stunde"], ["m/s", "Meter pro Sekunde"], ["Mbit/s", "Megabit pro Sekunde"], ["MB/s", "Megabyte pro Sekunde"],
  ["kWh", "Kilowattstunden"], ["km hoch zwei", "Quadratkilometer"], ["cm hoch zwei", "Quadratzentimeter"], ["mm hoch zwei", "Quadratmillimeter"], ["m hoch zwei", "Quadratmeter"], ["qm", "Quadratmeter"], ["cm hoch drei", "Kubikzentimeter"], ["m hoch drei", "Kubikmeter"],
  ["km", "Kilometer"], ["cm", "Zentimeter"], ["mm", "Millimeter"], ["kg", "Kilo"], ["mg", "Milligramm"], ["ml", "Milliliter"],
  ["kW", "Kilowatt"], ["MW", "Megawatt"], ["GW", "Gigawatt"], ["W", "Watt"], ["PS", "PS"], ["GB", "Gigabyte"], ["MB", "Megabyte"], ["TB", "Terabyte"], ["KB", "Kilobyte"],
  ["GHz", "Gigahertz"], ["MHz", "Megahertz"], ["Hz", "Hertz"], ["mAh", "Milliamperestunden"], ["V", "Volt"],
  ["h", "Stunden"], ["min", "Minuten"], ["Min", "Minuten"], ["sek", "Sekunden"], ["s", "Sekunden"], ["ms", "Millisekunden"],
  ["m", "Meter"], ["g", "Gramm"], ["l", "Liter"], ["t", "Tonnen"],
];

// Hauptfunktion: einen Satz/Abschnitt vorlesbar machen
export function sprechtext(input) {
  let t = ` ${input} `;
  // Alle Bindestrich-Varianten vereinheitlichen; Bindestrich zwischen Wörtern als kurze Pause (Leerzeichen)
  t = t.replace(/[\u2010\u2011\u2012\u2212]/g, "-").replace(/[\u2013\u2014]/g, "–");
  t = t.replace(/(\p{L})-(\p{L})/gu, "$1 $2").replace(/(\d)-(\p{L})/gu, "$1 $2");
  // Mathe-Zeichen
  t = t.replace(/π/g, "Pi").replace(/(\p{L}|\d)\s?²/gu, "$1 hoch zwei").replace(/(\p{L}|\d)\s?³/gu, "$1 hoch drei").replace(/\s[·×]\s/g, " mal ").replace(/\s≈\s?(?!\d)/g, " ungefähr ");
  t = t.replace(/\bund\/oder\b/g, "und oder");
  // Links: nur die Adresse ohne https/Pfad, Punkte gesprochen
  // (Satzzeichen am Ende des Links bleiben stehen: "www.bahn.de." → "bahn Punkt de.")
  const link = (m, d) => d.replace(/\./g, " Punkt ") + (m.match(/[.,;:!?)]+$/)?.[0] || "");
  t = t.replace(/\bhttps?:\/\/(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*)\S*/gi, link);
  t = t.replace(/\bwww\.([a-z0-9-]+(?:\.[a-z0-9-]+)*)\S*/gi, link);
  t = t.replace(/\b([\w.+-]+)@([a-z0-9-]+)\.([a-z]{2,})\b/gi, "$1 ät $2 Punkt $3");
  // Gendern & Klammer-Endungen: "Lehrer(innen)", "Lehrer:innen", "Lehrer*innen" → "Lehrerinnen"
  t = t.replace(/(\p{L})\((\p{Ll}{1,5})\)/gu, "$1$2").replace(/(\p{Ll})[:*_](innen|in)\b/gu, "$1$2");
  // Abkürzungen
  for (const [re, w] of ABBR) t = t.replace(re, w);
  // Ungefähr-Zeichen, Pfeile, Symbole
  t = t.replace(/[~≈]\s?(?=\d)/g, "etwa ").replace(/\s?[→⇒➜]\s?/g, ", dann ").replace(/\s&\s/g, " und ").replace(/(\p{L})&(\p{L})/gu, "$1 und $2");
  t = t.replace(/(\d)\s?[x×]\s?(\d)/g, "$1 mal $2");
  // Uhrzeit "14:30 Uhr" / "14.30 Uhr" / "9:05"
  t = t.replace(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s?Uhr\b)?/g, (m, h, mm) => {
    if (!/Uhr|:/.test(m)) return m;
    return `${zahl(+h)} Uhr${+mm ? " " + zahl(+mm) : ""}`;
  });
  // Datum "06.12.2026" / "6.12." (mit Endung je nach Wort davor)
  t = t.replace(/(^|[^\d.])(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?(?!\d)/g, (m, pre, d, mo, y, off, all) => {
    if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return m;
    const end = ordEnd(all.slice(0, off) + pre);
    return `${pre}${ordnung(+d, end)} ${MONTHS[+mo - 1]}${y ? " " + zahl(y.length === 2 ? 2000 + +y : +y, { jahr: true }) : ""}`;
  });
  // Ordnungszahl "3. Dezember", "am 2. Weltkrieg", "der 21. Jahrhunderts"
  t = t.replace(new RegExp(`(\\d{1,4})\\.(?=\\s+(?:${ORD_NOUNS})\\b)`, "gu"), (m, n, off, all) => ordnung(+n, ordEnd(all.slice(0, off))));
  t = t.replace(/(\d{1,4})\.(?=\s+\p{Ll})/gu, (m, n, off, all) => ordnung(+n, ordEnd(all.slice(0, off))));
  // Ausgeschriebene Ordnungszahl "am sechs. August" → "am sechsten August"
  t = t.replace(new RegExp(`\\b(${NUMWORD})\\.(?=\\s+(?:${ORD_NOUNS})\\b)`, "giu"), (m, w, off, all) => wortOrdnung(w, ordEnd(all.slice(0, off))));
  // "morgen ist der 8." / "am 24." → Ordnungszahl (Punkt bleibt als Satzende)
  t = t.replace(/\b(der|die|das|am|den|dem|vom|zum|beim|im)\s(\d{1,2})\.(?=\s*$|\s*[,;])/giu, (m, w, n) => `${w} ${ordnung(+n, ordEnd(w))}.`);
  t = t.replace(/\b(der|die|das|am|den|dem|vom|zum|beim|im)\s(\d{1,2})\.(?=\s+\p{Lu})/giu, (m, w, n) => `${w} ${ordnung(+n, ordEnd(w))}`);
  // Zahlen mit führender Null ("Schalke 04", "Mainz 05") Ziffer für Ziffer
  t = t.replace(/(^|[^\d.,:])0(\d)(?!\d|[.,:]\d)/g, (m, p, d) => `${p}null ${ONES[+d]}`);
  // Spielstand "2:1" → "zwei zu eins"
  t = t.replace(/\b(\d{1,2}):(\d)\b(?!\d)/g, (m, a, b) => `${zahl(+a)} zu ${zahl(+b)}`);
  // Zeilenumbruch ohne Satzzeichen = Satzende
  t = t.replace(/([^\s.!?…:;,])[ \t]*\n+/g, "$1.\n");
  // Aufzählungszeichen am Zeilen-/Textanfang
  t = t.replace(/(^|\n)\s*(?:[-•*+▪◦]|\d{1,2}[.)])\s+/g, "$1 ");
  // Tausenderpunkte "1.000.000" und Leerzeichen-Tausender "10 000"
  t = t.replace(/\b\d{1,3}(?:\.\d{3})+(?!\d|,\d)/g, (m) => m.replace(/\./g, ""));
  t = t.replace(/\b(\d{1,3})\s(\d{3})\b(?!\s?\d)/g, "$1$2");
  // Bereiche "5-10", "10–12 Uhr" → "bis"
  t = t.replace(/(\d)\s?[–—-]\s?(\d)/g, "$1 bis $2");
  // Minus: "-5 Grad"
  t = t.replace(/(^|[\s(:\/])[−–—-](\d)/g, "$1minus $2");
  // Geld: "3,50 €", "3,50 Euro", "€ 5", "5$", "$5"
  t = t.replace(/(\d+),(\d{2})\s?(?:€|Euro|EUR)/g, (m, a, c) => `${zahl(+a)} Euro${+c ? " " + zahl(+c) : ""}`);
  t = t.replace(/(\d+)\s?(?:€|EUR\b)/g, "$1 Euro").replace(/€\s?(\d+)/g, "$1 Euro");
  t = t.replace(/\$\s?(\d+(?:,\d+)?)/g, "$1 Dollar").replace(/(\d)\s?\$/g, "$1 Dollar").replace(/(\d)\s?£/g, "$1 Pfund");
  // Prozent, Grad
  t = t.replace(/(\d)\s?%/g, "$1 Prozent").replace(/(\d)\s?‰/g, "$1 Promille");
  t = t.replace(/(\d)\s?°\s?C\b/g, "$1 Grad Celsius").replace(/(\d)\s?°\s?F\b/g, "$1 Grad Fahrenheit").replace(/(\d)\s?°/g, "$1 Grad");
  // Einheiten direkt nach Zahlen
  for (const [u, w] of UNITS) {
    const esc = u.replace(/\//g, "\\/");
    t = t.replace(new RegExp(`(\\d)\\s?${esc}(?![\\p{L}\\d])`, "gu"), `$1 ${w}`);
  }
  // Dezimalzahlen "3,5" → "drei Komma fünf", "0,25" → "null Komma zwei fünf"
  t = t.replace(/(\d+),(\d+)/g, (m, a, b) => `${zahl(+a)} Komma ${b.length <= 2 && b[0] !== "0" ? zahl(+b) : b.split("").map((d) => ONES[+d]).join(" ")}`);
  // Jahreszahlen und andere Zahlen
  t = t.replace(/\b(\d{1,12})\b(\s*)(?=(\p{L}*))/gu, (m, n, sp, next, off, all) => {
    const v = +n;
    const unitAfter = /^(Euro|Dollar|Pfund|Prozent|Grad|Kilo|Meter|Liter|Stunden|Minuten|Sekunden|Mal|Menschen|Leute|Jahre|Tage|Personen|Stück|Kilometer|Millionen|Milliarden)/.test(next);
    const pre = all.slice(Math.max(0, off - 12), off);
    const yearish = v >= 1100 && v <= 2099 && !unitAfter && !/(Nummer|Seite|Platz|Zimmer|Raum|Bus|Linie)\s$/.test(pre);
    // "1 Stunde" → "eine Stunde" ist nicht immer richtig; "ein" vor Wort, "eins" sonst
    let w = yearish && v < 2000 ? zahl(v, { jahr: true }) : zahl(v);
    // "1" vor einem Hauptwort: ein/eine; sonst (Spielstand, Ende) "eins"
    if (v === 1) w = !/^\p{Lu}/u.test(next) ? "eins" : /byte|Grad|Liter|Meter|Euro|Dollar|Kilo|Gramm|Prozent|Watt|Hertz|Volt$/.test(next) ? "ein" : /(e|ung|heit|keit|schaft|ion|tät|ik|ei|in|nacht|frau)$/.test(next) ? "eine" : "ein";
    return w + sp;
  });
  // Klammern → Einschub mit Kommas: "Berlin (die Hauptstadt) ist" → "Berlin, die Hauptstadt, ist"
  for (let i = 0; i < 3 && /[([{]/.test(t); i++) {
    t = t.replace(/\s*[([{]\s*([^()[\]{}]*?)\s*[)\]}]\s*/g, (m, inner) => {
      inner = inner.replace(/[.!?]+$/, "");
      return /\p{L}/u.test(inner) ? `, ${inner}, ` : " ";
    });
  }
  t = t.replace(/[()[\]{}]/g, " ");
  // Rest-Zeichen
  t = t.replace(/\s\/\s|(\p{L})\/(\p{L})/gu, (m, a, b) => (a ? `${a} oder ${b}` : " oder "));
  t = t.replace(/\s[+]\s/g, " plus ").replace(/\s=\s/g, " gleich ").replace(/[<>]/g, " ").replace(/[\/\\|]/g, " ");
  t = t.replace(/\.{3,}/g, "…").replace(/[·•▪◦]/g, ",").replace(/[«»]/g, '"');
  // Kommas aufräumen (aus Klammern entstanden)
  t = t.replace(/\s+([,.!?…:;])/g, "$1").replace(/,\s*([,.!?…:;])/g, "$1").replace(/([:;])\s*,/g, "$1").replace(/^\s*,\s*/, "").replace(/([–—-])\s*,/g, "$1");
  t = t.replace(/\s{2,}/g, " ").trim();
  // Satz ohne Abschluss (z. B. Listenpunkt) bekommt einen Punkt: sonst bleibt die Satzmelodie in der Luft.
  // Ein Komma am Ende (aus einer Klammer entstanden) wird ebenfalls zum Punkt.
  if (/[,;]$/.test(t) && !/[,;]\s*$/.test(input)) t = t.slice(0, -1) + ".";
  if (t && !/[.!?…:;,–—"“”]$/.test(t)) t += ".";
  return t;
}
