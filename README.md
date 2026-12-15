# Lift

A simple lift tracker for iPhone. Open it in Safari, tap Share → Add to Home Screen, and it works offline.

Each phone keeps its own data. Nothing is sent anywhere.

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
