# Voice – Plan

Ziel: Eine App fürs Handy. Knopf drücken, reden, die KI antwortet sofort mit natürlicher Stimme. Kein eigener Server, so wenig API-Keys wie möglich.

## Aufbau (läuft komplett im Browser, als Web-App auf dem Home-Bildschirm)

| Teil | Jetzt | Warum |
|---|---|---|
| Ohren (Sprache → Text) | Web Speech API des Browsers, Deutsch. Fallback: Whisper über denselben Groq-Key | Kostenlos und ohne zweiten Key |
| Gehirn (KI) | Groq, Modell `openai/gpt-oss-120b`, gestreamt | Kostenlos, sehr schnell (wichtig für Echtzeit) |
| Mund (Text → Sprache) | Phonon 40M Deutsch, lokal per WebGPU (sonst CPU). Fallback: Browser-Stimme | Kein Key, ca. 55 MB einmalig, danach im Cache |

Ablauf: Die Antwort kommt als Strom. Sobald ein Satz fertig ist, wird er vorgelesen, während die KI weiterschreibt. Tippen während die KI spricht unterbricht sie und hört wieder zu.

## Gehirn: kostenlose Keys (Stand Dezember 2026)

- **Groq** (gewählt): kein Kreditkarte. Free-Limits für gpt-oss-120b: 30 Anfragen/Minute, 1.000/Tag, 8.000 Token/Minute, 200.000 Token/Tag. Ein Gesprächswechsel kostet mit Verlauf etwa 1.000–1.500 Token, also gut 5 Wechsel pro Minute und rund 130–200 am Tag. Die App schickt deshalb nur die letzten 10 Nachrichten mit.
- **OpenRouter** (Alternative): kostenlose Modelle (z. B. Nemotron 3 Ultra 550B), aber nur 50 Anfragen am Tag ohne einmalige Aufladung.
- **Mistral** (Alternative): großzügiges Gratis-Kontingent, aber Telefonnummer nötig und Daten dürfen fürs Training genutzt werden.
- **Gemini** Free Tier: in der EU nicht für Apps erlaubt. **Cerebras**: nur noch Test-Guthaben.
- Ehrlich: gpt-oss-120b ist klug, aber nicht ganz auf dem Niveau von Claude oder ChatGPT. Wirklich gleichwertige Modelle gibt es kostenlos per API derzeit nicht.

## Mund: lokale Stimmen auf Deutsch

- **Phonon 40M de** (eingebaut): sehr schnell, auch auf dem iPhone. Lizenz CC BY-NC, also nur privat, nicht kommerziell. Liest Zahlen schlecht, daher sagt die Anweisung der KI, Zahlen auszuschreiben.
- **Supertonic 3** (nächster Test): 31 Sprachen inkl. Deutsch, ca. 99M Parameter, WebGPU/WASM, kommerziell nutzbar (OpenRAIL-M). Größerer Download.
- **Piper Thorsten**: leicht, aber hörbar künstlicher.
- **Kokoro**: klingt sehr gut, kann aber nur Englisch.
- ElevenLabs-Qualität komplett lokal auf dem Handy gibt es noch nicht ganz. Phonon und Supertonic sind derzeit am nächsten dran.

## Nächste Schritte

1. Auf dem Handy testen: Latenz, Stimme, Spracherkennung.
2. Supertonic 3 als zweite lokale Stimme einbauen und vergleichen.
3. Freihändig: Unterbrechen per Stimme (Sprach-Erkennung im Hintergrund), später ein Weckwort.
4. Zahlen und Abkürzungen vor dem Vorlesen selbst ausschreiben.
5. Offline-Start (Service Worker), Verlauf als Liste.
