# Bhai — Project Memory

> Read this file first at the start of every Antigravity session. It is the durable project context, not a substitute for checking the current code.

## Goal

Build **Bhai: The Agentic Study Orchestrator** for the BrainHeaters AI Full-Stack Intern Assignment. Bhai is a student-facing super-agent that reads seeded student data through backend tools, uses existing specialist-agent artifacts, delegates to a specialist when appropriate, streams grounded answers, and presents functional Action Cards.

## Current confirmed decisions

- IDE / coding agent: Google Antigravity.
- OS: Windows 11.
- Runtime: Node.js `v24.18.0`, npm `11.6.0`, Git `2.45.1.windows.1` (verified 2026-12-12).
- Project status: Phase 0 environment inspection complete (2026-12-12); workspace contains only `Docs/` (no `package.json`, `node_modules`, `.git`, or `.env*` yet).
- Database: local MongoDB Community Server `8.0.4` installed and Windows service `MongoDB` (`MongoDB Server (MongoDB)`) verified `Running` on `127.0.0.1:27017` (`mongosh` CLI not installed).
- Database GUI: MongoDB Compass (`app-1.53.4`) installed locally (interactive connection not yet tested).
- MongoDB driver: official `mongodb` Node.js driver.
- Local URI: `mongodb://127.0.0.1:27017/bhai`.
- Validation: Zod for tool inputs and outputs.
- Framework: Next.js App Router, React, TypeScript strict mode, Tailwind CSS.
- AI integration: Vercel AI SDK (`ai`) with a provider adapter; OpenRouter is the proposed first provider, but API-key/model availability is not yet verified.
- Reliability: timeout and automatic fallback between at least two models/providers.
- Do not use SQLite, Atlas, Prisma, Drizzle, or Mongoose unless the project owner explicitly changes this decision.
- Do not add vector databases or vector search; they are not required.

## Product context

BrainHeaters has Study Materials, Quizzes/Labs, and Study Planner modules, plus specialist agents:
- Lilic — student doubts / concept explanations.
- Pluto — notes.
- Kabir — QBanks, PYQs, VIVA IMPs, formula lists.
- Uzi — university and ATKT rules.

Bhai connects these previously separate capabilities.

## Assignment example: Rohan

- Semester 5.
- Operating Systems ATKT exam in four days.
- 42% of OS BH Notes read.
- 18 pages remain across Modules 3 and 4.
- 0/3 PYQs completed.
- Deadlocks score: 30%.
- Memory Management score: 45%.
- Existing Kabir Deadlocks QBank.
- Existing Pluto Banker's Algorithm note, saved two days earlier.
- One overdue task.
- Uzi is the specialist for university/ATKT rule questions.

The application must retrieve these facts from seeded data through tools. Do not hardcode them into the model prompt as if they were live database results.

## Core user journey

A student asks how to clear an OS ATKT. Bhai calls the relevant tools, inspects progress, weak topics, artifacts and the three-day plan, then visibly delegates the ATKT-rule part to Uzi. It streams a grounded recovery recommendation and provides functional cards such as:
- Add a three-day OS ATKT recovery plan.
- Open the saved Pluto Banker's Algorithm note.
- Start a Module 3 practice quiz.

The right-side plan updates immediately and remains updated after refresh.

## Personas and demo data

Seed 2–3 realistic personas, including Rohan. Include material progress, remaining pages/materials, quiz and lab scores, saved Pluto/Kabir/Lilic artifacts, tasks and exam dates. A one-click persona switcher must make the reviewer able to test the personas immediately after `npm run dev`.

## Working agreement

- Treat `ASSIGNMENT.md`, `TECHSTACK.md`, `SCHEMA.md`, `UI.md`, `RULES.md`, and `ROADMAP.md` as the project contract.
- Inspect the existing repository before changing files.
- Make small, verifiable changes. Do not rewrite working code without a demonstrated reason.
- Do not silently change the stack, database, collection names, API contracts, UI layout, or required features.
- Ask before destructive changes, broad refactors, adding major dependencies, or changing agreed architecture.
- After each milestone, run checks and update `TASK-LOG.md`.
- Clearly label functionality as implemented/tested, implemented/untested, simulated, or not implemented.
- Keep a runnable application at every milestone where practical.
- Prioritize mandatory assignment requirements over optional bonuses and visual polish.
- Never expose database credentials or LLM API keys to client-side code or commit secrets.

## Current status (updated 2026-12-12)

- [x] Assignment reviewed and requirements captured.
- [x] Local MongoDB chosen; Compass already installed (`app-1.53.4`).
- [x] MongoDB Community Server verified (`8.0.4`, service `Running`, port `27017` open).
- [x] Record Node.js (`v24.18.0`), npm (`11.6.0`), and Git (`2.45.1.windows.1`) versions.
- [ ] Create Next.js application (setup plan prepared; awaiting approval).
- [ ] Implement database connection and seed data.
- [ ] Implement five validated backend tools.
- [ ] Implement specialist handoff.
- [ ] Implement streaming, timeout, fallback and trace.
- [ ] Implement two-column UI and functional Action Cards.
- [ ] Test, document, push to GitHub and record demo.

Update this file when a durable project decision changes. Put day-to-day progress in `TASK-LOG.md`.
