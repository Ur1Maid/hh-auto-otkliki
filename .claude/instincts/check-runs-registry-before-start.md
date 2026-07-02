---
name: check-runs-registry-before-start
confidence: 0.9
created: 2026-07-03
tags: [ralph, workflow, worktree]
---

# Action
Before starting any Ralph run (or acting on a milestone branch at all), read `ralph/runs/*.json`
in the main tree AND `git worktree list`. A `status=running` entry with a live pid
(`tasklist /FI "PID eq <pid>"`) means an active run — don't start a duplicate, don't edit that
worktree, don't merge under it. A `running` entry with a dead pid is a stale crash record.

# Evidence
M22/M23 were nearly started twice in parallel (2026-07-02) — only a manual check of the registry
caught it. The registry exists for exactly this: `ralph.ps1` warns on an existing `running` entry
(ralph.ps1:121) but does not hard-block, so the pre-start check is on the operator. Registry
entries can also go stale: `speed-apply.json` stayed `running` with `pid null` long after M21 was
merged — pid liveness, not the status string, is the truth.

# Examples
```powershell
Get-Content ralph\runs\*.json
git worktree list
tasklist /FI "PID eq 19024"   # live → hands off that worktree
```
