# Keto-Erinnerung: der Sender

Eine Webseite kann sich nicht von selbst melden, wenn sie geschlossen ist. Dieser kleine Sender übernimmt das. Er läuft in deinem eigenen Cloudflare-Konto; der kostenlose Tarif reicht für ein paar Geräte.

## Einmal einrichten

1. [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/kaspersebastian83-dot/keto-protokoll/tree/main/erinnerung-sender)

   Bei Cloudflare anmelden, GitHub verbinden, alle Vorschläge so lassen und auf „Create and deploy“ tippen. Cloudflare legt dafür eine Kopie dieses Ordners als neues Repository in deinem GitHub-Konto an.
2. Die Adresse des fertigen Senders öffnen (`https://keto-erinnerung.….workers.dev`) und auf „Adresse kopieren“ tippen.
3. Die Keto-App **vom Home-Bildschirm** öffnen, dann Mehr → Einstellungen → Erinnerung. Adresse einfügen, Uhrzeiten wählen, „Erinnerung einschalten“ und Mitteilungen erlauben.
4. Mit „Probe senden“ prüfen, ob eine Mitteilung ankommt.

## Aktualisieren

Die Mitteilungen der Fasten-Stoppuhr (ab Version 1.31.0 der App) brauchen einen Sender mit Version 1.1.0. Cloudflare baut ihn aus der Kopie in deinem GitHub-Konto. Übernimm dort den neuen Inhalt von [`src/index.js`](https://github.com/kaspersebastian83-dot/keto-protokoll/blob/main/erinnerung-sender/src/index.js); danach stellt Cloudflare ihn von selbst bereit. Adresse, Code und angemeldete Geräte bleiben.

## Was der Sender weiß

Für jedes Gerät: die Push-Adresse, die Zeitzone, die beiden Uhrzeiten und den letzten Tag mit einem Eintrag. Sind die Mitteilungen der Fasten-Stoppuhr eingeschaltet, auch den Zeitpunkt der nächsten. Er bekommt keine Werte, keine Notizen und keinen Namen. Die Mitteilung selbst ist leer; den Text wählt die App auf dem Handy.

Die kopierte Adresse enthält einen Code. Ohne ihn nimmt der Sender nichts an. Die Seite zeigt ihn nur, solange kein Gerät angemeldet ist.

## Gut zu wissen

- Morgens kommt eine Mitteilung, wenn der Tag noch leer ist, abends ebenso. Ist schon etwas eingetragen, bleibt es still.
- Die Mitteilungen der Stoppuhr kommen einmal zu ihrem Zeitpunkt, auch wenn heute schon etwas eingetragen ist.
- Ein Eintrag auf einem anderen Gerät zählt erst, wenn die App auf dem Handy ihn über Dropbox geholt hat.
- Ohne Internet beim Eintragen erfährt der Sender nichts davon. Dann kommt die Mitteilung trotzdem und sagt, dass der Tag schon zählt.
- Zum Entfernen erst in der App ausschalten, dann den Worker bei Cloudflare löschen.

## Technik

`src/index.js` ist der Worker mit einem Durable Object, dessen Alarm zur nächsten Uhrzeit klingelt. `src/times.js` rechnet Uhrzeiten in der Zeitzone des Geräts, `src/push.js` signiert und sendet die leere Push-Nachricht (VAPID). Läuft die App unter einer anderen Adresse, `APP_URL` in `wrangler.jsonc` ändern.
