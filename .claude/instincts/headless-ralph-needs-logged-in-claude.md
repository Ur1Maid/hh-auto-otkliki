---
name: headless-ralph-needs-logged-in-claude
confidence: 0.8
created: 2026-07-03
tags: [ralph, claude-code, windows, environment]
---

# Action
A headless Ralph run requires the `claude` CLI to be (a) on PATH and (b) already logged in — run
`claude /login` interactively once before starting loops; a headless iteration cannot answer an
auth prompt and will just die. If PATH is missing the binary, it lives under
`%APPDATA%\Claude\claude-code\<version>\claude.exe`.

# Evidence
`ralph.ps1` hard-fails when `claude` is not found on PATH (ralph.ps1:40-41) but has no way to
detect an expired login — that surfaces only as failed iterations inside the loop. Established
during the 2026-07-02 SPLIT-wave runs on this machine (Windows, per-version install path under
AppData\Roaming).

# Examples
```powershell
(Get-Command claude).Source        # verify PATH; else add %APPDATA%\Claude\claude-code\<ver>
claude /login                      # interactive, once per auth expiry
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/<name> -MaxIterations 10
```
