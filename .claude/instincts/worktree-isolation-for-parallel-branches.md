---
name: worktree-isolation-for-parallel-branches
confidence: 0.9
created: 2026-07-03
tags: [git, worktree, ralph, workflow]
---

# Action
Never `git checkout <branch>` in the main tree while that branch may be driven by a parallel
agent/Ralph run — a checkout yanks the branch out from under the running worktree/agent. Parallel
work is isolated as one branch = one worktree (`<leaf>-wt/`), and coordination happens through the
`ralph/runs/*.json` registry in the main tree, not through checkouts.

# Evidence
The SPLIT-wave workflow (M20–M31) exists precisely because simultaneous runs on a shared tree
collided. `ralph/ralph.ps1` codifies it: any branch other than `ralph/auto` gets its own worktree,
and if the main tree happens to hold that branch, the script parks main on `ralph/auto` first
(ralph.ps1:59-78). Registry files are per-branch (`runs/<leaf>.json`) to avoid write races
(ralph.ps1:106-110).

# Examples
- Merging a finished branch: do it from the main tree on `ralph/auto` (`git merge ralph/<name>`),
  never by checking the SPLIT branch out in the main tree.
- Inspecting a parallel branch: `git -C <leaf>-wt log` / `git show ralph/<name>:<file>` — both are
  safe; checkout is not.
