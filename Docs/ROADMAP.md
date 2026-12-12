# Implementation Roadmap — Six-Hour Deadline

## Priority principle

Finish a working end-to-end vertical slice before optional polish. Mandatory assignment requirements outrank bonus features. Keep the application runnable after each milestone.

Time allocations are targets, not guarantees. If time is slipping, reduce visual polish and optional features rather than deleting mandatory requirements.

## Phase 0 — Environment and project bootstrap (target: 20–30 min)

- [x] Verify Node/npm versions. (`v24.18.0` / `11.6.0` verified 2026-12-12)
- [x] Install MongoDB Community Server on Windows. (`8.0.4` already installed)
- [x] Confirm MongoDB service is running. (`MongoDB` service `Running`, TCP `127.0.0.1:27017` open)
- [ ] Connect Compass to `mongodb://127.0.0.1:27017`. (Compass installed; manual GUI check pending)
- [ ] Create Next.js App Router + TypeScript + Tailwind project.
- [ ] Initialize Git and verify `.gitignore`.
- [ ] Create `.env.local` and `.env.example`.

Acceptance: `npm run dev` works and Compass connects to local MongoDB.

## Phase 1 — Data model and seed data (target: 40–50 min)

- [ ] Implement MongoDB connection singleton.
- [ ] Define Zod schemas for core records and tool contracts.
- [ ] Implement collections and useful indexes.
- [ ] Seed 2–3 personas, including exact Rohan scenario.
- [ ] Seed subjects, progress, module scores, artifacts, tasks and exams.
- [ ] Make seed process idempotent.
- [ ] Verify collections and sample records in Compass.

Acceptance: data can be queried by student and persona; rerunning seed does not duplicate records.

## Phase 2 — Five backend tools (target: 50–60 min)

- [ ] `get_student_progress`
- [ ] `get_weak_topics`
- [ ] `get_agent_artifacts`
- [ ] `get_study_plan`
- [ ] `mutate_study_plan_or_recommend_action`

- [ ] Zod-validate every input and output.
- [ ] Use MongoDB queries/aggregation where appropriate.
- [ ] Test each tool against Rohan and at least one other persona.

Acceptance: tools return grounded data and action mutations persist.

## Phase 3 — Orchestration and specialist handoff (target: 45–55 min)

- [ ] Implement Bhai orchestrator and tool registration.
- [ ] Implement at least one real specialist handoff; prioritize Uzi for ATKT.
- [ ] Add Kabir/Lilic handlers if time allows.
- [ ] Add streaming response.
- [ ] Add primary model timeout and automatic fallback.
- [ ] Add per-turn trace structure and persistence/return.

Acceptance: an ATKT question retrieves data, visibly routes to Uzi, and returns a grounded answer with trace. If using demo mode, label it clearly.

## Phase 4 — Frontend workspace (target: 60–75 min)

- [ ] Two-column chat/dashboard layout.
- [ ] Persona switcher.
- [ ] Six starter prompts.
- [ ] Streaming chat and tool progress pills.
- [ ] Student progress and weak topic sections.
- [ ] Saved artifacts section.
- [ ] Live study plan.
- [ ] Action Cards.
- [ ] Trace Drawer/Modal.

Acceptance: core demo flow works from the browser.

## Phase 5 — Integration and reliability (target: 35–45 min)

- [ ] Verify Action Card mutations in MongoDB.
- [ ] Verify immediate dashboard update.
- [ ] Refresh page and verify persistence.
- [ ] Verify persona switching.
- [ ] Verify timeout/fallback path, including a controlled simulated failure.
- [ ] Verify trace values are actual or clearly marked unavailable/estimated.
- [ ] Run lint, type check and production build.
- [ ] Fix critical errors.

Acceptance: no critical blocker in the end-to-end demo.

## Phase 6 — Submission (target: 25–35 min)

- [ ] README with architecture diagram and setup instructions.
- [ ] `.env.example` with no secrets.
- [ ] Confirm `.env.local` is ignored.
- [ ] GitHub push.
- [ ] Record 2–3 minute Loom.
- [ ] Prepare concise known-limitations note.

## Optional bonuses — only if all mandatory requirements work

- [ ] Eight-prompt evaluation script.
- [ ] Short-TTL cache and `cacheHit` trace badge.

## Demo scenario

Use Rohan:
1. Switch to Rohan.
2. Ask: "How can I clear my ATKT in Operating Systems?"
3. Show tool progress for progress, weak topics, artifacts and study plan.
4. Show real Uzi handoff for ATKT rule handling.
5. Answer cites 42% notes completion, 18 pages remaining, 30% Deadlocks, existing Kabir QBank and Pluto note.
6. Click Add 3-Day OS ATKT Recovery Plan.
7. Show My Plan update.
8. Refresh and prove persistence.
9. Open Trace Drawer.
10. Demonstrate fallback using a controlled primary-provider failure or explicitly labelled simulated fallback.

## Scope-cut order if behind schedule

Cut in this order:
1. Optional cache.
2. Optional evaluation script.
3. Extra visual polish and animations.
4. Additional nonessential specialist handlers (retain at least one real handoff).
5. Nonessential dashboard decorations.

Do NOT cut:
- Five required backend tools.
- Zod input/output validation.
- Seeded personas and persona switcher.
- At least one specialist handoff.
- Timeout and two-model/provider fallback path.
- Per-turn trace.
- Functional Action Cards and persisted study-plan mutation.
- Required two-column workspace and core dashboard.
