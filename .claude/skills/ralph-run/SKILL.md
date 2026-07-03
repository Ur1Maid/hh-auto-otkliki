---
name: ralph-run
description: >-
  Safely start, monitor, and stop an autonomous Ralph run (ralph/ralph.ps1) on a milestone branch.
  Use when asked to "запустить ралфа", check on a running loop, or stop one — the registry
  ralph/runs/*.json and worktree layout must be checked BEFORE any start to avoid duplicate runs.
---

# Start / monitor / stop a Ralph run

Ralph (`ralph/ralph.ps1`) loops headless `claude` over `ralph/PROMPT.md`, one ROADMAP task per
iteration. `ralph/auto` runs in the **main tree**; any other branch gets its own worktree
`<leaf>-wt/` automatically. All runs report into `ralph/runs/<leaf>.json` in the main tree.

## Before starting — no duplicate runs (hard gate)
Incident to remember: M22/M23 were almost started twice. Always:
```powershell
Get-Content ralph\runs\*.json      # any status=running? check its pid: tasklist /FI "PID eq <pid>"
git worktree list                  # where each branch lives
```
- A `running` entry with a **live pid** = active run. Never start the same branch again, never
  edit files in its worktree, never `git checkout` its branch (a checkout in the main tree would
  yank the branch out from under the agent — worktrees exist precisely to isolate this).
- A `running` entry with a **dead pid** is a stale crash record — safe to overwrite by starting.

## Requirements
- `claude` CLI on PATH and **logged in** (`claude /login` interactively once) — a headless run
  cannot answer an auth prompt. The binary lives under
  `%APPDATA%\Claude\claude-code\<version>\claude.exe` if PATH needs fixing.
- The milestone section in `ralph/ROADMAP.md` exists, is marked `▶ ACTIVE` (or the prompt picks
  the top unchecked task), and its branch/territory line matches what you're starting.

## Start
```powershell
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/<name> -MaxIterations 10
# defaults: -MaxIterations 30, -Model claude-opus-4-8, -Branch ralph/auto
```
The script itself parks the main tree on `ralph/auto`, creates the worktree if missing, and writes
the registry entry.

## Monitor
- `Get-Content ralph\runs\<leaf>.json` — status/pid/timestamps.
- `git -C <leaf>-wt log --oneline -5` — commits appearing = iterations landing.
- Worktree's `ralph/PROGRESS-*.md` — per-task notes, including BLOCKED reasons.
- Known blocker: `.claude/**` writes are permission-gated in headless runs — such tasks need an
  interactive session or an explicit allow rule; the run will mark itself BLOCKED, not fail.

## Stop
- Graceful: create the STOP file **in the run's worktree** — `New-Item <leaf>-wt\ralph\STOP` — the
  loop exits after the current iteration. (Each worktree has its own STOP; a STOP in the main tree
  only stops main-tree runs.)
- It also stops on `-MaxIterations` or on `RALPH: ALL DONE`.
- Remove the STOP file before the next run on that branch.
