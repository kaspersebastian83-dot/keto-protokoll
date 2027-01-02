# Keto-Protokoll

Single-file offline-capable web app for documenting a ketogenic diet trial:
daily and weekly measurements, laboratory values, medication adherence and trends,
with a printable weekly fridge sheet and a report for discussion with a doctor.

## Areas

The app has four areas that share one bar at the bottom (Heute, Essen, Training, Verlauf, Mehr), one installation,
one offline cache and one backup file:

| Area | Page | Storage key |
|---|---|---|
| Protokoll: Heute, Verlauf (Diagramme, Woche, Labor), Drucken, Einstellungen | `index.html` | `ketoProtokoll_v1` |
| Essen: week plan, Sunday prep, recipes, shopping list with prices and budget, fasting stopwatch | `essen/index.html`, data in `essen-daten.js` | `ketoEssen_v1` |
| Training: copy of [gym-log](https://github.com/kaspersebastian83-dot/gym-log) 1.4.2, in German here | `gym/index.html` | `gymlog.v1` |
| Mahlzeit, under Mehr: copy of [mahlzeit](https://github.com/kaspersebastian83-dot/mahlzeit) | `mahlzeit/index.html` | `mahlzeit.v1` |

Gym and Mahlzeit keep their original storage keys. In the same browser on the same GitHub Pages address they
therefore continue with the data of the standalone apps. Apps on an iPhone home screen each have their own storage,
so there the data has to be moved by export and import (Training → Daten reads the file of the standalone app).
The copies differ from the originals in the shared bar and look, the German wording of Training, the icon and
manifest paths, the service worker registration and, for Mahlzeit, the removed Google Fonts request.

To change the meal plan, edit `WEEK`, `RECIPES`, `PREP` and `SHOP` in `essen-daten.js`.

## Usage

Open `index.html` in a browser – no build step or runtime dependencies.
Or use the GitHub Pages version to open it on the phone and install it as an app (see below).

## Install as an app (PWA)

Served over HTTPS (e.g. GitHub Pages), the app can be added to the home screen
via the browser's "Add to Home Screen" option (Safari/Chrome) and then opens
without browser chrome, like a native app. It also keeps working offline once
it's been opened online at least once.

This only works over HTTPS – opening `index.html` directly (`file://`) skips
it silently, no PWA install prompt and no offline support in that case.

## Data & privacy

- All entries live in the browser's localStorage on the device you use, and nothing ends up in this repository.
  Nothing is sent anywhere unless you connect your own Dropbox or your own reminder sender (see below).
- Backup import can keep a browser-local recovery snapshot of the state that existed immediately before import. This remains local and is separate from exported backups.
- Phone and PC have separate storage. Connect Dropbox on both, or use *Einstellungen → Backup speichern / laden*, to move data between devices.
- Backups (`*.json`) and exports (`*.csv`) are git-ignored on purpose. Keep them out of the repo.
- localStorage is tied to the exact URL/origin. Opening the file locally and via GitHub Pages
  means two separate data stores. Pick one per device.

## Dropbox sync

*Einstellungen → Abgleich mit Dropbox* keeps all four areas the same on every device. The data is one file in the
app's own folder in your Dropbox, in the format of a backup file. It is not encrypted beyond what Dropbox does itself.

The app signs in with the Dropbox app whose public key is `APP_KEY` in `sync.js` ("Keto Abgleich", separate from The Stacks).
In the [Dropbox App Console](https://www.dropbox.com/developers/apps) that app needs

- the redirect URI `https://kaspersebastian83-dot.github.io/keto-protokoll/`
- the permissions `files.content.read` and `files.content.write`

## Reminder

*Einstellungen → Erinnerung* lets the phone remind you in the morning, and in the evening if the day is still empty.
On an iPhone this works only in the app on the Home Screen. A page on GitHub Pages cannot notify while it is closed, so a
small sender does it. It runs in your own Cloudflare account; [`erinnerung-sender/`](erinnerung-sender/README.md) holds it
and the setup. It learns the push address of the phone, the time zone, the two times and the last day with an entry, but no values.

The fasting stopwatch has two notifications of its own, switched on at *Essen → Fasten → Mitteilungen*: one when a fast
reaches its goal, one when the time to eat ends. They move with the goal and the times of a fast. For them the sender
also learns when the next one is due. A sender set up before 1.31.0 needs an [update](erinnerung-sender/README.md#aktualisieren).

## Structure

- `bereiche.css` – the shared look of every page: font, colours for light and dark, bar at the bottom, tabs under the title, orb and link rows
- `leiste.js` – fills the bar at the bottom, the same on every page
- `glas.js` – the parts of the glass look that CSS cannot do: lens of the tabs, light on the rim, bent edges in Chromium
- `orb.js` – draws the ribbed orb that shows progress on Heute, in the week plan, in Gym and in Mahlzeit
- `geraete.js`, `geraete.css` – the scale and the blood pressure monitor for entering values in the Morgen-Check, and the tape measure in the weekly check-in
- `sync.js`, `sync-merge.js` – the optional Dropbox sync: sign-in and transfer, and combining two copies of the data
- `erinnerung.js` – which days count as kept, and the optional reminder; `erinnerung-sender/` – the Cloudflare Worker that sends it
- `fonts/` – Inter, served locally (SIL Open Font License, `fonts/OFL.txt`)
- `index.html` – the protocol (HTML, CSS, vanilla JS)
- `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` – PWA install + offline support
- Storage key: `ketoProtokoll_v1`

## Features

- Daily tracking: weight, fasting glucose, blood ketones, two morning blood-pressure readings with a derived daily average, pulse, carbohydrates, energy and hunger, plan adherence, symptoms and notes, and medication adherence
- Local carb calculator: combine EU-label carbohydrates per 100 g across ingredients, preview the daily budget, then explicitly add or replace the existing daily value without a cloud lookup
- Offline GI food guide: a small curated set of peer-reviewed reference values with local search and filters, reachable from the carb calculator. A low GI does not imply few carbohydrates or keto suitability.
- Weekly tracking: waist, resting heart rate, sleep, stress, steps, and weekly notes; Today can remind you when the current or recent check-in is due and open the existing Week form
- Laboratory tracking: baseline and follow-up values, reference ranges, and changes over time
- In Laborwerte, “Laborbefund einfügen” accepts four tab-separated columns (Parameter, Wert, Einheit, Referenzbereich) for baseline entry. Parsing and preview happen locally before confirmation; confirmation replaces the baseline panel and retains existing follow-up values. Nothing is uploaded.
- Measurement schedules: configure the five objective morning measurements as daily, selected weekdays, or optional
- Today: schedule-aware completion count; completed scheduled entries collapse accessibly, while non-due measurements remain available. Historical and future dates keep the full entry layout
- Optional local-only Commitment Mode: progress through the existing experiment, the daily Ja/Teils/Nein answer, and a factual rolling adherence summary
- Trends: seven longitudinal charts, linear trend fitting, an experiment overview and data-quality summary, trend readiness, and a modeled current-period summary across 14 metrics
- Historical comparison: compare current and archived period trends descriptively, without ranking or claims of significance or causation
- Two-variable comparison: compare two selected values over time
- Medication tracking: medications and supplements, daily adherence, and dose-change history
- Doctor-agreed alert thresholds
- Tracking periods: extend an active period, archive a period, start a new period, regenerate archived reports, and compare the current period descriptively with an archived period
- Curated literature references are included in the doctor report
- Print: weekly A4 landscape fridge sheet, final doctor report, and saving as PDF through the browser print dialog
- Kept days: one entry is enough for a day to count. Heute shows the last seven days and welcomes you back after a gap
- Optional reminder in the morning, and in the evening while the day is empty
- Optional sync of all areas between devices through your own Dropbox
- Data safety: local storage, JSON backup and restore, browser-local recovery around backup import, CSV export, schema migration, backup reminders, and persistent-storage request where supported
- Installable PWA: home-screen installation, offline support, and GitHub Pages compatibility
- Automated Playwright regression tests
- GitHub Actions CI
