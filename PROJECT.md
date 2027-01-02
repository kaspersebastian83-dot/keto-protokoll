# Keto-Protokoll

## Purpose

Keto-Protokoll is a privacy-first personal health-tracking application for documenting a ketogenic diet trial over several weeks or months.

Its goals are:
- make daily tracking quick and low-friction
- visualize meaningful changes over time
- preserve user privacy and offline usability
- support structured discussion with a doctor
- generate useful printable summaries

It is a tracking and documentation tool, not a diagnostic system.

## Product principles

- privacy first
- health data stays local, unless the user connects their own Dropbox
- a day counts with a single entry; missed days are shown as a gap, never as a failure
- offline capable
- low-friction daily use
- mobile friendly
- understandable without statistical expertise
- cautious medical interpretation
- reliable over long tracking periods
- backward-compatible user data
- useful printable output

## Current architecture

The project intentionally uses a simple architecture.

Main components:

- `index.html`
  - application HTML
  - CSS
  - vanilla JavaScript
  - most application logic

- `sw.js`
  - service worker
  - offline caching

- `manifest.json`
  - PWA configuration

- `tests/`
  - Playwright regression tests

- `.github/workflows/test.yml`
  - GitHub Actions CI

- GitHub Pages
  - production deployment

There is currently no frontend framework and no build step for the application itself.

The single-file application architecture is intentional for now. It should only be refactored when it materially limits reliability, testing, maintenance, or future development.

## Data storage

Application data is stored in browser localStorage.

Storage key:

`ketoProtokoll_v1`

Important stored data includes:

- settings
- daily measurements
- weekly measurements
- laboratory values
- medications
- medication adherence
- dose changes
- alert thresholds
- tracking periods
- archived periods
- literature reading state (legacy; retained for backup compatibility, no longer shown)

Schema upgrades use the existing migration mechanism.

Existing user data and older compatible backups should be preserved whenever possible.

## Current major features

### Daily tracking

Includes:

- weight
- fasting glucose
- blood ketones
- blood pressure
- pulse
- carbohydrates
- energy
- hunger
- diet adherence
- symptoms
- notes
- medication adherence

Blood pressure supports two morning measurements and derives a daily value for existing charts, trends, reports and alerts.

The five objective morning measurements can be scheduled daily, on selected weekdays, or marked optional. On the actual current day, Today emphasizes scheduled measurements, shows their completion count, and lets completed entries collapse into accessible disclosures. Non-due measurements remain available under additional measurements. Historical and future dates retain the full-entry layout.

### Weekly tracking

Includes weekly and Garmin-related measurements such as:

- waist
- resting heart rate
- sleep
- stress
- steps
- notes

When due, Today can remind the user about the current or recent weekly check-in and link to the existing Week form. It does not duplicate that form.

### Laboratory tracking

Supports:

- baseline values
- follow-up values
- reference ranges
- change over time

### Trends and summaries

Includes:

- seven longitudinal charts and the existing linear trend calculations
- an experiment overview with elapsed-period status and data-quality/data-basis summaries
- trend-readiness information and a modeled trend summary for the current period across the same 14 numerical metrics
- historical comparison of the current period with an archived period
- the existing two-variable comparison chart
- descriptive observations from recorded data to support doctor discussion

Modeled endpoints are descriptive estimates, not individual first or last readings. Historical comparison does not rank periods. These summaries do not claim statistical significance or causation.

### Medication tracking

Includes:

- medications
- supplements
- daily adherence
- dose-change history

### Doctor discussion support

Includes:

- doctor-agreed alert thresholds
- recorded-data observations
- questions for a medical consultation
- final doctor report

The application must not present generated observations as diagnoses.

### Print output

Includes:

- weekly A4 landscape fridge sheet
- final doctor report

### Data safety

Includes:

- JSON backup
- backup restore
- CSV export
- schema migration
- backup reminders
- persistent-storage request where supported
- a browser-local recovery snapshot around backup import, with lifecycle-safe import and recovery behavior

### Tracking periods

Users can:

- extend a current period
- archive a period
- start a new period
- regenerate reports for archived periods
- compare the current period descriptively with an archived period

### Literature

Curated references are listed in the doctor report. The separate Literatur tab and reading-progress view were removed in 1.11.0; stored reading state is kept untouched for backup compatibility.

### PWA

The application can:

- be installed to a home screen
- operate offline after initial loading
- run through GitHub Pages

## Testing

The project uses Playwright regression tests.

Important coverage includes:

- daily entry
- blood pressure
- plausibility checks
- medication tracking
- laboratory values
- backup and restore
- data migration
- period handling
- measurement scheduling
- Today completion behavior
- weekly check-in reminders
- experiment overview and data-quality summaries
- experiment trend summaries
- historical period comparison
- archive migration and archived reports
- trend calculations
- comparison charts
- literature
- print output
- PWA behavior
- alert thresholds
- version synchronization

GitHub Actions runs tests on pushes and pull requests.
CI covers Chromium, Playwright WebKit, and focused iPhone 13 emulation in mobile WebKit. Linux WebKit coverage does not replace testing on a physical iPhone or Safari on macOS.

## Development workflow

Preferred workflow:

1. discuss and define one coherent change
2. create a dedicated branch
3. inspect the existing implementation
4. implement the smallest robust solution
5. add or update regression tests
6. run focused tests
7. run the full Playwright test suite
8. review the diff
9. push the branch
10. create a pull request
11. review the pull request
12. merge into `main`

`main` should represent the known-good production version.

## Things that must remain reliable

- existing stored user data
- backup restore
- schema migration
- offline use
- PWA installation
- GitHub Pages deployment
- mobile and iOS usability
- print output
- trend calculations
- medication history
- archived tracking periods
- version synchronization

## Current development priorities

### Priority 0 — Project infrastructure — COMPLETE

- [x] Add `AGENTS.md`
- [x] Add `PROJECT.md`
- [x] Update `README.md`
- [x] Review obsolete development branches
- [x] Adopt feature-branch and pull-request workflow

### P1 — Historical correctness and data safety — COMPLETE

Established privacy and release safeguards, archived-state migration, medication lifecycle history, dated goals and doctor-agreed thresholds, backup and recovery hardening, and WebKit/mobile regression coverage.

### P2 — Measurement schedule and low-friction Today UX — COMPLETE

Added configurable measurement schedules, the schedule-aware Today view, the weekly check-in reminder, and mobile/accessibility polish.

### P3 — Experiment overview and longitudinal summaries — COMPLETE

- P3.1: experiment overview and data-quality foundation
- P3.2: current-period trend summary
- P3.3: historical period comparison

P3 provides descriptive analysis only. It does not add diagnostic, causal, ranking, or health-scoring behavior.

### P4 — Analysis presentation, commitment, food reference, and comparison UX — IN PROGRESS

Purpose: improve how existing analysis is presented and explored, and support completion of a finite user-chosen experiment, without changing the underlying health interpretation model.

#### P4.1 — Chart readability and context — COMPLETE

The seven fixed Verlauf charts now show titles, units, plotted-value counts, configured-period and observation context, clearer empty states, a non-color BP series distinction, readable narrow-screen chart scrolling, and accessible descriptions. Chart mathematics and medical interpretation are unchanged.

#### P4.2 — Historical comparison visualization — COMPLETE

Potential goals include visual presentation of current and archived-period trends using P3.3 period and cutoff semantics. The presentation should avoid winner/better/worse framing and should not imply equal observation windows when they differ. This is a visualization extension of P3.3, not new medical analysis.

#### P4.3 — 90-Day Commitment Mode — COMPLETE

Optional Commitment Mode uses the existing experiment timeline and daily Ja/Teils/Nein self-assessment. It adds local-only personal context, factual progress and 28-day counts, neutral milestones, and a gentle response after a difficult day. It does not change medical targets or analysis.

#### P4.4 — Carb Budget / Carb Calculator — COMPLETE

The local calculator uses EU-label carbohydrates per 100 g to total multiple ingredients and preview the selected date's remaining budget. Transfer explicitly adds to or replaces the existing daily carbohydrate value. Ingredient drafts stay temporary; favorites are deferred to P4.4.1.

#### P4.5 — GI Food Guide — COMPLETE

The bundled, offline GI guide contains a small curated set of sourced review means and identified tested products. It supports local search and filters and is reachable from the carb calculator. GI describes carbohydrate quality, not carbohydrate quantity or keto suitability. The guide does not change user data, reports, exports, or the calculator.

#### P4.5.1 — Laboratory baseline import — COMPLETE

The Labor view accepts a locally pasted, four-column tab-separated panel. It previews deterministic parameter matches and new rows before confirmation, then replaces the current baseline panel while retaining follow-up values. Parsing stays in the browser; no report text or laboratory values are bundled with the app.

#### P4.6 — Two-variable comparison UX — PLANNED

Potential goals include improving the existing Wert A / Wert B workflow, selected-variable context, axis and unit labels, mobile presentation, and empty or insufficient-data states. Correlation coefficients, significance testing, and causal interpretation are out of scope; they would require a separately defined evidence/statistics phase.

#### P4.7 — Analysis accessibility and final polish — PLANNED

Potential goals include keyboard and accessibility review, responsive behavior, screen-reader-friendly labels, print/screen consistency where relevant, and consistency across overview, summary, charts, and comparison views.

The remaining planned P4 subphases are roadmap directions. Each must be inspected and scoped before implementation. Their bullets are not committed requirements.

Glycemic load calculation remains a possible later feature; it is not part of P4.5.

#### Liquid Glass visual redesign (1.11.0) — COMPLETE

Presentation-only restyle: translucent glass panels over a soft gradient background, a floating icon tab bar (docked at the bottom on phones, sticky at the top on wider screens), capsule buttons and segmented controls, with light/dark support and opaque fallbacks for reduced transparency. Data, analysis, and both print outputs are unchanged.

#### Verlauf: charts first (1.11.0) — COMPLETE

Verlauf now opens with the seven fixed charts, each showing the modeled trend delta from the summary beside its title. The trend summary follows with the delta emphasised; the period overview is compact, and historical comparison (when no archive exists) and the data basis start collapsed. Screen charts are drawn for the current width class and no longer scroll sideways on phones; they use three grid lines, a soft area under single series and an emphasised last point. Chart mathematics, trend calculations, wording limits and print output are unchanged.

#### Usability pass (1.12.0) — COMPLETE

The header no longer repeats the version. On phones the day grid is replaced by a progress bar; tapping it reveals the full grid, and the grid stays where it navigates (Heute, Woche). On wider screens the grid is always shown there. Plain number rows in Heute and Woche keep label and field on one line on phones, while scales, segmented controls and the carbohydrate row still stack. Einstellungen is ordered by frequency of use (Zeitraum, Backup, Medikamente stay open; Messplan, Grenzwerte, Commitment, Neuer Durchgang and Alles löschen start folded, with a short status where useful); medication rows render as cards on phones.

Which sections are open is a device-only view preference stored under `ketoProtokoll_ui`. It contains no health data, is not part of backups, and is removed by "Alles löschen". Tests run with all sections open via `gotoApp`; the default view is covered by tests that pass `{ defaultView: true }`. No function, data field, or print output was removed.

#### Trend card and morning check (1.13.0) — COMPLETE

Heute opens with a "Seit Start" card: three values (default weight, ketones, systolic blood pressure; changeable via "Anpassen", up to three) with the latest stored value, a small line of the values so far, and the modeled trend delta that Verlauf already calculates. Before a trend exists the card says so instead of showing a number. Tapping a tile opens Verlauf. The chosen values are a device-only view preference in `ketoProtokoll_ui`.

"Morgen-Check starten" walks through the measurements that are due today and still open, one per screen: weight on a scale and blood pressure with pulse on a monitor (since 1.27.0), glucose and ketones in a large number field. It writes the same day fields as the form, uses the same plausibility hints (an implausible value needs a second confirmation, a weight outside 30 to 250 kg is refused), and the doctor-agreed limits are checked as before. It is offered only for today and only while something is open; the form stays for everything else.



#### Data safety (1.14.0) — COMPLETE

- Unreadable stored data (broken JSON, or JSON that is not a state object) is no longer overwritten by the next save. It is kept under `ketoProtokoll_corrupt_<timestamp>`; Heute shows a warning with download and "Backup laden", and Einstellungen → Backup lists kept copies with download and delete. If no copy fits, saving is blocked until the original has been downloaded. "Alles löschen" removes kept copies.
- Two open tabs: a save in another tab is loaded via the `storage` event, keeping text currently being typed. As a second guard, `persistState` refuses to write when storage differs from the last read or write, loads the newer data and says so.
- iPhone print tip: home-screen apps have storage separate from Safari, so the tip explains the backup route and offers a backup button.

#### Weekly recap (1.15.0) — COMPLETE

Woche shows "Rückblick Woche N" for every started week: weekly means of the daily values and the weekly values, each with the difference to the week before; recorded vs due measurements up to today; plan adherence; symptoms; medication intake. Plain weekly observations without judgement of direction. A complete weekly check-in folds away (remembered only when the user taps it). On Heute, in the first three days of a new week and only after that week's check-in is complete, a card links to the recap; opening or hiding it is remembered per device and per round.

#### Report: summary first and an in-app view (1.16.0) — COMPLETE

"Laborwerte" follows "Verlauf im Überblick" directly, so trend changes and lab results start on page 1; report tables are slightly more compact on paper. "Bericht ansehen" on Drucken shows the same report full-screen in the app, always as a light page, with Drucken and Schließen; on narrow screens the lab unit moves next to the name (screen only). The tab bar's selected tab sits under a sliding liquid-glass lens (decorative only, solid pill with reduced transparency).

#### 7-day weight mean, event markers, days within agreed limits (1.17.0) — COMPLETE

- The weight chart shows single readings as dots and the 7-day mean of stored weights (at least three in seven days) as the line, on screen and in print. The weight tile and the morning check show the mean and its weekly change. A plain moving average, not a forecast.
- Optional day field `ev` (event, max. 40 characters, quick chips) — additive like `note`, no schema change — shown as dotted markers in every drawn fixed chart, in the weekly recap and in the report. Marker labels run down inside the chart.
- For BP, glucose and pulse: days with a value whose readings all stayed within the doctor-agreed limits valid on that date; a BP day counts only when a recorded component has its own limit. Shown in Verlauf, the weekly recap and the report; nothing without agreed limits.

#### Milestones toward a personal weight goal (1.18.0) — COMPLETE

Optional goal in Einstellungen → "Persönliches Ziel": a target weight the user sets (or agreed with the doctor) and a step size (1, 2, 2,5 or 5 kg); the app never proposes a value. Stored as `settings.goal` = `{weight, step}` or `null`, additive and normalized on every load. Start = mean of the first three weights of the round; milestones sit on multiples of the step, the goal last; a milestone is reached when the 7-day mean is at or beyond it and keeps the date first reached. A goal equal to the start counts as reached at once. Shown on Heute below "Seit Start", in the morning check when one is reached that morning, and as one line in the report.

#### Energy and hunger as a colour bar (1.19.0) — COMPLETE

The 1–5 buttons for Energie and Hunger are replaced by a draggable bar (`role="slider"`) with a glass thumb. Dragging or tapping snaps to the nearest whole step; stored values stay integers 1–5, so existing data and all analysis are unchanged. The value is saved once on release; a cancelled pointer (the page scrolled) restores the previous value. Keyboard: arrows, Home/End, Delete. A × clears the value; its space is always reserved so the bar never changes width mid-drag. The colour runs red → orange → green toward the better end of the user's own rating (more energy, less hunger), with an empty state "ziehen oder tippen".

#### Combined app: Essen, Gym and Mahlzeit (1.20.0) — COMPLETE

- One switcher leads to four areas. Gym and Mahlzeit are copies of the standalone apps with their original storage keys; Essen is new.
- Essen holds the week plan, the Sunday prep steps, recipes and a shopping list. Prices are integer cents, entered for the listed amount and remembered; totals name missing prices instead of presenting a partial sum as the full cost.
- Heute shows the meals of the day, what to thaw in the evening, and the state of the shopping list, Gym and Mahlzeit. Ticking a meal never changes a day value; an explicit button enters or replaces the carbohydrates.
- Backups carry the other areas in an additive field `bereiche`, which is removed before the protocol data is checked, so `dataVersion` is unchanged. A damaged area is named and left out. A running gym session stays on its device. "Alles löschen" covers the protocol only.

#### Shared visual redesign (1.21.0) — COMPLETE

- All four areas share one look, defined in `bereiche.css`: a white sheet at the top, soft pill rows, blue and green tones, the Inter font (served locally) and a dark version. Pages only add their own layout. Change colours there, not in the pages.
- A ribbed orb (`orb.js`) at the top of each area shows progress: today's measurements and meals, prep steps, shopping, gym sessions or sets, and days without fast food. It only counts what is already stored and makes no health assessment.
- On Heute, four rows next to the orb replace the Gym and Mahlzeit links in the plan card.
- The dark confirmation and red "Befund" screens in Mahlzeit keep their own look on purpose. Both print outputs keep their old fonts and colours.

#### Calmer screens (1.22.0) — COMPLETE

- The user found the app overwhelming, so every screen shows less at once. Nothing was removed: each function is one tap further in. Keep it that way when adding features: a new section starts closed and shows one short status.
- Heute shows the orb, the Morgen-Check button and one line per section (Messungen, Mahlzeiten, Medikamente, Über den Tag, Fortschritt) with its count. Opening a section closes the others; "Alles aufklappen" keeps them all open (`ui.dayAll`, device only). Seit Start, Etappenziele, the commitment, the weekly recap card, Training and Mahlzeit are in Fortschritt, which names news in its status.
- Agreed-limit alerts, unreadable data and the backup reminder are never folded away.
- The tab bar had Heute, Woche, Verlauf and Mehr (Labor, Drucken, Einstellungen); 1.24.0 replaced it with one bar for all parts. The day line in the header opens the day grid and the date picker.
- Verlauf lists the charts with their change and opens the weight chart; all sections in Einstellungen start closed. The choice is kept per device.
- Essen, Gym: later days, storage notes, prices, past sessions and the exercises that are not next start closed. Prices in the shopping list appear on request; the total stays once a price is known.
- Boxes, tints and shadows are gone; sections are divided by a hairline. Only the tab bar floats.

#### Dropbox sync (1.23.0) — COMPLETE

- Optional, off by default, in Einstellungen → "Abgleich mit Dropbox". Sign-in runs in the browser without a server or secret (OAuth with PKCE). The app can only reach its own folder in the user's Dropbox.
- All four areas are kept in one file, `/keto-protokoll.json`, in the format of a backup file. It is not encrypted by the app.
- `sync-merge.js` compares both copies with the last common version, field by field. Entries of the same day from two devices are combined; if both changed the same value, the later change of that area wins. Entries written into the old round while another device started a new one go into the archive.
- A sync that would remove many entries asks first. Damaged local data is never sent, and an unreadable or newer file in Dropbox is never overwritten. An upload only succeeds if the file is unchanged since it was read.
- Heute shows a notice only when the user has to act or nothing was synced for three days. A sync in the last seven days counts as a backup for the backup reminder.
- A running gym session and view preferences stay on their device. "Alles löschen" disconnects the device and leaves the file and other devices unchanged.
- Not covered by tests: the real Dropbox service. The tests use a stand-in for its API.

#### One path through the app (1.24.0) — COMPLETE

- The user wanted the app more coherent, with a clear path through each part. Every page now has the same frame: the title names the part, small tabs under the title name its views, and one bar at the bottom (`leiste.js`) leads to Heute, Essen, Training, Verlauf and Mehr (Drucken, Einstellungen, Mahlzeit). The row of area names at the top is gone.
- Verlauf holds Diagramme, Woche and Labor. Another page reaches a view through the address (`index.html#verlauf`, `#woche`, `#labor`, `#drucken`, `#einstellungen`); the name is removed again, so a reload starts on Heute.
- Heute is a path in the order of the day: Messungen, Medikamente, Mahlzeiten, Training, Über den Tag and, when due, the Wochen-Check-in. Each step has a mark (green done, blue next). The head names the next step with one button: start the morning check, tick the next meal, open the step. The next step is the first open one from where the user already is, so a skipped step never blocks the day; when all later steps are done, the open earlier one comes back. Training shows its state and is never demanded. Fortschritt is not a step and sits below the path.
- Essen and Training open the same way: orb, what comes next, one button. Essen's tabs follow the week (Woche, Einkauf, Vorkochen, Rezepte); one or two days before the prep day the week points to the shopping list, and each list ends with a line to the next step.
- Training is in German like the rest (Einheit, Satz, Wdh., Pause), with a decimal comma for shown weights. Stored data, ids and the export format are unchanged.
- Mahlzeit keeps its order flow; the order bar appears with the first item and sits above the bar of the app.
- 1.24.1: the user wanted the main categories a bit more highlighted. The names in the bar are larger and in the text colour instead of grey, the open part has a stronger tint (`--here`), the tabs under the title and the section headings are slightly larger and bolder. Still no boxes or extra colours.
- 1.24.2: fixes from clicking through the whole app. Heute moves on when the app comes back on a new day, so a morning weight is not saved to the day before. Garmin steps typed as 8.500 are stored as 8500. "Bericht ansehen" of an earlier round shows the report in the app instead of opening the print dialog. A change that rounds to nothing is ±0 in the report, not −0. In Training a tap on the rest bar skips the rest, and the next set of the exercise in progress is marked. The comparison with an earlier round starts closed. Texts say Training instead of Gym; keys and file format are unchanged.
- 1.24.3: weights in Training need typing only once. The prefill from the last session already existed, but a weight typed into one set stayed there, and a set ticked without a weight came back as 0. Now a typed weight also goes into the later open sets that had the same weight or none, and a missing weight is taken from the nearest set of that session or left empty. Stored data is unchanged; only ticked sets are saved, as before.
- 1.24.4: bug fix sweep, each fix has a test in `tests/bug-sweep.spec.js`. Numbers with further digits behind them (1.234,5 or 120/80) are refused instead of cut off; sleep can be typed as 7:30 or 7h 30min. A tap on a button saves the field being typed in first, because on an iPhone the field stays focused and the text went to the newly opened day. Talking points in the report judge a running round by the days so far, not the planned ones. A dose change entered later for an earlier date no longer replaces the current dose. Lab text like 6.200 gives no change or mark because it is ambiguous; ranges with – or ≤ are checked. Training refuses damaged files before replacing anything. The service worker fetches new files past the browser cache and answers folder addresses from its own files. Heute and Essen move on at midnight while open. Stored data and keys are unchanged.
- 1.25.0: liquid glass look, wanted by the user (reference: rdev/liquid-glass-react). See the next section.
- 1.25.1: full sweep, each fix has a test in `tests/full-sweep.spec.js`. A price or budget typed in Essen is saved when a button or link is tapped and when the app goes to the background; Safari dropped it before. Glass has no blur on paper, where it laid a white veil over the first page of the shopping list. Buttons that cannot be used yet look disabled. The week choice under Drucken shows its date. Sections opened from a link land at the top on wide screens. Set fields and ticks in Training have names for screen readers (Training 1.6.4).
- 1.26.0: polish after the rules in ibelick/ui-skills, shown to the user before it was built; tests in `tests/ui-polish.spec.js`. On a phone each lab value is a block with labelled fields instead of a table that ran off the screen. Fields and buttons are at least 44 px high, and medication and lab fields have 16 px text, below which an iPhone zooms in on focus. Number fields line up whatever their unit. Entered measurements have the same arrow as every other section. The backup reminder has a plain button, so the next step is the only filled one on Heute. Training without a history shows one explanation and one button (Training 1.6.5). Sheets in Mahlzeit no longer blur the page behind them. Rules against springs, gradients and glow were not followed, because the user wants the glass look.
- 1.27.0: devices for entering values, wanted by the user because typing numbers is no fun, tried as a draft before it was built; tests in `tests/geraete.spec.js`. In the Morgen-Check, weight is set on an analog scale (turn the dial, foot pads for 0.1 kg, or type) and blood pressure on a monitor (swipe the digits, plus and minus keys, or type). The device's `<input>` holds the value, so checks, warnings and stored fields are the same as before, and `geraete.js` stores nothing. If the script is missing, the plain fields appear. Both start at the last value; the button names what it will store, and blood pressure or pulse values that were not set by hand look paler and need a second confirmation. The pulse is entered on the monitor when both are due. A minute is counted down between the two readings. After saving, the step shows the 7-day mean or the mean of both readings and a row of the last seven days, which counts days measured, not the number. The monitor gives no rating of the values. The clicking sound is on by default and can be switched off (`ui.ton`, device only). The form on Heute keeps its number fields. The waist can be set on a tape measure: "Maßband anlegen" in the row Bauchumfang of the weekly form opens a dialog in which the tape is pulled to the brass end (half centimetres), the pockets change it by 0.1 cm, and typing works too (40 to 200 cm). It stores the same `waist` of the open week, and the field in the form stays. The figure follows the tape; after saving, a dotted outline shows the first value, and a row of weeks counts weeks measured, not the number. A button that renames itself keeps its text node (`renameButton`), because Safari drops a tap when the node is replaced between press and release.
- 1.28.0: 15 fixes from a review of the interface, chosen by the user; tests in `tests/interface-review.spec.js`.
  - Values: when the app asks whether a number is right, the button is renamed to "Trotzdem eintragen" and ignores taps for 0.7 seconds (`holdButton`), so that one double tap cannot answer the question. A weight outside 30 to 250 kg is refused on the scale and on Heute; values stored earlier stay and keep their hint. The tape measure asks about a step of more than 10 cm (`WAIST_JUMP`, a check for typing mistakes, no medical limit). Changes of lab values and of the weight in the report have no colour, because whether a rise is good depends on the value.
  - Layout: on a low screen (phone held sideways) the device stands left and the buttons right. Answers on Heute get the width of their words above 450 px. Medicines are blocks at every width, lab values up to 680 px. The tabs at the top use the dense glass (`--lg-strong`). The comparison chart has a narrow form for the phone. Chart axes have round marks (`axisMarks`).
  - Keyboard and screen reader: in Mahlzeit the page is `inert` while a sheet, the question, the lab or the result lies over it, and the focus returns to the button that opened the sheet. The rest card in Training is a button. "Haken entfernen" in Vorkochen asks first.
  - Wording: Energie, Hunger and Stress show "(Skala 1–5)" or "(Skala 0–100)" instead of the range as a unit. "Commitment" is now "Vorsatz" in the interface; stored keys are unchanged.
- 1.29.0: nudges, wanted by the user because the app looked good but they did not get themselves to use it; tests in `tests/erinnerung.spec.js` and `tests/erinnerung-sender.spec.js`.
  - Easier start: one entry makes a day count. Heute asks an empty day for the weight only, shows the last seven days as dots and welcomes the user back after two missed days. There is no streak on purpose, so a gap breaks nothing. The plan and its counts are unchanged, because measurements may be agreed with the doctor.
  - Reminder: GitHub Pages cannot send push messages, so a Cloudflare Worker in the user's own account does (`erinnerung-sender/`). It makes its own keys on the first visit. The push is empty; `sw.js` chooses the words from a small note in the cache `keto-erinnerung`, and they name no value because they show on the lock screen. An iPhone demands a notification for every push, so the sender has to know whether the day is empty.
  - A tap on the reminder opens the scale (`#morgen-check`), in the evening the short diary (`#abend`).
- 1.30.0: a timer for intermittent fasting, wanted by the user and wanted as an analog stopwatch; tests in `tests/fasten.spec.js`.
  - It is the tab Fasten in Essen. The red hand goes round once in 24 hours, the small dials show minutes and seconds, and a green mark shows the goal (12, 14, 16 or 18 hours). The crown and the button below it do the same. Heute shows a line while a fast is running.
  - Stored in `ketoEssen_v1`: `fasts` (`id`, `start`, `end` in ms, `goal` in hours; no `end` means running) and `fastGoal`. The watch is always worked out from these times, so it is right after the app was closed. Only the fast that started last can be running. Under a minute is taken as a slip and not kept; a stop can be taken back for 15 minutes; start and end can be corrected.
  - The start or end of a fast makes a day count, like any other entry. `DATA_VERSION` is 8 and the file in Dropbox has version 2 (`FILE_VERSION` in `sync.js`), because an older app would drop the fasts and the sync would then delete them everywhere. The file needs its own version: the data keeps its old number until Heute has been opened once.
  - On purpose there are no claims about what happens in the body after how many hours, no streak and no judgement of a short fast.
- 1.31.0: two notifications for the stopwatch, wanted by the user ("start eating", "start fasting") and wanted adjusted together with it; tests in `tests/erinnerung.spec.js` and `tests/erinnerung-sender.spec.js`.
  - There are no times to set. `KetoPlan.fastMoments` works them out from the fasts: the goal of the running fast, or the end of the time to eat (last end plus 24 hours minus the goal). A start that was let pass rolls on to the same time the next day, whenever the app is opened. Every change of a fast or the goal is sent to the sender.
  - The switches are at the stopwatch (Mitteilungen) and belong to the device (`eat`, `fast` in `ketoErinnerung_v1`). Off at first, and until then the sender hears nothing about fasting.
  - The sender gets `fasting: {eat, fast}` (ms or null) with `/on` and `/kept`. Each moment rings once, whether or not the day has an entry. An answer without `fasting: true` comes from an older sender; the app then says that it needs an update and asks again at every check.
  - The push stays empty. `sw.js` knows from the moments in its note that a push is about the stopwatch, and crosses the moment off, because the evening reminder can ring in the same minute.
- Line breaks use `text-wrap-style`, not `text-wrap`: the shorthand cancels `white-space:nowrap`.
- Keep it that way: a new view becomes a tab of its part, not a new entry in the bar; a new daily task becomes a step of the path with a count.

#### Liquid glass (1.25.0) — COMPLETE

- Only what floats is glass: the bar and its menu, the tabs, the summary in Einkauf, the rest timer and the order bar. Dialogs are solid with a glass rim: a blurred dialog over a blurred page took three times as long per frame, and nothing of it shows through a form. Lists and values stay flat on the page, as in 1.22.0. A soft blue and green light behind the page gives the glass something to show. It is a repeating background of `body`, not a fixed layer: a fixed one doubled the time per frame while scrolling in WebKit without a graphics chip.
- `.glass` in `bereiche.css` draws it: `::before` is the blurred pane, `::after` the lit rim. The blur must not sit on the element itself, or glass inside glass (the menu in the bar) no longer sees the page.
- The open part lies under a lens that holds a larger blue copy of the bar. It slides between parts, also across pages (the last position is in `sessionStorage`, key `leiste`), and can be dragged to a part.
- `glas.js` adds what CSS cannot do: measuring the lens of the tabs, turning the light on the rim while scrolling, and bending the background at the edge. Bending uses an SVG filter in `backdrop-filter`, which only Chromium supports; Safari and Firefox keep blur, light and lens. The React library itself is not used, because the app has no framework or build step.
- With reduced transparency or increased contrast all glass becomes solid; with reduced motion nothing slides. Both print outputs are unchanged.

### Later possibilities

Uncommitted possibilities include an evidence/library refresh, onboarding/help improvements, import/convenience features, continued mobile refinement, and optional deeper statistical analysis only after explicit statistical and medical design review.

The project does not promise diagnosis, personalized treatment advice, automatic health scoring, causal inference, or predictive disease models.
