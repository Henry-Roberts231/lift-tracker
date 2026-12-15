# Lift

A simple lift tracker for iPhone. Open it in Safari, tap Share → Add to Home Screen, and it works offline.

Each phone keeps its own data. Nothing is sent anywhere.

## Your data

- **Back up:** You → Back up. On iPhone this opens the share sheet: choose Save to Files (iCloud Drive keeps it safe).
- **Restore / new phone:** You → Restore from a backup, or "Restore from a backup" on the first screen of a fresh install.
  Restoring adds what's missing and keeps the newer copy of anything on both sides. It never deletes.
- **Old notes:** You → Import from notes. Paste the note; you check every name and every guessed line before anything is saved.
- The exercise library is [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain, `data/LICENSE-free-exercise-db`).

## How it's built

Plain HTML, CSS and JavaScript. No build step and nothing to install. Preact (screens), htm (templates)
and Dexie (on-phone storage) are copied into `js/vendor/` with their licenses.
The number font is Big Shoulders Display (SIL Open Font License, `fonts/OFL.txt`).

## Run it on your computer

```
python3 -m http.server 8765
```

Then open http://localhost:8765. `dev/check.html` runs the data-model checks (it uses its own test database).

## Publish a change

Commit and push to `main`. GitHub Pages updates the site within a minute.
When you change files, bump `VERSION` in `sw.js` so phones pick up the new version on their next launch.
