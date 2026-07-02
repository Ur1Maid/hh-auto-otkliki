---
name: verify-ui
description: >-
  Verify the Electron control panel after a renderer/main-process change: ui:build, launch the app
  offline, visual check in both themes, and confirm the strict CSP / no-network invariants. The UI
  analog of verify-live-flow — use before trusting any change under src/ui/**, electron-main.js, or
  preload.cjs.
---

# Verify the Electron panel (build + launch + CSP)

JSX/renderer code is not covered by `node --test` (see `rules/testing.md`) — the panel is verified
by building and looking, with the security invariants checked explicitly.

## 1. Build
```powershell
npm.cmd run ui:build     # Vite → src/ui/dist/ (git-ignored), relative ./assets/ paths
```
Gate: build exits 0 and `src/ui/dist/index.html` exists. Backend-adjacent edits
(`electron-main.js`, `preload.cjs`, `src/lib/**`) additionally need `node --check <file>` +
`npm.cmd test` green.

## 2. Launch offline (prod path)
```powershell
npm.cmd run electron     # loads dist/index.html via loadFile — no dev server
```
Gate: window opens with the Preact app rendered, `window.api` bridge alive (status row shows it),
zero console errors.

**Known trap (instinct: ralph job-object):** an Electron GUI often cannot start from inside an
agent/headless session (Windows job object kills GUI spawns; `cmd start` → Access denied). If the
window can't be launched from your session, fall back to the established harness: headless Chromium
over the **built** `dist/` with a `window.api` stub matching the preload contract exactly — that's
how M22.4–M22.6 acceptance ran (15–28 checks per task). Say explicitly which mode you used; a real
`npm run electron` by the user is still the final word.

## 3. Visual check (both themes)
- Navigate all sections via the sidebar; hash routing works; garbage hash falls back to dashboard.
- Toggle the theme: light/dark palettes both apply, survive a reload (`localStorage`).
- Toasts render and close; no dead buttons in the checked views.

## 4. Security invariants (every UI verification)
- **CSP strict in prod:** `dist/index.html` keeps `default-src 'none'; script-src 'self'`; no
  inline `<script>`, no CDN/remote asset URLs anywhere in `dist/`.
- **No network:** DevTools Network shows only `file://` resources (dev-server allowed only under
  `HH_UI_DEV=1`, and only `127.0.0.1:5173`).
- **No PII in the renderer:** live/metrics payloads are numbers/statuses/timestamps only — no
  vacancy titles/URLs, message texts, or resume fragments (see `rules/frontend.md`).
- `contextIsolation`/`sandbox`/`will-navigate` blocks untouched (`rules/security.md`, Electron
  section).

## Report
State what was verified in which mode (real Electron vs headless harness), pass/fail per gate, and
any console/Network anomaly verbatim. Don't claim "открывается и работает" without having launched
one of the two modes.
