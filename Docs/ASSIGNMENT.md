# Assignment Requirements — Source of Truth

This document captures the BrainHeaters assignment requirements. If this file conflicts with a later user-approved decision, record the decision in `PROJECT-MEMORY.md` and update this document deliberately.

## 1. Goal

Build **Bhai: The Agentic Study Orchestrator** in Next.js App Router + TypeScript. It must inspect student data through tool calling, reference work already created in Pluto/Kabir/Lilic, delegate to specialists, stream grounded answers and display clickable Action Cards.

## 2. Existing ecosystem

- Student modules: Study Materials, Quizzes/Labs, Study Planner.
- Specialist agents: Lilic (doubts), Pluto (notes), Kabir (QBanks/PYQs), Uzi (university/ATKT rules).

## 3. Required seeded data

Create 2–3 realistic student personas. Include:
- Study material progress: completion percentage and remaining pages/materials for BH Notes, PYQs and VIVA IMPs.
- Weak subjects/modules: quiz and lab scores by module.
- Saved agent work: Pluto notes, Kabir QBank/PYQ packs, Lilic doubts.
- Study plan: upcoming/overdue tasks and exam dates.
- One-click persona switcher in the UI.

### Rohan example

- Sem 5, Operating Systems ATKT, exam in four days.
- 42% OS BH Notes read; 18 pages left in Modules 3 and 4.
- 0/3 PYQs completed.
- Module 3 Deadlocks: 30%; Module 4 Memory Management: 45%.
- Existing Kabir Deadlocks QBank.
- Existing Pluto Banker's Algorithm note saved two days earlier.
- One overdue task.
- For university/ATKT rules, hand off to Uzi.

## 4. Mandatory backend tools

Every tool must validate both inputs and outputs with Zod.

### `get_student_progress(studentId, subject?)`

Return subject-by-subject and material-by-material completion; percentage complete; pages/materials remaining for BH Notes, PYQs, VIVA and QBanks; reading hours versus target; study streak.

### `get_weak_topics(studentId, subject?)`

Aggregate quiz and lab scores by subject and module to identify weakest subjects/modules.

### `get_agent_artifacts(studentId, subject?)`

Retrieve existing Pluto notes; Kabir QBanks, PYQs, VIVA IMPs and formula lists; Lilic recent doubts.

### `get_study_plan(studentId, range)`

Return upcoming tasks, overdue tasks and exam dates. Supported ranges: `today`, `3days`, `week`.

### `mutate_study_plan_or_recommend_action(studentId, action)`

Either insert a targeted revision block into the persisted plan or return a structured Action Card payload. Supported action types:
- `SCHEDULE_REVISION`
- `OPEN_PLUTO_NOTE`
- `OPEN_KABIR_PACK`
- `START_QUIZ`
- `ASK_UZI_RULE`

## 5. Specialist delegation — at least one real handoff

For university-rule questions, route to Uzi. For new QBank/IMP requests, route to Kabir. For deep concept doubts, route to Lilic. The UI must visibly show the handoff. Do not claim a specialist was called unless the handler actually ran.

## 6. LLM reliability and observability

- Request timeout.
- Automatic fallback between at least two models or providers.
- Per-turn trace with:
  - `toolsCalled[]`
  - `totalLatencyMs`
  - `tokenUsage`
  - `estimatedCostUsd`
  - `fallbackTriggered`

## 7. Frontend — clean two-column workspace

### Left: Bhai chat

Six clickable starter prompts:
1. Plan my next 3 days for Operating Systems.
2. What should I study for [Subject Name]?
3. How much should I study for [Subject Name]?
4. How can I clear my ATKT in [Subject Name]?
5. Where am I weak right now and what should I fix first?
6. What notes or Kabir packs have I already made for [Subject Name]?

Subject placeholders should be populated from the active persona's subjects.

Also include:
- Streaming chat answer.
- Live tool-step pills, clearly distinguishing tool execution from answer streaming.
- Interactive Action Cards that update persisted state.
- Developer Trace Drawer/Modal for each assistant message, showing tools, arguments, latency and cost.

### Right: Student Snapshot & My Plan

Show:
- Subject/material completion and remaining pages/materials.
- Weak subjects/modules.
- Existing Pluto notes, Kabir packs and Lilic doubts.
- Today's and upcoming study tasks.

The plan must update immediately after an Action Card click and survive a page refresh.

## 8. Optional bonuses — only after mandatory requirements

- CLI or Vitest evaluation script with eight prompts, asserting expected tool calls and no invented scores/notes.
- Short-TTL response cache with `cacheHit: true` in Trace Drawer.

## 9. Submission

- GitHub repository.
- `.env.example`, no secrets, self-seeded data.
- `README.md` with architecture diagram and setup in under three minutes.
- 2–3 minute Loom showing persona switch, multi-tool query grounded in progress and existing Pluto/Kabir work, Action Card mutation, simulated fallback and Trace Drawer.
