# VS Code — Browser Edition

A full **code editor that runs entirely in the browser** — no install, no build step, no backend.
Designed for Chromebooks, phones and shared computers: your workspace lives in the browser
(localStorage) and keeps working offline.

Built originally for Welbeck (GCTU, Computer Science — Cyber Security) so coding never stops
when the main laptop is unavailable.

---

## Quick start

```bash
npm start          # zero-dependency static server → http://localhost:8000
# or
node serve.js 8080
# or just open index.html (works from file:// too, Monaco falls back gracefully)
```

Deploy: any static host — the repo root is the site. `vercel.json` is included, so
`vercel deploy` (or importing the repo in Vercel) works with no configuration.

---

## What is included

| Area | Details |
| --- | --- |
| **Editor** | Monaco (the real VS Code editor engine) **bundled locally** in `vendor/monaco`, with an automatic CDN fallback and a built-in textarea fallback (line numbers, Tab-indent, comment toggle, scroll sync) if no engine can load. |
| **Files** | Create / rename / delete files & folders, nested paths (`src/app.js`), **drag & drop import** (text + images, stored as data URLs, previewed in-app), download, workspace backup (JSON), **ZIP export**, **single-file HTML export** (all CSS/JS inlined) and **shareable workspace links** stored in the URL hash. |
| **Preview** | Sandboxed live-preview iframe. `buildPreviewHtml()` inlines every workspace asset (`style.css`, `script.js`, `src/*.js`, even module scripts), so multi-file pages preview correctly with no server. |
| **Diagnostics** | Real Problems panel: JS `SyntaxError` + brace balance, CSS brace/comment checking, HTML tag balance, JSON parse errors. Click a problem to jump to the line. Wired to Monaco markers as well. |
| **Editing tools** | Find in file (Ctrl+F), find & replace (Ctrl+H), go to line (Ctrl+G), format document (Shift+Alt+F) for JS/CSS/HTML/JSON, command palette (Ctrl+Shift+P), quick open (Ctrl+P). |
| **Terminal** | `help`, `ls`, `cat`, `open`, `new`, `rm`, `mv`, `run`, `format`, `zip`, `share`, `find`, `clear`, `date`, `pwd`, `whoami`, `echo`, command history. |
| **Console** | Run a `.js` file and see `console.log/warn/error` output in the Output panel. |
| **Offline / PWA** | `sw.js` service worker (app shell + Monaco cache-first), `manifest.webmanifest`, installable app with icons, offline/online indicator, draft recovery, autosave to localStorage. |
| **Themes** | Dark+, Light+, High Contrast; editor font size, word wrap, minimap, sidebar/panel resizing, mobile layout. |

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl/⌘ + P` | Quick open file |
| `Ctrl/⌘ + Shift + P` | Command palette |
| `Ctrl/⌘ + F` / `Ctrl/⌘ + H` | Find / replace in file |
| `Ctrl/⌘ + G` | Go to line |
| `Ctrl/⌘ + /` | Toggle line comment (fallback editor) |
| `Ctrl/⌘ + S` then Tools | Share link / ZIP / standalone HTML |
| `Ctrl/⌘ + S` | Save (everything also autosaves) |
| `Ctrl/⌘ + B` / `` Ctrl/⌘ + ` `` | Toggle sidebar / terminal |
| `Shift + Alt + F` | Format document |
| `Alt + Z` | Toggle word wrap |

## Project layout

```
index.html            UI shell
assets/app.css        all styles (themes, layout, mobile)
assets/app.js         application logic (workspace, editor, preview, tools)
assets/icons/         favicon + PWA icons
manifest.webmanifest  PWA manifest
sw.js                 service worker (offline)
vendor/monaco/        locally bundled Monaco editor (works with no network)
serve.js              zero-dependency static server used by `npm start`
vercel.json           static deployment config
```

## Notes

* Everything is client-side. Files never leave the device unless *you* export/share them.
* Clearing browser data deletes the workspace — use **Export Backup** or **Export ZIP** first.
* Share links put the workspace in the URL fragment, so they are never sent to a server.
* `npm run check` runs syntax checks on the app, service worker and manifest.

MIT licensed.
