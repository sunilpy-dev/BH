import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { loadLocalEnv } from "@/lib/db/load-env";
import { closeMongoClient, getDb } from "@/lib/db/mongodb";
import { COLLECTION_NAMES, type CollectionName } from "@/lib/schemas";
import {
  get_agent_artifacts,
  get_student_progress,
  get_study_plan,
  get_weak_topics,
  mutate_study_plan_or_recommend_action,
} from "@/lib/tools";

loadLocalEnv();

const createdTestTaskIds = new Set<string>();
const initialCollectionCounts: Partial<Record<CollectionName, number>> = {};

async function captureCollectionCounts(): Promise<Record<CollectionName, number>> {
  const db = await getDb();
  const counts = {} as Record<CollectionName, number>;
  for (const name of Object.values(COLLECTION_NAMES)) {
    counts[name] = await db.collection(name).countDocuments();
  }
  return counts;
}

describe("Bhai Phase 2 Backend Tools Integration Tests", () => {
  before(async () => {
    const counts = await captureCollectionCounts();
    Object.assign(initialCollectionCounts, counts);
    assert.equal(counts.students, 3, "Expected 3 seeded students before running tests");
  });

  after(async () => {
    try {
      if (createdTestTaskIds.size > 0) {
        const db = await getDb();
        for (const taskId of createdTestTaskIds) {
          await db.collection(COLLECTION_NAMES.STUDY_TASKS).deleteOne({ taskId });
        }
      }

      const finalCounts = await captureCollectionCounts();
      for (const name of Object.values(COLLECTION_NAMES)) {
        assert.equal(
          finalCounts[name],
          initialCollectionCounts[name],
          `Collection ${name} count changed after test cleanup`
        );
      }
    } finally {
      await closeMongoClient();
    }
  });

  describe("get_student_progress", () => {
    it("returns Rohan overall progress across all 3 subjects without inventing reading hours", async () => {
      const res = await get_student_progress({ studentId: "rohan" });
      assert.equal(res.ok, true);
      if (!res.ok) return;

      assert.equal(res.data.student.studentId, "rohan");
      assert.equal(res.data.student.currentStreak, 2);
      assert.equal(res.data.subjects.length, 3);
      assert.equal(res.data.readingHoursVsTarget.dailyTargetHours, 4.5);
      assert.equal(res.data.readingHoursVsTarget.actualReadingHours, null);
      assert.equal(res.data.readingHoursVsTarget.status, "UNAVAILABLE");
    });

    it("returns Rohan Operating Systems progress with 42% BH Notes, 18 remaining pages, and 0/3 PYQs", async () => {
      const res = await get_student_progress({
        studentId: "rohan",
        subject: "Operating Systems",
      });
      assert.equal(res.ok, true);
      if (!res.ok) return;

      assert.equal(res.data.subjectFilter.matchedSubjectId, "os");
      assert.equal(res.data.subjects.length, 1);

      const bhNotes = res.data.byMaterialType.find(
        (m) => m.materialType === "BH_NOTES"
      );
      assert.ok(bhNotes);
      assert.equal(bhNotes.unit, "pages");
      assert.equal(bhNotes.completed, 13);
      assert.equal(bhNotes.total, 31);
      assert.equal(bhNotes.remaining, 18);
      assert.equal(bhNotes.completionPercentage, 42);

      const pyq = res.data.byMaterialType.find((m) => m.materialType === "PYQ");
      assert.ok(pyq);
      assert.equal(pyq.unit, "items");
      assert.equal(pyq.completed, 0);
      assert.equal(pyq.total, 3);
      assert.equal(pyq.remaining, 3);
      assert.equal(pyq.completionPercentage, 0);
    });

    it("returns Priya and Arjun progress accurately", async () => {
      const priyaRes = await get_student_progress({ studentId: "priya" });
      assert.equal(priyaRes.ok, true);
      if (priyaRes.ok) {
        assert.equal(priyaRes.data.subjects.length, 3);
        assert.equal(priyaRes.data.student.currentStreak, 1);
      }

      const arjunRes = await get_student_progress({ studentId: "arjun" });
      assert.equal(arjunRes.ok, true);
      if (arjunRes.ok) {
        assert.equal(arjunRes.data.subjects.length, 3);
        assert.equal(arjunRes.data.student.currentStreak, 14);
        assert.ok(arjunRes.data.overallSummary.averageCompletionPercentage >= 75);
      }
    });

    it("handles unmatched subject filter, unknown student, and invalid student ID", async () => {
      const unmatchedSubject = await get_student_progress({
        studentId: "rohan",
        subject: "Theory of Computation",
      });
      assert.equal(unmatchedSubject.ok, true);
      if (unmatchedSubject.ok) {
        assert.equal(unmatchedSubject.data.subjectFilter.matchedSubjectId, null);
        assert.equal(unmatchedSubject.data.subjects.length, 0);
      }

      const unknownStudent = await get_student_progress({
        studentId: "unknown_student_999",
      });
      assert.equal(unknownStudent.ok, false);
      if (!unknownStudent.ok) {
        assert.equal(unknownStudent.error.code, "NOT_FOUND");
      }

      const invalidStudent = await get_student_progress({
        studentId: "bad id!",
      });
      assert.equal(invalidStudent.ok, false);
      if (!invalidStudent.ok) {
        assert.equal(invalidStudent.error.code, "VALIDATION_ERROR");
      }
    });
  });

  describe("get_weak_topics", () => {
    it("ranks Rohan OS weak topics deterministically with Deadlocks 30% first and Memory Management 45% second", async () => {
      const res = await get_weak_topics({
        studentId: "rohan",
        subject: "os",
      });
      assert.equal(res.ok, true);
      if (!res.ok) return;

      assert.equal(res.data.weakTopics.length, 4);
      assert.equal(res.data.weakTopics[0].moduleNumber, 3);
      assert.equal(res.data.weakTopics[0].moduleName, "Deadlocks");
      assert.equal(res.data.weakTopics[0].quizScore, 30);
      assert.equal(res.data.weakTopics[0].weaknessPriority, "CRITICAL");
      assert.equal(res.data.weakTopics[0].rank, 1);

      assert.equal(res.data.weakTopics[1].moduleNumber, 4);
      assert.equal(res.data.weakTopics[1].moduleName, "Memory Management");
      assert.equal(res.data.weakTopics[1].quizScore, 45);
      assert.equal(res.data.weakTopics[1].weaknessPriority, "HIGH");
      assert.equal(res.data.weakTopics[1].rank, 2);
    });

    it("handles Priya weak modules and unattempted module without ranking unattempted as zero", async () => {
      const res = await get_weak_topics({ studentId: "priya" });
      assert.equal(res.ok, true);
      if (!res.ok) return;

      assert.equal(res.data.weakTopics[0].subjectId, "toc");
      assert.equal(res.data.weakTopics[0].quizScore, 34);
      assert.equal(res.data.unattemptedTopics.length, 1);
      assert.equal(res.data.unattemptedTopics[0].subjectId, "toc");
      assert.equal(res.data.unattemptedTopics[0].moduleNumber, 4);
      assert.equal(res.data.unattemptedTopics[0].attemptCount, 0);
      assert.equal(res.data.unattemptedTopics[0].weaknessPriority, "UNATTEMPTED");
    });

    it("returns Arjun stronger modules and validates subject filter / invalid input", async () => {
      const arjunRes = await get_weak_topics({ studentId: "arjun" });
      assert.equal(arjunRes.ok, true);
      if (arjunRes.ok) {
        assert.ok(arjunRes.data.weakTopics.length >= 3);
        assert.ok(
          arjunRes.data.weakTopics.every((t) => t.weaknessPriority === "LOW")
        );
      }

      const invalidRes = await get_weak_topics({ studentId: "" });
      assert.equal(invalidRes.ok, false);
      if (!invalidRes.ok) {
        assert.equal(invalidRes.error.code, "VALIDATION_ERROR");
      }
    });
  });

  describe("get_agent_artifacts", () => {
    it("retrieves Rohan's Kabir QBank, Pluto Banker's Algorithm Note, and Lilic Doubt with real dates", async () => {
      const res = await get_agent_artifacts({
        studentId: "rohan",
        subject: "Operating Systems",
      });
      assert.equal(res.ok, true);
      if (!res.ok) return;

      assert.equal(res.data.totalCount, 3);
      assert.deepEqual(res.data.countsByAgent, { PLUTO: 1, KABIR: 1, LILIC: 1 });

      const ids = res.data.artifacts.map((a) => a.artifactId);
      assert.ok(ids.includes("art-rohan-kabir-deadlocks"));
      assert.ok(ids.includes("art-rohan-pluto-banker"));
      assert.ok(ids.includes("art-rohan-lilic-thrashing"));

      const plutoNote = res.data.artifacts.find(
        (a) => a.artifactId === "art-rohan-pluto-banker"
      );
      const lilicDoubt = res.data.artifacts.find(
        (a) => a.artifactId === "art-rohan-lilic-thrashing"
      );
      assert.ok(plutoNote && lilicDoubt);
      assert.ok(
        new Date(plutoNote.createdAt).getTime() <
          new Date(lilicDoubt.createdAt).getTime()
      );
    });

    it("retrieves Priya and Arjun artifacts, filters by subject, and validates errors", async () => {
      const priyaRes = await get_agent_artifacts({ studentId: "priya" });
      assert.equal(priyaRes.ok, true);
      if (priyaRes.ok) {
        assert.equal(priyaRes.data.totalCount, 4);
      }

      const arjunRes = await get_agent_artifacts({ studentId: "arjun" });
      assert.equal(arjunRes.ok, true);
      if (arjunRes.ok) {
        assert.equal(arjunRes.data.totalCount, 2);
      }

      const dbmsRes = await get_agent_artifacts({
        studentId: "rohan",
        subject: "dbms",
      });
      assert.equal(dbmsRes.ok, true);
      if (dbmsRes.ok) {
        assert.equal(dbmsRes.data.totalCount, 0);
      }

      const missingRes = await get_agent_artifacts({ studentId: "ghost_user" });
      assert.equal(missingRes.ok, false);
      if (!missingRes.ok) {
        assert.equal(missingRes.error.code, "NOT_FOUND");
      }

      const invalidRes = await get_agent_artifacts({ studentId: "invalid id!" });
      assert.equal(invalidRes.ok, false);
      if (!invalidRes.ok) {
        assert.equal(invalidRes.error.code, "VALIDATION_ERROR");
      }
    });
  });

  describe("get_study_plan", () => {
    it("surfaces Rohan's overdue task, OS ATKT exam, and respects today/3days/week ranges without misclassifying completed tasks", async () => {
      const todayRes = await get_study_plan({ studentId: "rohan", range: "today" });
      assert.equal(todayRes.ok, true);
      if (!todayRes.ok) return;

      assert.ok(
        todayRes.data.overdueTasks.some(
          (t) => t.taskId === "task-rohan-overdue-1" && t.status === "OVERDUE"
        )
      );
      assert.ok(
        todayRes.data.upcomingTasks.some(
          (t) => t.taskId === "task-rohan-today-1"
        )
      );
      assert.ok(
        !todayRes.data.upcomingTasks.some(
          (t) => t.taskId === "task-rohan-tomorrow-1"
        )
      );
      assert.ok(
        todayRes.data.completedTasks.some(
          (t) => t.taskId === "task-rohan-done-1"
        )
      );
      assert.ok(
        !todayRes.data.overdueTasks.some(
          (t) => t.taskId === "task-rohan-done-1"
        )
      );

      const osExamToday = todayRes.data.upcomingExams.find(
        (e) => e.examId === "exam-rohan-os-atkt"
      );
      assert.ok(osExamToday);
      assert.equal(osExamToday.examType, "ATKT");
      assert.equal(osExamToday.daysRemaining, 4);
      assert.equal(osExamToday.withinSelectedRange, false);

      const threeDayRes = await get_study_plan({
        studentId: "rohan",
        range: "3days",
      });
      assert.equal(threeDayRes.ok, true);
      if (threeDayRes.ok) {
        assert.ok(
          threeDayRes.data.upcomingTasks.some(
            (t) => t.taskId === "task-rohan-tomorrow-1"
          )
        );
      }

      const weekRes = await get_study_plan({ studentId: "rohan", range: "week" });
      assert.equal(weekRes.ok, true);
      if (weekRes.ok) {
        const osExamWeek = weekRes.data.upcomingExams.find(
          (e) => e.examId === "exam-rohan-os-atkt"
        );
        assert.ok(osExamWeek);
        assert.equal(osExamWeek.withinSelectedRange, true);
      }
    });

    it("returns Priya and Arjun tasks and honors local date boundaries", async () => {
      const priyaRes = await get_study_plan({ studentId: "priya", range: "week" });
      assert.equal(priyaRes.ok, true);
      if (priyaRes.ok) {
        assert.equal(priyaRes.data.overdueTasks.length, 1);
        assert.equal(priyaRes.data.completedTasks.length, 1);
        assert.ok(priyaRes.data.upcomingTasks.length >= 2);
      }

      const arjunRes = await get_study_plan({ studentId: "arjun", range: "week" });
      assert.equal(arjunRes.ok, true);
      if (arjunRes.ok) {
        assert.equal(arjunRes.data.overdueTasks.length, 0);
        assert.equal(arjunRes.data.completedTasks.length, 2);
        assert.equal(arjunRes.data.upcomingTasks.length, 2);
      }

      // Boundary check: referenceDate set to 23:55 local today must still classify tomorrow's 10:00 task outside "today"
      const now = new Date();
      const lateToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        55,
        0,
        0
      );
      const boundaryRes = await get_study_plan({
        studentId: "rohan",
        range: "today",
        referenceDate: lateToday,
      });
      assert.equal(boundaryRes.ok, true);
      if (boundaryRes.ok) {
        assert.ok(
          !boundaryRes.data.upcomingTasks.some(
            (t) => t.taskId === "task-rohan-tomorrow-1"
          )
        );
      }
    });
  });

  describe("mutate_study_plan_or_recommend_action", () => {
    it("persists a SCHEDULE_REVISION task, surfaces it in get_study_plan, and avoids duplicates on retry", async () => {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + 1);
      const dateIso = `${targetDate.getFullYear()}-${String(
        targetDate.getMonth() + 1
      ).padStart(2, "0")}-${String(targetDate.getDate()).padStart(2, "0")}`;

      const payload = {
        studentId: "rohan",
        action: {
          type: "SCHEDULE_REVISION" as const,
          subjectId: "os",
          title: "Phase 2 Test: OS Deadlocks Recovery Block",
          description: "Test revision block created during Phase 2 integration tests.",
          scheduledDate: dateIso,
          startTime: "21:00",
          durationMinutes: 45,
          priority: "CRITICAL" as const,
          idempotencyKey: "phase2_test_rohan_os_block",
        },
      };

      const firstRes = await mutate_study_plan_or_recommend_action(payload);
      assert.equal(firstRes.ok, true);
      if (!firstRes.ok || firstRes.data.actionType !== "SCHEDULE_REVISION") {
        assert.fail("Expected SCHEDULE_REVISION success");
      }

      const createdTaskId = firstRes.data.task.taskId;
      createdTestTaskIds.add(createdTaskId);
      assert.equal(firstRes.data.mutated, true);
      assert.equal(firstRes.data.alreadyExisted, false);
      assert.equal(firstRes.data.task.source, "ACTION_CARD");

      const planAfterFirst = await get_study_plan({
        studentId: "rohan",
        range: "3days",
      });
      assert.equal(planAfterFirst.ok, true);
      if (planAfterFirst.ok) {
        assert.ok(
          planAfterFirst.data.upcomingTasks.some(
            (t) => t.taskId === createdTaskId
          )
        );
      }

      const secondRes = await mutate_study_plan_or_recommend_action(payload);
      assert.equal(secondRes.ok, true);
      if (!secondRes.ok || secondRes.data.actionType !== "SCHEDULE_REVISION") {
        assert.fail("Expected SCHEDULE_REVISION idempotent response");
      }
      assert.equal(secondRes.data.alreadyExisted, true);
      assert.equal(secondRes.data.task.taskId, createdTaskId);

      const db = await getDb();
      const matchingCount = await db
        .collection(COLLECTION_NAMES.STUDY_TASKS)
        .countDocuments({ taskId: createdTaskId });
      assert.equal(matchingCount, 1);
    });

    it("rejects invalid student, foreign subject, invalid date, and invalid duration", async () => {
      const missingStudent = await mutate_study_plan_or_recommend_action({
        studentId: "missing_student",
        action: {
          type: "SCHEDULE_REVISION",
          subjectId: "os",
          title: "Invalid",
          description: "Invalid",
          scheduledDate: "2026-12-13",
          durationMinutes: 30,
        },
      });
      assert.equal(missingStudent.ok, false);
      if (!missingStudent.ok) assert.equal(missingStudent.error.code, "NOT_FOUND");

      const foreignSubject = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "SCHEDULE_REVISION",
          subjectId: "toc",
          title: "Foreign Subject",
          description: "Belongs to Priya",
          scheduledDate: "2026-12-13",
          durationMinutes: 30,
        },
      });
      assert.equal(foreignSubject.ok, false);
      if (!foreignSubject.ok) assert.equal(foreignSubject.error.code, "NOT_FOUND");

      const invalidDate = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "SCHEDULE_REVISION",
          subjectId: "os",
          title: "Bad Date",
          description: "Invalid calendar date",
          scheduledDate: "2026-02-31",
          durationMinutes: 30,
        },
      });
      assert.equal(invalidDate.ok, false);
      if (!invalidDate.ok) assert.equal(invalidDate.error.code, "VALIDATION_ERROR");

      const invalidDuration = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "SCHEDULE_REVISION",
          subjectId: "os",
          title: "Bad Duration",
          description: "Too short",
          scheduledDate: "2026-12-13",
          durationMinutes: 2,
        },
      });
      assert.equal(invalidDuration.ok, false);
      if (!invalidDuration.ok) {
        assert.equal(invalidDuration.error.code, "VALIDATION_ERROR");
      }
    });

    it("handles OPEN_PLUTO_NOTE, OPEN_KABIR_PACK, START_QUIZ, ASK_UZI_RULE, and rejects foreign artifact ownership", async () => {
      const plutoRes = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "OPEN_PLUTO_NOTE",
          artifactId: "art-rohan-pluto-banker",
        },
      });
      assert.equal(plutoRes.ok, true);
      if (plutoRes.ok && plutoRes.data.actionType === "OPEN_PLUTO_NOTE") {
        assert.equal(plutoRes.data.mutated, false);
        assert.equal(plutoRes.data.card.title, "Banker's Algorithm Revision Note");
      } else {
        assert.fail("Expected OPEN_PLUTO_NOTE card");
      }

      const kabirRes = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "OPEN_KABIR_PACK",
          artifactId: "art-rohan-kabir-deadlocks",
        },
      });
      assert.equal(kabirRes.ok, true);
      if (kabirRes.ok && kabirRes.data.actionType === "OPEN_KABIR_PACK") {
        assert.equal(kabirRes.data.mutated, false);
        assert.equal(kabirRes.data.card.title, "Deadlocks High-Yield QBank");
      } else {
        assert.fail("Expected OPEN_KABIR_PACK card");
      }

      const quizRes = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "START_QUIZ",
          subjectId: "os",
          moduleNumber: 3,
        },
      });
      assert.equal(quizRes.ok, true);
      if (quizRes.ok && quizRes.data.actionType === "START_QUIZ") {
        assert.equal(quizRes.data.executed, false);
        assert.equal(
          quizRes.data.card.linkedQBankArtifactId,
          "art-rohan-kabir-deadlocks"
        );
      } else {
        assert.fail("Expected START_QUIZ card");
      }

      const uziRes = await mutate_study_plan_or_recommend_action({
        studentId: "rohan",
        action: {
          type: "ASK_UZI_RULE",
          subjectId: "os",
          question: "How many ATKT attempts are allowed for Mumbai University Sem 5?",
        },
      });
      assert.equal(uziRes.ok, true);
      if (uziRes.ok && uziRes.data.actionType === "ASK_UZI_RULE") {
        assert.equal(uziRes.data.consulted, false);
        assert.equal(uziRes.data.handoffRequest.targetSpecialist, "UZI");
        assert.equal(uziRes.data.handoffRequest.subjectName, "Operating Systems");
      } else {
        assert.fail("Expected ASK_UZI_RULE handoff request");
      }

      const wrongOwner = await mutate_study_plan_or_recommend_action({
        studentId: "priya",
        action: {
          type: "OPEN_PLUTO_NOTE",
          artifactId: "art-rohan-pluto-banker",
        },
      });
      assert.equal(wrongOwner.ok, false);
      if (!wrongOwner.ok) {
        assert.equal(wrongOwner.error.code, "CONFLICT");
      }
    });
  });
});
