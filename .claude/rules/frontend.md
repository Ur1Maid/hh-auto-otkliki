---
paths:
  - "src/ui/**"
  - "src/electron-main.js"
  - "src/preload.cjs"
  - "src/lib/{dashboardData,dashboardActions,taskControl,liveStatus,spawnEnv}.js"
---

# Frontend / Electron rules

Applies to `src/electron-main.js`, `src/preload.cjs`, and everything under `src/ui/` — the current
vanilla panel (`src/ui/index.html` + `src/ui/app.js`) and the Vite + Preact renderer being built in
`src/ui/src/**` (M22–M26; design plan: `cloud-design-precious-puppy.md`).

## Main process (`src/electron-main.js`)
- **No HTTP server, no open port.** The renderer loads a local file via `loadFile`
  (electron-main.js:69) and talks to main exclusively over IPC channels `dash:*`
  (electron-main.js:193-199). Never add an HTTP listener or any other network surface to the panel.
- **Window hardening is load-bearing — never weaken:** `contextIsolation: true`,
  `nodeIntegration: false`, `sandbox: true`, preload bridge (electron-main.js:57-62);
  `setWindowOpenHandler(() => ({ action: 'deny' }))` and `will-navigate` → `preventDefault()`
  (electron-main.js:67-68). New windows/navigation stay blocked.
- **Prod loads offline.** Production always uses `loadFile` (today `ui/index.html`; after M22,
  `ui/dist/index.html`). A Vite dev-server (`http://127.0.0.1:5173`, relaxed dev-CSP) is allowed
  **only** behind an explicit `HH_UI_DEV=1` flag — never the default path.
- **Electron stays a devDependency.** CLI production behavior (`review.js`/`daemon.js`) must not
  depend on Electron being installed.
- **Spawning children:** every `spawn(process.execPath, …)` must pass `env: nodeSpawnEnv()`
  (spawnEnv.js:22-25) so children run as Node even when `execPath` is `electron.exe`
  (`ELECTRON_RUN_AS_NODE`). Never log the spawn env — it may contain `DEEPSEEK_API_KEY`.
- **Live semantics:** the panel starts tasks live-by-default by design (owner opt-out, 2026-07-01),
  but the strict gate stays: `live: body.live === true` in `handleStart`
  (dashboardActions.js:36) and `--live` appended only on `live === true` (taskControl.js). The
  backend default remains dry-run for CLI/tests — don't blur the two.

## Preload (`src/preload.cjs`)
- CommonJS on purpose (Electron loads preload via `require()`). `contextBridge.exposeInMainWorld`
  only; `window.api` is the renderer's **single** channel out (preload.cjs:9-22). No `fs`, no
  network, no Node globals leaked to the page.
- Keep the surface narrow: one method per IPC handler, payloads passed through verbatim. Adding a
  method = adding/reviewing the matching `ipcMain.handle` in main; never expose `ipcRenderer` raw.
- Subscriptions return an unsubscribe function (see `onLiveUpdate`, preload.cjs:17-21) — keep that
  pattern so views can clean up.

## Renderer (`src/ui/**`)
- **CSP stays strict in prod:** `default-src 'none'; script-src 'self'` (index.html:4). No CDN, no
  external fonts/scripts/styles, no remote images, no inline `<script>`. Vite bundles everything
  locally into `src/ui/dist/` (git-ignored).
- **Stack:** Vite + Preact + `@preact/signals`, all as `devDependencies` only. The project's
  runtime dependency stays Playwright alone — the renderer ships as built static files, and the
  Node backend never imports UI code.
- **State:** signals (`state/`) fed by `window.api.*`; the live block subscribes to
  `onLiveUpdate` (main pushes on mtime change, electron-main.js:207-233) — no extra polling loops
  in the renderer.
- **Styling:** design tokens only — components consume `var(--…)` from `design/tokens.css` via
  Cloud UI classes; no hardcoded colors in JSX/CSS components. Theme switches via `[data-theme]` +
  `localStorage` (client-only, no new IPC).
- UI text is in **Russian**, matching the existing panel and console UX.

## Privacy of UI data — numbers and statuses only
- The renderer receives **only numbers, enums/statuses, and timestamps**. `sanitizeEvent`
  whitelists events to `{status, at}` (liveStatus.js:95-101) — vacancy titles/URLs, message texts,
  resume/PII fragments, and the API key must never cross IPC into the UI.
- New IPC payload fields get the same whitelist treatment (sanitize in `src/lib/**`, cover with a
  test) — never pass raw heartbeat/log objects through.
- Explicit user-invoked exceptions are limited to the account editor described in `security.md` and
  assist-only `dash:assist` (owner-sanctioned 2026-07-23): manually pasted vacancy text goes to main,
  and only `{ok, source, account, score, draft}` returns. Resume/preferences remain main-only; the
  vacancy and draft are never persisted, logged, cached, or included in telemetry/live payloads.
  Assist metrics may expose only prepared counts/rounded score averages plus whitelisted
  `{applicationId, source, account, stage, score, at}` recent metadata from
  `logs/assist-events.jsonl`; no vacancy/resume/preferences/draft text or derived funnel stages.

## Verification
- JSX/renderer code is **not** covered by `node --test` (see `testing.md`). UI acceptance =
  `npm.cmd run ui:build` passes + `npm.cmd run electron` opens the window offline + manual visual
  check + DevTools Network stays empty (strict CSP, no external requests).
- Changes to `electron-main.js` / `preload.cjs` / spawn-env are backend-adjacent: keep
  `npm.cmd test` green and run `node --check` on edited `src/*.js` as usual.
