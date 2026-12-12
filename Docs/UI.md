# UI Specification — Bhai Workspace

## Product experience

Build a clean, responsive two-column study workspace. The interface should feel like a focused study assistant, not a generic admin dashboard.

## Main layout

### Left/main panel — Bhai chat

Include:
- App identity/title: Bhai — Study Orchestrator.
- Active student persona indicator.
- One-click persona switcher.
- Conversation history.
- Chat input and send control.
- Six starter prompts from `ASSIGNMENT.md`.
- Streaming assistant response.
- Tool progress pills.
- Specialist handoff indicator.
- Action Cards attached to relevant assistant messages.
- Trace Drawer/Modal for each assistant message.

### Starter prompts

1. Plan my next 3 days for Operating Systems.
2. What should I study for [Subject Name]?
3. How much should I study for [Subject Name]?
4. How can I clear my ATKT in [Subject Name]?
5. Where am I weak right now and what should I fix first?
6. What notes or Kabir packs have I already made for [Subject Name]?

Populate `[Subject Name]` using the active persona's subjects. For prompt 1, use a subject actually enrolled by the selected persona; do not assume every persona studies OS.

### Tool progress states

Show clear, human-readable states, for example:
- Checking study progress…
- Reviewing quiz and lab scores…
- Finding saved Pluto/Kabir/Lilic work…
- Checking your study plan…
- Consulting Uzi/Kabir/Lilic…
- Preparing your recommendation…
- Streaming answer…

Only show steps that actually occur. Mark completed steps distinctly from in-progress steps.

### Action Cards

Support the assignment's action types:
- `SCHEDULE_REVISION` — persist revision task(s), then refresh/update My Plan.
- `OPEN_PLUTO_NOTE` — open the selected saved Pluto note in an in-app detail view or modal.
- `OPEN_KABIR_PACK` — open the selected Kabir artifact in an in-app detail view or modal.
- `START_QUIZ` — navigate to or open a meaningful quiz-start/demo view.
- `ASK_UZI_RULE` — invoke the Uzi specialist handler; do not make this a fake navigation-only button.

Cards must have real click handlers, clear loading/disabled states and success/error feedback.

### Trace Drawer/Modal

For each assistant turn, show:
- Tool names called.
- Safe arguments.
- Per-tool latency where available.
- Total latency.
- Token usage where available.
- Estimated cost.
- Fallback triggered true/false.
- Clear demo/simulated marker if the trace came from demo mode.

Do not invent metrics. If provider usage or cost is unavailable, show `Unavailable` or a clearly labelled estimate rather than a fabricated exact value.

## Right panel — Student Snapshot & My Plan

Show:
1. Student identity, semester and active persona.
2. Upcoming exam countdown/date where grounded in seeded data.
3. Subject/material completion.
4. Remaining pages/items for BH Notes, PYQs, VIVA IMPs and QBanks.
5. Weak subjects/modules with scores.
6. Saved agent work grouped by Lilic, Pluto and Kabir.
7. Today's and upcoming study tasks, including overdue status.

The right panel must refresh immediately after successful Action Card mutations and reflect persisted data after browser refresh.

## Visual and interaction principles

- Prioritize readability and clear information hierarchy.
- Responsive behavior: stack panels on narrow screens.
- Use consistent spacing and restrained color.
- Make loading, empty, error and success states visible.
- Do not add decorative charts if a simple progress bar or score list communicates the information better.
- Avoid fake controls and placeholder buttons that do nothing.
- Avoid excessive animation; the streaming/tool progress itself communicates activity.

## UI acceptance checklist

- [ ] Two-column workspace on desktop.
- [ ] Responsive stacked layout on smaller screens.
- [ ] Persona switcher changes all student-specific data.
- [ ] Six starter prompts work and use active persona subjects.
- [ ] Streaming answer is visible.
- [ ] Tool-step pills reflect real tool execution.
- [ ] Specialist handoff is visible and real.
- [ ] Action Cards execute their action.
- [ ] Revision action persists and updates My Plan immediately.
- [ ] Plan remains updated after refresh.
- [ ] Trace drawer shows actual per-turn trace data.
