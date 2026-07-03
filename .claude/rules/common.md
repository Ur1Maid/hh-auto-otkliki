# Common rules (always apply)

These are language-agnostic guardrails for `hh-auto-otkliki`. The orchestrator enforces them on
every delegation; the implementer follows them; the reviewers check against them.

## Mindset
- **Reuse before you build — never write from scratch what already exists.** Before writing any new
  code, search for a solution that's already here: an existing helper in `src/lib/*`, a pattern in
  `src/review.js`/`src/browser.js`, a Node builtin, or an already-installed dependency (Playwright,
  etc.). Extend or call the existing thing instead of reimplementing it. Use `serena` (semantic
  symbol search) and `grep`/`glob` to find it, and `research-first` before selector/prompt/flow
  changes. Only genuinely novel logic gets written new — and it goes in `src/lib/*` with a test.
  Adding a *new* dependency needs explicit approval (see Scope discipline); reusing an existing one
  does not.
- **Research before code.** Read the affected files and the relevant rules/instincts before
  proposing or writing a change. Cite `file:line` for the behavior you are changing.
- **Smallest viable diff.** Do not refactor, rename, or reformat untouched code. Match the
  surrounding style, naming, and comment density.
- **Honesty in reporting.** If tests/checks fail or a step was skipped, say so with the output.
  Never claim something is verified when it isn't.

## Scope discipline
- Implement exactly the scoped task. Out-of-scope improvements get flagged, not done inline.
- No new runtime dependencies without explicit approval. Stay on Node builtins + Playwright.

## Safety
- Never weaken the project's data-safety posture (see `security.md`).
- Never weaken the DeepSeek honesty guardrails (see `deepseek.md`).
- Treat anything that could submit a real application, or act on a real account's PII, as
  requiring explicit human confirmation.

## Environment
- Primary shell is **Windows PowerShell**. Use `npm.cmd` / `npx.cmd`. Avoid raw `&` in command
  args (PowerShell/cmd may truncate) — prefer `--text DevOps` over a full URL with `&`.
- Node `>=20`, ESM (`"type": "module"`). No build step, no bundler.
