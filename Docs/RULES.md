# Antigravity Working Rules and Change Control

These rules are mandatory for every AI coding-agent session.

## Before editing

1. Read `PROJECT-MEMORY.md`.
2. Read `ASSIGNMENT.md`.
3. Read the relevant parts of `TECHSTACK.md`, `SCHEMA.md`, `UI.md` and `ROADMAP.md`.
4. Read the latest `TASK-LOG.md`.
5. Inspect the actual repository and current Git status.
6. Summarize the intended changes before broad or risky edits.

## Do not change without approval

Do not independently:
- Replace MongoDB with another database.
- Introduce Atlas, SQLite, Prisma, Drizzle or Mongoose.
- Change the agreed collection names or mandatory tool contracts.
- Remove assignment requirements.
- Replace the two-column UI with a different primary layout.
- Remove trace, timeout, fallback or specialist handoff.
- Add a large framework or major dependency without explaining why.
- Delete, overwrite or broadly refactor working files.
- Change environment variable names without updating `.env.example` and documentation.

If a change seems necessary, explain the reason, affected files, deadline impact and safer alternatives, then ask the owner.

## Implementation discipline

- Work in small phases from `ROADMAP.md`.
- Keep TypeScript strict; do not silence errors with broad `any`, `@ts-ignore` or unsafe casts.
- Validate tool inputs and outputs with Zod.
- Keep MongoDB and provider credentials on the server.
- Never commit `.env.local`, credentials or API keys.
- Prefer simple, testable code over premature abstraction.
- Use deterministic seed data and idempotent seed scripts.
- Make Action Cards functional and persist mutations.
- Do not fabricate tool results, specialist handoffs, token usage or provider fallback.
- If a provider is unavailable, use an explicitly labelled demo mode; do not represent it as a real model response.
- Handle loading, empty, error and fallback states.
- Do not add optional bonus features until mandatory requirements work.

## Verification after each phase

Run the relevant checks, normally:
- `npm run lint`
- `npx tsc --noEmit` (if configured)
- `npm run build`
- Focused tests or manual verification for the changed feature.

Do not claim a command passed unless it was actually run and passed.

## Git discipline

- Commit each working milestone with a clear message.
- Check `git status` before committing.
- Never force-push or rewrite shared history without explicit approval.
- Keep `.env.local` ignored.

## Progress reporting format

At the end of each phase, report:
1. Files created/changed.
2. What now works.
3. Commands/tests actually run and their results.
4. Known issues.
5. Requirements still incomplete.
6. Exact next step.

Update `TASK-LOG.md` with the same factual status.

## Uncertainty rule

If a requirement, API, SDK method or provider model identifier is unclear, inspect the current installed package documentation/types or ask. Do not invent APIs or silently guess.
