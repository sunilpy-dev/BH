import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionCardList } from "@/components/actions/ActionCardList";
import { buildBhaiSystemPrompt } from "@/lib/agent/prompts";
import type { Student, StudyTask } from "@/lib/schemas";
import { buildStudyPlanData } from "../get-study-plan";
import { evaluateScheduleContext } from "../mutate-study-plan";

const now = new Date("2026-12-15T09:00:00.000Z");

const MOCK_STUDENT: Student = {
  studentId: "rohan",
  name: "Rohan Deshmukh",
  semester: 5,
  university: "Mumbai University",
  course: "B.E. Computer Engineering",
  personaLabel: "ATKT Recovery Mode",
  currentSubjects: ["os"],
  dailyStudyTargetHours: 4,
  currentStreak: 3,
  createdAt: now,
  updatedAt: now,
};

test("HR-02: buildStudyPlanData explicitly marks timetable and free/busy availability as unstored", () => {
  const plan = buildStudyPlanData({
    studentId: "rohan",
    range: "3days",
    referenceDate: now,
    tasks: [],
    exams: [],
  });

  assert.equal(plan.availabilityContext?.timetableStored, false);
  assert.equal(plan.availabilityContext?.freeBusyChecked, false);
  assert.match(plan.availabilityContext?.note ?? "", /not stored/i);
});

test("HR-02: evaluateScheduleContext detects default 18:00 start time and overlapping study tasks without claiming free slots", () => {
  const scheduledDate = new Date(2026, 11, 18, 18, 0, 0, 0);
  const existingOverlapTask: StudyTask = {
    taskId: "task-existing-overlap",
    studentId: "rohan",
    subjectId: "os",
    subjectName: "Operating Systems",
    title: "Existing OS Evening Drill",
    description: "Scheduled earlier.",
    scheduledDate: new Date(2026, 11, 18, 18, 30, 0, 0),
    startTime: "18:30",
    durationMinutes: 45,
    status: "PENDING",
    priority: "HIGH",
    source: "SEEDED",
    createdAt: now,
    updatedAt: now,
  };
  const completedTaskSameHour: StudyTask = {
    taskId: "task-completed-ignore",
    studentId: "rohan",
    subjectId: "os",
    subjectName: "Operating Systems",
    title: "Completed Earlier Task",
    description: "Should not trigger overlap.",
    scheduledDate: new Date(2026, 11, 18, 18, 0, 0, 0),
    startTime: "18:00",
    durationMinutes: 60,
    status: "COMPLETED",
    priority: "LOW",
    source: "SEEDED",
    createdAt: now,
    updatedAt: now,
  };

  const result = evaluateScheduleContext({
    taskId: "task-new",
    rawScheduledDate: "2026-12-18",
    scheduledDate,
    durationMinutes: 60,
    sameDayTasks: [existingOverlapTask, completedTaskSameHour],
    alreadyExisted: false,
  });

  assert.equal(result.schedulingMetadata.timetableChecked, false);
  assert.equal(result.schedulingMetadata.defaultStartTimeApplied, true);
  assert.equal(result.schedulingMetadata.resolvedStartTime, "18:00");
  assert.equal(result.schedulingMetadata.existingTasksOnSameDate, 1);
  assert.deepEqual(result.schedulingMetadata.overlappingTaskTitles, [
    "Existing OS Evening Drill",
  ]);
  assert.match(result.message, /Default 18:00 local time was used/);
  assert.match(result.message, /Existing OS Evening Drill/);
  assert.match(result.message, /not stored in MongoDB/);

  const prompt = buildBhaiSystemPrompt(MOCK_STUDENT);
  assert.match(prompt, /timetableChecked === false/);
  assert.match(prompt, /NEVER claim a time slot is guaranteed free/);
});

test("HR-09: ASK_UZI_RULE Action Card clearly states it prepares a handoff request rather than verifying official rules", () => {
  const html = renderToStaticMarkup(
    React.createElement(ActionCardList, {
      cards: [
        {
          actionType: "ASK_UZI_RULE",
          mutated: false,
          consulted: false,
          handoffRequest: {
            targetSpecialist: "UZI",
            status: "HANDOFF_REQUESTED",
            studentId: "rohan",
            university: "Mumbai University",
            course: "B.E. Computer Engineering",
            semester: 5,
            subjectId: "os",
            subjectName: "Operating Systems",
            question: "What are ATKT grace mark rules?",
          },
        },
      ],
      pendingIndex: null,
      actionFeedbackByIndex: {},
      onTriggerAction: () => {},
    })
  );

  assert.doesNotMatch(html, /Validate Uzi Handoff Request/);
  assert.match(html, /Prepare Uzi Handoff Request/);
  assert.match(html, /university circulars and ATKT rules are not verified automatically/i);
});
