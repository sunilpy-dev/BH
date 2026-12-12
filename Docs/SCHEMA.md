# Data Model and Backend Tool Contracts

## General conventions

- MongoDB database: `bhai`.
- Use stable string identifiers for seeded demo students, e.g. `rohan`, `priya`, `arjun`.
- Include `studentId` on student-owned records.
- Include `subjectId` and/or normalized `subject` where appropriate for filtering.
- Store timestamps as BSON Date values.
- Validate all data crossing tool boundaries with Zod.
- Keep independent query/update entities in separate documents. Embed small nested structures only when they are naturally owned and read together.
- Avoid one giant student document containing all history and artifacts.

## Collections

### `students`

Suggested fields:
- `_id`
- `studentId` (unique stable ID)
- `name`
- `semester`
- `personaLabel`
- `subjects` (array of subject IDs or compact subject references)
- `dailyStudyTargetHours`
- `currentStreak`
- `createdAt`, `updatedAt`

### `subjects`

- `_id`
- `subjectId`
- `code`
- `name`
- `semester`
- `studentId` if subject enrollment is student-specific
- `createdAt`, `updatedAt`

### `material_progress`

One record per student, subject and material type/material item.

- `_id`
- `studentId`
- `subjectId`
- `subject`
- `materialType`: `BH_NOTES | PYQ | VIVA_IMP | QBANK`
- `title`
- `module`
- `totalPages` or `totalItems`
- `completedPages` or `completedItems`
- `completionPercent`
- `remainingPages` or `remainingItems`
- `updatedAt`

Do not store contradictory completion values. Prefer deriving percentages/remaining counts from totals where possible.

### `module_performance`

- `_id`
- `studentId`
- `subjectId`
- `subject`
- `moduleId`
- `moduleName`
- `quizScorePercent`
- `labScorePercent`
- `attemptCount`
- `lastAttemptAt`

### `agent_artifacts`

- `_id`
- `studentId`
- `subjectId`
- `subject`
- `agentType`: `PLUTO | KABIR | LILIC`
- `artifactType`: `NOTE | QBANK | PYQ_PACK | VIVA_IMP | FORMULA_LIST | DOUBT`
- `title`
- `summary`
- `content` (flexible nested document, validated by artifact-type schema)
- `createdAt`
- optional `module`, `tags`, `sourceReference`

Seed Rohan's Pluto Banker's Algorithm note and Kabir Deadlocks QBank.

### `study_tasks`

- `_id`
- `studentId`
- `subjectId`
- `subject`
- `title`
- `description`
- `taskType`
- `status`: `TODO | IN_PROGRESS | DONE`
- `dueDate`
- `scheduledDate`
- `estimatedMinutes`
- `source`: `SEEDED | ACTION_CARD | USER`
- `createdAt`, `updatedAt`

### `exams`

- `_id`
- `studentId`
- `subjectId`
- `subject`
- `examType`
- `examDate`
- `examStatus`

### `agent_traces`

- `_id`
- `studentId`
- `conversationId`
- `messageId`
- `toolsCalled` (tool names and safe argument summaries)
- `totalLatencyMs`
- `tokenUsage`
- `estimatedCostUsd`
- `fallbackTriggered`
- `createdAt`

Do not persist secrets, raw API keys or unnecessary sensitive prompt data in traces.

## Indexes

Create indexes for common access patterns, including:
- `students.studentId` unique.
- `studentId` on student-owned collections.
- Compound `studentId + subject` indexes where tools filter both.
- `studentId + agentType + artifactType` for artifacts.
- `studentId + dueDate` for study tasks.
- `studentId + examDate` for exams.
- Trace lookup by `studentId + createdAt`.

Confirm exact index definitions against implemented query patterns.

## Mandatory tool contracts

Every tool validates both input and returned output using Zod.

### `get_student_progress`

Input:
```ts
{ studentId: string; subject?: string }
```
Output should include subject/material completion, completion percentage, remaining pages/items for BH Notes/PYQs/VIVA/QBanks, reading hours versus target and streak.

### `get_weak_topics`

Input:
```ts
{ studentId: string; subject?: string }
```
Output should include quiz/lab performance by subject and module, plus a deterministic weakest-first ranking.

### `get_agent_artifacts`

Input:
```ts
{ studentId: string; subject?: string }
```
Output should include existing Pluto notes, Kabir QBanks/PYQs/VIVA IMPs/formula lists and Lilic recent doubts.

### `get_study_plan`

Input:
```ts
{ studentId: string; range: "today" | "3days" | "week" }
```
Output should include tasks, overdue tasks and exams in the requested range.

### `mutate_study_plan_or_recommend_action`

Input must be a discriminated union for supported action types:
- `SCHEDULE_REVISION`
- `OPEN_PLUTO_NOTE`
- `OPEN_KABIR_PACK`
- `START_QUIZ`
- `ASK_UZI_RULE`

The schedule action must persist a task or tasks. Other action types must return structured, validated Action Card payloads that the UI can execute or navigate with. Never return an unvalidated arbitrary URL.

## Seed data acceptance checks

- 2–3 personas exist.
- Rohan's seeded values match `ASSIGNMENT.md`.
- Artifacts are queryable by student and subject.
- At least one overdue task exists for Rohan.
- At least one upcoming exam exists for Rohan.
- Switching personas changes the returned dashboard data.
- Running the seed script more than once does not duplicate records.
