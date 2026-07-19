---
name: packaged-app-env-in-userdata
confidence: 0.95
created: 2026-07-06
tags: [electron, packaged, env, deepseek, apply, review, userdata, silent-exit]
---

# Action
The **packaged** panel (installed `HH-Auto-Otkliki.exe`) reads `.env`, `config/accounts/**`,
`.hh-session/**`, `logs/`, `data/` from **userData**, NOT the repo. `packagedPaths.js` sets
`HH_STATE_DIR=app.getPath('userData')` in the packaged build; `config.js` uses
`envPath = join(stateRoot, '.env')`. A system process environment is also valid.

Consequence: putting the DeepSeek key only in the repo `.env` does **nothing** for the
installed app. `userData\.env` must contain `DEEPSEEK_API_KEY` or every **apply** run dies.

# Evidence
Prod 2026-07-06 (<account>, installed app): "Старт → браузер не открывается, процесс сразу
умирает." Root cause: `userData\hh-application-assistant\.env` was **missing**. The apply
chain is panel → `daemon.js --task apply` (child) → `review.js` (grandchild, `spawnNode`).
`review.js` does a **hard `process.exit(1)`** at startup when `DEEPSEEK_API_KEY` is empty
(review.js:2007) — BEFORE `launchBrowser` and BEFORE writing any `logs/status/*__apply.json`
heartbeat → the grandchild vanishes with zero panel feedback ("instant death, no browser").

Why only apply broke: **messages/resume degrade gracefully** without the key (in-daemon
Playwright, replies just go to manual — that's why 149 threads processed fine and the user
only noticed applies). Only apply spawns `review.js`, and only `review.js` hard-exits.

The historical workaround copied the repo `.env` into userData; do not repeat that pattern in
installer code because it can package or expose real secrets. The secure fix excludes `.env`
from electron-builder and removes any seed-copy block. Provision `<userData>\.env` separately
or set `DEEPSEEK_API_KEY` in the system process environment. Verified by replaying the exact
grandchild via the packaged exe in dry-run:
`ELECTRON_RUN_AS_NODE=1 HH_STATE_DIR=<userData> HH_BROWSER_CHANNEL=chrome
 "<install>\HH-Auto-Otkliki.exe" "<install>\resources\app\src\review.js" --accounts <account>
 --text DevOps --area 1 --limit 1 --dry-run --manual`
→ before: `Нет DEEPSEEK_API_KEY` exit 1; after: collected 100 vacancies, scored 85/100,
apply heartbeat `state: ok`.

# Examples
Reproduce/inspect the installed app's real runtime state (NOT the repo):
```
userData:  <userData>\
install:   <install>\
scripts:   <install>\resources\app\src\  (asar:false — spawnable as plain Node)
```
`asar: false` (electron-builder.yml) is deliberate so `spawn(electron.exe, [src/review.js],
{ELECTRON_RUN_AS_NODE:1})` can read the script from disk — see [[panel-daemon-spawned-no-stdin]].
`asar: false` does **not** justify including `.env`; keep the real repo `.env` excluded
(`!**/.env`) and never seed-copy it into an installer payload.

Follow-up (not yet built): `runApplyPass` should pre-flight `process.env.DEEPSEEK_API_KEY`
(the daemon already `loadEnvFile`s it) and, if empty, write an apply **error-heartbeat**
(`phase:'error'`, a `no_api_key` reason in `runPhase.js` ERROR_REASONS) + a clear log instead
of spawning `review.js` into a silent `exit(1)`. That turns "instant death" into a panel
message «Ошибка: нет ключа DeepSeek».
