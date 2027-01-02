# Project instructions

- Keto-Protokoll is a privacy-first, offline-capable health-tracking PWA. It uses vanilla HTML, CSS and JavaScript, with most application code in `index.html`.
- Do not introduce a framework or major architectural refactor unless explicitly requested. Prefer small, focused changes and existing helpers over unrelated refactoring.
- Keep health data local. Do not add analytics, telemetry, remote storage, or external transmission of health data unless explicitly requested.
- The one exception, requested by the user, is the Dropbox sync in `sync.js`. It is off until the user connects their own Dropbox, and it talks to Dropbox only. Never send anything before that, and never log data, tokens or sign-in codes. The Dropbox app key in the code is public; an app secret must never be added.
- The second exception, chosen by the user, is the reminder in `erinnerung.js`. It is off until the user enters the address of their own sender (`erinnerung-sender/`), and it talks to that address only. It may send the push address, the time zone, the reminder times, the last day with an entry and, only if the user switched on the notifications of the fasting stopwatch, the moments at which the next ones are due. Never add a value, note or name to it, and keep values out of the text of a notification. The address holds a secret code: keep it out of backups, the sync and the repository.
- Preserve the localStorage key `ketoProtokoll_v1`. Keep existing stored data and backups compatible. Make schema changes through the existing migration mechanism.
- Do not put real personal health information in tests or repository files.
- Preserve PWA/offline behavior, GitHub Pages compatibility, and mobile and iOS usability.
- The areas Essen, Gym and Mahlzeit are separate pages (see README). Preserve their keys `ketoEssen_v1`, `gymlog.v1` and `mahlzeit.v1`. Add every new page or asset to the precache list in `sw.js`.
- Every new stored field or list needs a look at `RULES` in `sync-merge.js`: records in a list need a key there, or two devices overwrite each other. Raise `DATA_VERSION` in `index.html` and `sync.js` together. For a new field in Essen, Gym or Mahlzeit also raise `FILE_VERSION` in `sync.js`, or an older app can drop the field and sync that.
- `index.html` only reads Gym and Mahlzeit data, except when loading a backup. `sync.js` writes all areas. A damaged area must never block loading the protocol data.
- Keep `VERSION` in `index.html`, the `package.json` version, and the `CACHE_NAME` version in `sw.js` synchronized.
- Preserve both print outputs: the fridge sheet and doctor report.
- Medical functionality must distinguish data observations from diagnosis or medical advice. Do not invent medical thresholds; identify doctor-agreed thresholds as such.
- Meaningful bug fixes and features should include regression tests. Before completing a task, run relevant tests and then the full Playwright suite with `npm test`.
- At completion, report changed files, behavior changed, tests added or modified, test results, and remaining risks.
- Review the final diff for unrelated changes before committing.
