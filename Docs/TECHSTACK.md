# Technology Stack and Architecture Decisions

## Confirmed stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js App Router | Server routes and React UI |
| Language | TypeScript | `strict: true` |
| Styling | Tailwind CSS | Responsive two-column workspace |
| Database | MongoDB Community Server, local | Local development database |
| Database GUI | MongoDB Compass | Inspection and manual querying; not the database server |
| Driver | Official `mongodb` Node.js driver | No Mongoose/ORM |
| Validation | Zod | Validate tool inputs and outputs |
| AI orchestration | Vercel AI SDK (`ai`) | Tool calling and streaming |
| Initial provider | OpenRouter adapter | Only after API key/model compatibility is verified |
| Reliability | Primary + fallback model | Timeout and automatic fallback |
| Source control | Git + GitHub | Milestone commits |

## Local database connection

```env
MONGODB_URI=mongodb://127.0.0.1:27017/bhai
```

MongoDB Compass connects to the server using:

```text
mongodb://127.0.0.1:27017
```

Compass is a desktop GUI client. MongoDB Community Server is the local database process that must be installed and running.

## Environment variables

Create `.env.local` (never commit it):

```env
MONGODB_URI=mongodb://127.0.0.1:27017/bhai
OPENROUTER_API_KEY=
PRIMARY_MODEL=
FALLBACK_MODEL=
```

Create `.env.example` with the same variable names and safe placeholders only.

All secrets and database operations must remain server-side.

## Dependencies

Expected core dependencies, subject to current SDK compatibility:
- `mongodb`
- `zod`
- `ai`
- An appropriate OpenRouter provider adapter compatible with the selected AI SDK version.

Do not pin guessed versions in documentation. Let the package manager resolve compatible versions, then record actual versions in `package.json` and lockfile.

## Verified environment and candidate package compatibility (2026-12-12)

Verified host runtime and database versions:
- Node.js: `v24.18.0` (satisfies Next.js 16 `>=20.9.0` and AI SDK v7 `>=22` requirements)
- npm: `11.6.0`
- MongoDB Community Server: `8.0.4` (`MongoDB` Windows service `Running` on `127.0.0.1:27017`)

Current stable npm registry candidates (not yet installed; to be locked in `package-lock.json` on setup):
- `next`: `16.5.1` (Note: Next.js scheduled security patch release for `16.5.x` is announced for 2026-12-15)
- `react` & `react-dom`: `19.3.1`
- `typescript`: `5.9.3` recommended for friction-free ecosystem/Next.js compiler API compatibility (note: `7.0.2` is Go-based and requires CLI type-checking mode)
- `tailwindcss` & `@tailwindcss/postcss`: `4.3.5` (CSS-first config)
- `mongodb`: `7.10.0`
- `zod`: `4.6.7`
- `ai`: `7.1.4` (paired with `@ai-sdk/react` `4.0.200` and `@openrouter/ai-sdk-provider` `3.1.0`; ESM-only, Node 22+, supports Zod v4)

## Database collections

- `students`
- `subjects`
- `material_progress`
- `module_performance`
- `agent_artifacts`
- `study_tasks`
- `exams`
- `agent_traces`

Use the official MongoDB driver with a reusable server-side connection singleton, e.g. `src/lib/db/mongodb.ts`.

## Code organization

Keep clear boundaries:
- `src/app/api/bhai/` — API route.
- `src/lib/db/` — MongoDB connection and repository helpers.
- `src/lib/schemas/` — Zod schemas.
- `src/lib/tools/` — five backend tools.
- `src/lib/agent/` — orchestrator, provider setup, specialist handlers, prompts and tracing.
- `src/components/` — chat, dashboard, action cards and trace UI.

Adapt paths to the generated Next.js structure; do not duplicate `src/` or create parallel architectures.

## Explicit non-goals

- No Atlas for the local-first implementation.
- No SQLite.
- No Prisma, Drizzle or Mongoose.
- No vector database/vector search.
- No microservices.
- No elaborate event bus or queue.
- No client-side database access.
- No client-side API keys.
- No unnecessary authentication system unless the assignment or owner later requires it.

## Decision-change protocol

A stack change requires:
1. A concrete technical reason.
2. A short impact assessment (time, files, migration, risk).
3. Explicit owner approval.
4. Updates to this file and `PROJECT-MEMORY.md`.
