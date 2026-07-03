---
name: merge-milestone
description: >-
  Safely merge a completed SPLIT milestone branch (ralph/<name>) back into ralph/auto: verify the
  run registry says done, merge in the main tree, resolve the trivial ROADMAP/PROGRESS conflicts,
  keep npm test (and ui:build when UI files changed) green. Use when a milestone branch is finished
  or the user asks to "слить ветку/майлстоун".
---

# Merge a completed milestone branch into `ralph/auto`

SPLIT branches (`ralph/ui-foundation`, `ralph/apply-resilience`, …) live in their own worktrees
(`<leaf>-wt/`) and merge back into `ralph/auto` in the **main tree**. The registry
`ralph/runs/<leaf>.json` is the source of truth about whether a run is still active.

## Pre-merge gates (all must pass)
1. **Run is finished.** `Get-Content ralph\runs\<leaf>.json` → `status` is `done` (or
   `max_iterations` with the milestone's tasks actually `[x]`). If `status=running`, check the pid:
   `tasklist /FI "PID eq <pid>"` — a live pid means an active run; **do not merge under it**.
2. **Milestone complete on the branch.** In the branch's worktree: all its ROADMAP tasks `[x]`
   (or you consciously merge a partial milestone — say so in the merge commit).
3. **Both trees clean.** `git status -s` in the main tree and the worktree → empty.
4. **Territory check.** `git diff ralph/auto...ralph/<name> --name-only` — files must match the
   branch's «Владеет» list in ROADMAP. Anything outside it is a red flag: stop and review.

## Merge (in the main tree, on `ralph/auto`)
```powershell
git checkout ralph/auto          # main tree only; NEVER checkout a branch owned by a worktree
git merge --no-ff ralph/<name>
```

### Expected trivial conflicts
- `ralph/ROADMAP.md` / `ralph/PROGRESS*.md` — both sides ticked different tasks: resolve as the
  **union** (keep all `[x]` and all appended notes from both sides).
- `ralph/runs/*.json` — keep the newest state per branch file.
Anything in `src/**` conflicting is NOT trivial — resolve with the branch's intent, re-run tests,
and mention it in the merge commit.

## Post-merge verification
```powershell
npm.cmd test                     # full node --test, must be 0 fail — state counts honestly
npm.cmd run ui:build             # only if the merge touched src/ui/** or package.json
```
`node --check` any `src/*.js` you hand-edited during conflict resolution.

## Finish
- Commit message: `Merge M<NN> (<name>) into ralph/auto` (matches existing history).
- If the milestone is fully done: remove its ▶ ACTIVE marker (if any) and consider archiving the
  section to `ralph/ROADMAP-DONE.md` when it grows stale.
- The worktree can stay for follow-ups; remove with `git worktree remove <leaf>-wt` only when the
  branch is fully merged and no run references it in `ralph/runs/`.
- Do **not** push automatically — pushing `ralph/auto` is the user's call.
