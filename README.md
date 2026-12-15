# Bhai — The Agentic Study Orchestrator

**Bhai** is an agentic academic study orchestrator built for the **BrainHeaters AI Full-Stack Intern Assignment**. It pairs a two-column Next.js study workspace with grounded MongoDB academic tools, visible multi-agent specialist handoffs (**Uzi**, **Kabir**, **Pluto**, **Lilic**), interactive Action Cards, fail-closed Google Gemini model routing with automatic fallback, and a per-turn Developer Trace Drawer.

---

## Table of Contents

1. [Key Features](#1-key-features)
2. [Technology Stack](#2-technology-stack)
3. [Architecture Diagram](#3-architecture-diagram)
4. [Repository Structure](#4-repository-structure)
5. [Prerequisites](#5-prerequisites)
6. [Quick Setup (Under 3 Minutes)](#6-quick-setup-under-3-minutes)
7. [Environment Configuration](#7-environment-configuration)
8. [Database Seeding](#8-database-seeding)
9. [Starting the Application](#9-starting-the-application)
10. [Demo Student Personas](#10-demo-student-personas)
11. [Backend Tools & Specialist Agents](#11-backend-tools--specialist-agents)
12. [Action Cards, Streaming, Fallback & Developer Trace](#12-action-cards-streaming-fallback--developer-trace)
13. [Test & Evaluation Commands](#13-test--evaluation-commands)
14. [Demo Walkthrough](#14-demo-walkthrough)
15. [Known Limitations & Verification Requirements](#15-known-limitations--verification-requirements)

---

## 1. Key Features

- **Grounded Orchestration:** All academic claims are backed by Zod-validated MongoDB queries (`students`, `subjects`, `material_progress`, `module_performance`, `agent_artifacts`, `study_tasks`, `exams`, `agent_traces`), distinguishing confirmed `0%` progress from untracked/missing records and missing logs from zero values.
- **Visible Specialist Delegation:** Orchestrator delegates domain-specific work to **Uzi**, **Kabir**, **Pluto**, and **Lilic** with live handoff badges and specialist-scoped verification notices.
- **Interactive Action Cards:** Supports persistent study-plan scheduling (`SCHEDULE_REVISION`), ownership-checked saved artifact loading (`OPEN_PLUTO_NOTE`, `OPEN_KABIR_PACK`), module/topic-validated quiz cards (`START_QUIZ`), and structured Uzi handoff requests (`ASK_UZI_RULE`).
- **Live Streaming & Observability:** Streams Vercel AI SDK UI message chunks (`data-tool-progress`, `data-handoff`, `text-*`, `data-action-cards`, `data-model-status`, `data-trace`) into a safe Markdown renderer and a per-turn Developer Trace Drawer.
- **Fail-Closed Model Safety & Prompt-Injection Defense:** Enforces an exact Gemini Free Tier allowlist (`gemini-3.5-flash-lite` primary, `gemini-3.1-flash-lite` fallback), redacts secrets in traces and logs, treats stored artifacts and client-supplied assistant history as untrusted data, and blocks duplicate side effects during fallback.

---

## 2. Technology Stack

| Layer | Technology | Version / Notes |
| :--- | :--- | :--- |
| **Framework** | Next.js App Router | `16.5.1` (`src/` directory, TypeScript strict mode) |
| **UI & Styling** | React, Tailwind CSS | React `19.3.1`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`) |
| **Markdown Rendering** | `react-markdown`, `remark-gfm` | `^10.1.0` / `^4.0.1` (no `dangerouslySetInnerHTML` or `rehype-raw`) |
| **Database** | Local MongoDB Community Server | Official `mongodb` Node.js driver `^7.10.0`, DB name `bhai` |
| **Validation** | Zod | `^4.6.7` across DB schemas, tool I/O, API requests, and traces |
| **AI & Streaming** | Vercel AI SDK & Google Gemini | `ai` `^7.1.5`, `@ai-sdk/react` `^4.0.201`, `@ai-sdk/google` `^4.0.139` |
| **Tooling & Tests** | TypeScript, ESLint, `tsx` | `typescript` `^5`, `eslint` `^10`, Node test runner via `tsx` |

---

## 3. Architecture Diagram

```mermaid
flowchart TD
  U["Browser UI: BhaiWorkspace (ChatPanel + Snapshot/MyPlan + TraceDrawer)"] -->|"GET /api/snapshot?studentId=..."| SH["snapshot-handler.ts"]
  U -->|"POST /api/bhai (SSE Stream)"| RH["route-handler.ts"]
  U -->|"POST /api/actions"| AH["action-handler.ts"]

  RH --> ORC["orchestrator.ts (Prompts, History Tagging, Tool Loop)"]
  ORC --> FB["fallback.ts + model-provider.ts"]
  FB -->|"Primary: gemini-3.5-flash-lite"| GEM["Google Gemini API (@ai-sdk/google)"]
  FB -->|"Fallback on pre-text retryable failure: gemini-3.1-flash-lite"| GEM

  ORC -->|"5 Allowlisted Tools"| TOOLS["src/lib/tools/*"]
  ORC -->|"delegate_to_specialist"| SPEC["Uzi / Kabir / Pluto / Lilic"]
  SPEC --> TOOLS
  AH --> TOOLS
  SH --> TOOLS

  TOOLS --> MDB["Local MongoDB (bhai: 8 Collections)"]
  ORC -->|"persistTurnTraceSafely"| TRC["trace.ts -> agent_traces"]
```

---

## 4. Repository Structure

```text
BH/
├── .env.example                                  # Environment variable template (no secrets)
├── package.json                                  # Scripts and dependencies
├── README.md
└── src/
    ├── app/
    │   ├── page.tsx                              # Server component entry loading persona snapshots
    │   └── api/
    │       ├── bhai/route.ts                     # POST /api/bhai streaming chat endpoint
    │       ├── actions/route.ts                  # POST /api/actions persisted Action Card endpoint
    │       └── snapshot/route.ts                 # GET /api/snapshot dashboard refresh endpoint
    ├── components/
    │   ├── actions/ActionCardList.tsx            # Interactive Action Card renderer
    │   ├── agents/SpecialistHandoffBadge.tsx     # Specialist handoff & verification notices
    │   ├── chat/
    │   │   ├── ChatPanel.tsx                     # Conversation pane, input & message stream UI
    │   │   ├── MarkdownMessage.tsx               # Safe React Markdown renderer
    │   │   ├── StarterPrompts.tsx                # 6 persona/subject-aware starter prompts
    │   │   ├── ToolProgressPills.tsx             # Live tool execution badges
    │   │   └── __tests__/markdown-rendering.test.tsx
    │   ├── dashboard/
    │   │   ├── ArtifactModal.tsx                 # Modal viewer for opened saved artifacts
    │   │   ├── MyPlanPanel.tsx                   # Upcoming, overdue & completed tasks
    │   │   └── StudentSnapshotPanel.tsx          # Progress, weak modules, exams & artifacts
    │   ├── layout/
    │   │   ├── BhaiWorkspace.tsx                 # Two-column desktop / stacked mobile workspace
    │   │   └── PersonaSwitcher.tsx               # Demo persona selector (Rohan, Priya, Arjun)
    │   └── trace/TraceDrawer.tsx                 # Developer Trace modal/drawer
    └── lib/
        ├── agent/
        │   ├── fallback.ts                       # Pre-text retryable fallback & error taxonomy
        │   ├── model-provider.ts                 # Fail-closed Gemini model allowlist & env config
        │   ├── orchestrator.ts                   # System prompt, tool wiring & stream loop
        │   ├── prompts.ts                        # Grounding instructions & artifact sanitization
        │   ├── route-handler.ts                  # HTTP validation & error handling for /api/bhai
        │   ├── trace.ts                          # Usage extraction, cost status & secret redaction
        │   ├── types.ts                          # Request, stream chunk & handoff schemas
        │   ├── specialists/                      # uzi.ts, kabir.ts, pluto.ts, lilic.ts, shared.ts
        │   └── __tests__/                        # eval-suite.test.ts, orchestrator.test.ts
        ├── chat/
        │   ├── bhai-client.ts                    # Client SSE chunk parser
        │   ├── markdown.ts                       # Safe Markdown normalization & HTML stripping
        │   ├── preview-responder.ts              # Offline/legacy preview helper types
        │   └── __tests__/integration.test.ts
        ├── dashboard/
        │   ├── snapshot-handler.ts               # GET /api/snapshot handler
        │   └── snapshots.ts                      # Aggregated persona snapshot loader
        ├── db/
        │   ├── mongodb.ts                        # Server-only MongoClient singleton (DB: bhai)
        │   ├── indexes.ts                        # Idempotent index bootstrap
        │   ├── check-connection.ts               # CLI connection check
        │   └── load-env.ts                       # Local .env.local loader for CLI scripts
        ├── schemas/                              # Zod schemas for all 8 MongoDB collections
        ├── seed/
        │   ├── seed-data.ts                      # Deterministic data for rohan, priya, arjun
        │   └── run-seed.ts                       # Idempotent seed CLI script
        └── tools/
            ├── get-student-progress.ts           # Tool 1: progress & untracked status
            ├── get-weak-topics.ts                # Tool 2: ranked weak modules
            ├── get-agent-artifacts.ts            # Tool 3: saved Pluto/Kabir/Lilic artifacts
            ├── get-study-plan.ts                 # Tool 4: study plan & exam calendar
            ├── mutate-study-plan.ts              # Tool 5: SCHEDULE_REVISION & Action Cards
            ├── action-handler.ts                 # POST /api/actions handler
            ├── shared.ts                         # Safe tool errors & token-safe subject matching
            └── __tests__/                        # group-a-grounding.test.ts, group-b-scheduling-actions.test.tsx, tools.test.ts
```

---

## 5. Prerequisites

- **Node.js** and **npm** (developed on Windows 11 with Node.js `v24.x`, `@types/node` `^20`).
- **MongoDB Community Server** running locally on `mongodb://127.0.0.1:27017` (optional GUI: MongoDB Compass).
- **Google Gemini API key** from Google AI Studio (required for live AI chat; offline tests and evaluations run without an API key).

---

## 6. Quick Setup (Under 3 Minutes)

*(Timing excludes `npm install` download and local MongoDB installation.)*

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create `.env.local` from `.env.example`** (see [Environment Configuration](#7-environment-configuration)) and add your `GEMINI_API_KEY`.
3. **Verify MongoDB connectivity:**
   ```bash
   npm run db:check
   ```
4. **Seed initial student records and indexes:**
   ```bash
   npm run db:seed
   ```
5. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## 7. Environment Configuration

Use [`.env.example`](.env.example) as the template for `.env.local` (`.env.local` is Git-ignored and must never be committed):

```env
MONGODB_URI=mongodb://127.0.0.1:27017/bhai
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
```

- **`MONGODB_URI`**: Connection string for local MongoDB using database `bhai`.
- **`GEMINI_API_KEY`**: Server-only Google Gemini Developer API key (never prefixed with `NEXT_PUBLIC_`, never returned to the browser, and redacted from error summaries and traces). Missing keys fail safely with HTTP `503` (`MODEL_NOT_CONFIGURED`).
- **`GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL`**: Optional overrides validated against a **fail-closed allowlist** in `src/lib/agent/model-provider.ts`. Only `gemini-3.5-flash-lite` (primary) and `gemini-3.1-flash-lite` (fallback) are permitted; legacy `PRIMARY_MODEL` / `FALLBACK_MODEL` variables are also validated if set, and any unrecognized, swapped, or empty explicit override fails closed.

---

## 8. Database Seeding

`src/lib/seed/run-seed.ts` ensures indexes across all 8 MongoDB collections (`students`, `subjects`, `material_progress`, `module_performance`, `agent_artifacts`, `study_tasks`, `exams`, `agent_traces`) and seeds deterministic data with dates computed relative to runtime.

- Check MongoDB connection:
  ```bash
  npm run db:check
  ```
- Run idempotent seed script:
  ```bash
  npm run db:seed
  ```

---

## 9. Starting the Application

- **Development mode:**
  ```bash
  npm run dev
  ```
- **Production build & start** (requires MongoDB reachable at `MONGODB_URI`, as `src/app/page.tsx` reads initial persona snapshots on the server):
  ```bash
  npm run build
  npm run start
  ```

---

## 10. Demo Student Personas

Switch personas anytime from the top header (`PersonaSwitcher.tsx`). Switching loads that student's snapshot via `GET /api/snapshot?studentId=...` and isolates chat history per student ID. **Note:** These are demonstration profiles, not authenticated production user accounts.

| Student ID | Name | Profile & Context | Enrolled Subjects (`currentSubjects`) |
| :--- | :--- | :--- | :--- |
| `rohan` | **Rohan Kulkarni** | Sem 5, Mumbai University, B.E. Computer Engineering — *Exam-Week / ATKT Student* | `os` (Operating Systems — ATKT), `dbms` (DBMS), `cn` (Computer Networks) |
| `priya` | **Priya Sharma** | Sem 4, Pune University (SPPU), B.E. Information Technology — *At-Risk Multi-Subject Student* | `toc` (Theory of Computation — MIDSEM), `coa` (COA — ATKT), `ds` (Data Structures) |
| `arjun` | **Arjun Mehta** | Sem 6, Mumbai University, B.E. Computer Engineering — *Consistent High-Streak Student* | `ai` (Artificial Intelligence), `dsys` (Distributed Systems), `se` (Software Engineering) |

---

## 11. Backend Tools & Specialist Agents

### Five Backend Tools (`src/lib/tools/`)

| Tool | Purpose & Grounding Behavior |
| :--- | :--- |
| `get_student_progress` | Queries `students`, `subjects`, and `material_progress` for BH Notes pages, PYQs, VIVA IMPs, and QBanks. Marks reading hours as `UNAVAILABLE` (not logged in DB) and distinguishes untracked (`recordCount === 0`) from confirmed `0%` completion. |
| `get_weak_topics` | Deterministically ranks attempted modules from `module_performance` using `0.7 * quizScore + 0.3 * labScore`, separating `unattemptedTopics` instead of scoring unattempted topics as `0%`. |
| `get_agent_artifacts` | Retrieves saved `agent_artifacts` filtered by student, token-safe subject matching, `agentType`, and `artifactType`. Strings are sanitized and marked as `UNTRUSTED_ARTIFACT_DATA` before model consumption. |
| `get_study_plan` | Retrieves `overdueTasks`, `upcomingTasks`, `completedTasks`, `upcomingExams`, `examSummary` (including past/completed exam counts), and explicit `availabilityContext` (`timetableStored: false`, `freeBusyChecked: false`). |
| `mutate_study_plan_or_recommend_action` | Persists idempotent `SCHEDULE_REVISION` tasks into `study_tasks` with same-day overlap/default-time (`18:00`) disclosures, or returns validated non-mutating Action Cards (`OPEN_PLUTO_NOTE`, `OPEN_KABIR_PACK`, `START_QUIZ`, `ASK_UZI_RULE`). |

### Four Specialist Agents (`src/lib/agent/specialists/`)

- **Uzi (`UZI` — University & ATKT Rules Specialist):** Grounds advice in student university context and `exams` history without substituting unrelated exams; sets `authoritativeRuleVerified: false` and `verificationRequired: true` so users confirm official circulars with their exam cell.
- **Kabir (`KABIR` — QBank, PYQ & VIVA IMP Specialist):** Surfaces `PYQ`/`QBANK`/`VIVA_IMP` completion counts (`untracked` when unstored) and saved Kabir artifact metadata (`artifactContentIncluded: false`), requiring `get_agent_artifacts` before quoting questions and prohibiting labeling AI-generated drills as official PYQs.
- **Pluto (`PLUTO` — Study Notes Specialist):** Surfaces saved Pluto note metadata and BH Notes progress without pretending new notes were saved.
- **Lilic (`LILIC` — Doubt & Concept Specialist):** Grounds concept explanations in weak modules and sanitized saved Lilic doubt metadata (`artifactContentIncluded: false`), requesting clarification on unknown or ambiguous subjects.

---

## 12. Action Cards, Streaming, Fallback & Developer Trace

- **Action Cards (`POST /api/actions`):**
  - `SCHEDULE_REVISION`: Idempotently upserts a task into `study_tasks`, refreshes the My Plan panel across reloads, prevents duplicate clicks, and reports whether `18:00` default start time or same-day overlaps apply.
  - `OPEN_PLUTO_NOTE` / `OPEN_KABIR_PACK`: Verifies `studentId` ownership server-side before opening the artifact modal (`ArtifactModal.tsx`).
  - `START_QUIZ`: Strictly validates `moduleNumber` / `topicName` and QBank alignment without running an interactive quiz session (`executed: false`).
  - `ASK_UZI_RULE`: Prepares a structured Uzi handoff request (`consulted: false`) without verifying university rules automatically.
- **Streaming Protocol (`POST /api/bhai`):** Streams tool-step pills (`data-tool-progress`), specialist handoff events (`data-handoff`), assistant text deltas (`text-start`/`text-delta`/`text-end`), Action Cards (`data-action-cards`), active model status (`data-model-status`), and completed trace metadata (`data-trace`). Requests are capped at `32,768` bytes, `12` history messages, and `2,000` characters per message.
- **Fallback & Side-Effect Guard:** `fallback.ts` configures `DEFAULT_MODEL_TIMEOUT_MS = 25000` and `DEFAULT_FIRST_CHUNK_TIMEOUT_MS = 12000` with `maxRetries: 0` inside the AI SDK. Retryable failures (`RATE_LIMIT`, `TIMEOUT`, `PROVIDER_UNAVAILABLE`) switch from `gemini-3.5-flash-lite` to `gemini-3.1-flash-lite` **only before assistant text output has started**, blocking duplicate `SCHEDULE_REVISION` persistence across attempts.
- **Developer Trace Drawer:** Persists each turn to `agent_traces` (`toolsCalled`, `specialistHandoffs`, `primaryModel`, `successfulModel`, `totalLatencyMs`, `tokenUsage`, `costStatus`/`estimatedCostUsd`, `fallbackTriggered`, plus `primaryErrorCategory`, `primaryErrorSummary`, and `primaryLatencyMs` when fallback triggers) and exposes it per assistant message in `TraceDrawer.tsx`.

---

## 13. Test & Evaluation Commands

All scripts below are defined in `package.json`:

### Offline Tests & Grounding Evaluations (Mocked — No Live Gemini API or MongoDB Writes)

| Command | Scope | Requires MongoDB / API Key |
| :--- | :--- | :--- |
| `npm run eval:grounding` | Deterministic 8-prompt orchestration & grounding evaluation suite (`eval-suite.test.ts` covering HR-01, HR-02, HR-04..HR-08, HR-10 with `MockLanguageModelV4`) | No / No |
| `npx tsx --test src/lib/tools/__tests__/group-a-grounding.test.ts` | Offline unit tests for HR-01, HR-04, HR-05, HR-06, HR-07 | No / No |
| `npx tsx --test src/lib/tools/__tests__/group-b-scheduling-actions.test.tsx` | Offline unit/UI tests for HR-02 scheduling disclosures and HR-09 Uzi card wording | No / No |
| `npm run test:ui` | Safe Markdown rendering, HTML/XSS sanitization, Action Card stripping & HR-03 specialist banners (`markdown-rendering.test.tsx`) | No / No |
| `npx tsc --noEmit` | TypeScript strict type-checking | No / No |
| `npm run lint` | ESLint check | No / No |

### MongoDB Integration & Tool Suites (Mutates / Cleans Up Local MongoDB Test Records — No Live Gemini API Calls)

| Command | Scope | Requires MongoDB / API Key |
| :--- | :--- | :--- |
| `npm run test:tools` | Live local MongoDB tests for all 5 backend tools (`tools.test.ts`) | Yes / No |
| `npm run test:agent` | Orchestration, fallback, prompt injection & trace persistence against local MongoDB with mock models (`orchestrator.test.ts`) | Yes / No |
| `npm run test:integration` | End-to-end API route handlers (`/api/bhai`, `/api/actions`, `/api/snapshot`) against local MongoDB (`integration.test.ts`) | Yes / No |

> **Important distinction:** `npm run eval:grounding` and the mocked unit suites verify tool logic, UI rendering, security handling, and orchestration contracts deterministically offline. Full database integration (`test:tools`, `test:agent`, `test:integration`), `npm run build`, and live Gemini API behavior must be run against your own local MongoDB service and `GEMINI_API_KEY`.

---

## 14. Demo Walkthrough

1. Open [http://localhost:3000](http://localhost:3000) and switch between **Rohan**, **Priya**, and **Arjun** in the header to watch **Student Snapshot** and **My Plan** update immediately.
2. Select **Rohan Kulkarni** (`Operating Systems` — ATKT in 4 days) and trigger a multi-tool starter prompt such as *"Where am I weak right now and what should I fix first?"* or ask for saved Pluto/Kabir work.
3. Observe live `ToolProgressPills`, any `SpecialistHandoffBadge` (`UZI`, `KABIR`, `PLUTO`, or `LILIC`), and grounded references to Rohan's stored notes, weak modules, and untracked/missing metrics.
4. Click a `SCHEDULE_REVISION` Action Card to persist a new study block in MongoDB, confirm **My Plan** updates immediately, and refresh the page to verify persistence.
5. Ask an ATKT rule question to trigger **Uzi** and verify the official circular verification notice and `ASK_UZI_RULE` handoff-preparation card.
6. Click **View Trace** on an assistant response to inspect `toolsCalled`, `specialistHandoffs`, `totalLatencyMs`, `tokenUsage`, `costStatus`, and fallback diagnostics in the Developer Trace Drawer.

---

## 15. Known Limitations & Verification Requirements

- **No Authoritative University Ordinance Knowledge Base:** Passing marks, ATKT carry-forward rules, and grace-mark circulars vary by university/scheme (CBCS/NEP) and are not stored in MongoDB. Uzi surfaces stored exam dates/student context and always flags `authoritativeRuleVerified: false`.
- **No Class Timetable or Daily Reading Logs:** MongoDB does not store personal calendars, lecture schedules, or daily reading-hour logs (`readingHoursVsTarget.status: "UNAVAILABLE"`, `availabilityContext.timetableStored: false`). Default `18:00` local time is applied when `startTime` is omitted on date-only `SCHEDULE_REVISION` calls, alongside same-day study task overlap checks.
- **Non-Executing Action Recommendations:** `START_QUIZ` builds a validated practice-quiz card (`executed: false`) without launching an interactive quiz UI; `ASK_UZI_RULE` prepares a structured handoff payload (`consulted: false`) without querying live university circulars.
- **Provider Cost Telemetry:** `@ai-sdk/google` free-tier responses do not always return authoritative billing USD totals, so `estimatedCostUsd` is stored as `null` (`costStatus: "UNAVAILABLE"`) unless reported by provider metadata.
- **Demonstration Personas:** Persona switching models multi-student inspection for demo evaluation and does not implement authentication or session security.
- **Owner Verification Needed Before Final Submission:** Live Gemini API calls (`gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite`), `npm run test:tools`, `npm run test:agent`, `npm run test:integration`, and `npm run build` require local execution with a valid `GEMINI_API_KEY` in `.env.local` and running MongoDB.
