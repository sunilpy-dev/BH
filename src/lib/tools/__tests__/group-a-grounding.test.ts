import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StudentSnapshotPanel } from "@/components/dashboard/StudentSnapshotPanel";
import { buildBhaiSystemPrompt } from "@/lib/agent/prompts";
import {
  handleKabirSpecialist,
  handleLilicSpecialist,
  handlePlutoSpecialist,
  handleUziSpecialist,
} from "@/lib/agent/specialists";
import type {
  AgentArtifact,
  Exam,
  MaterialProgress,
  ModulePerformance,
  Student,
  Subject,
} from "@/lib/schemas";
import { buildStudentProgressData } from "../get-student-progress";
import { buildStudyPlanData } from "../get-study-plan";
import { resolveStartQuizSelection } from "../mutate-study-plan";
import { matchStudentSubject, toolSuccess } from "../shared";
import { GetStudentProgressOutputSchema } from "../get-student-progress";
import { GetStudyPlanOutputSchema } from "../get-study-plan";
import { GetAgentArtifactsOutputSchema } from "../get-agent-artifacts";
import { GetWeakTopicsOutputSchema } from "../get-weak-topics";

const now = new Date("2026-12-15T09:00:00.000Z");

const MOCK_STUDENT: Student = {
  studentId: "test-student",
  name: "Test Student",
  semester: 5,
  university: "Mumbai University",
  course: "B.E. Computer Engineering",
  personaLabel: "ATKT Recovery Mode",
  currentSubjects: ["os", "dbms", "dsa"],
  dailyStudyTargetHours: 4,
  currentStreak: 3,
  createdAt: now,
  updatedAt: now,
};

const MOCK_SUBJECTS: Subject[] = [
  {
    subjectId: "os",
    studentId: "test-student",
    subjectName: "Operating Systems",
    subjectCode: "CSC502",
    semester: 5,
    examType: "ATKT",
    examDate: new Date("2026-12-20T09:00:00.000Z"),
    createdAt: now,
    updatedAt: now,
  },
  {
    subjectId: "dbms",
    studentId: "test-student",
    subjectName: "Database Management Systems",
    subjectCode: "CSC503",
    semester: 5,
    examType: "REGULAR",
    examDate: new Date("2026-12-28T09:00:00.000Z"),
    createdAt: now,
    updatedAt: now,
  },
  {
    subjectId: "dsa",
    studentId: "test-student",
    subjectName: "Data Structures & Algorithms",
    subjectCode: "CSC504",
    semester: 5,
    examType: "REGULAR",
    examDate: new Date("2026-12-30T09:00:00.000Z"),
    createdAt: now,
    updatedAt: now,
  },
];

const MOCK_MODULES: ModulePerformance[] = [
  {
    studentId: "test-student",
    subjectId: "os",
    subjectName: "Operating Systems",
    moduleNumber: 1,
    moduleName: "Process Scheduling",
    topicName: "CPU Scheduling & Trees",
    quizScore: 70,
    labScore: 80,
    attemptCount: 2,
    lastAttemptAt: now,
    updatedAt: now,
  },
  {
    studentId: "test-student",
    subjectId: "os",
    subjectName: "Operating Systems",
    moduleNumber: 3,
    moduleName: "Deadlocks",
    topicName: "Banker's Algorithm & Resource Allocation",
    quizScore: 35,
    labScore: 40,
    attemptCount: 2,
    lastAttemptAt: now,
    updatedAt: now,
  },
  {
    studentId: "test-student",
    subjectId: "os",
    subjectName: "Operating Systems",
    moduleNumber: 4,
    moduleName: "Memory Management",
    topicName: "Paging & Page Trees",
    quizScore: 55,
    labScore: 60,
    attemptCount: 1,
    lastAttemptAt: now,
    updatedAt: now,
  },
];

const MOCK_QBANKS: AgentArtifact[] = [
  {
    artifactId: "art-kabir-os-m3",
    studentId: "test-student",
    subjectId: "os",
    subjectName: "Operating Systems",
    agentType: "KABIR",
    artifactType: "QBANK",
    title: "Deadlocks High-Yield QBank",
    description: "Banker's Algorithm numericals and Coffman condition drills.",
    module: "Module 3: Deadlocks",
    tags: ["deadlocks", "banker", "atkt"],
    content: "Q1. State the 4 Coffman conditions.",
    createdAt: now,
    updatedAt: now,
  },
];

// ---------------------------------------------------------------------------
// HR-05: Ambiguous & Token-Safe Subject Matching
// ---------------------------------------------------------------------------

test("HR-05: matchStudentSubject rejects ambiguous fragments and flags multiple matches instead of picking subjects[0]", () => {
  const systemsMatch = matchStudentSubject(MOCK_SUBJECTS, "Systems");
  assert.equal(systemsMatch.matchedSubject, null);
  assert.equal(systemsMatch.matchType, "AMBIGUOUS");
  assert.deepEqual(systemsMatch.ambiguousCandidates, [
    "Operating Systems",
    "Database Management Systems",
  ]);

  // "Data" must match "Data Structures & Algorithms" (word="data"), NOT "Database Management Systems" ("database")
  const dataMatch = matchStudentSubject(MOCK_SUBJECTS, "Data");
  assert.equal(dataMatch.matchType, "PARTIAL_UNAMBIGUOUS");
  assert.equal(dataMatch.matchedSubject?.subjectId, "dsa");

  // Short fragments (< 3 chars) that aren't exact subjectId/subjectCode stay UNMATCHED
  const shortMatch = matchStudentSubject(MOCK_SUBJECTS, "sy");
  assert.equal(shortMatch.matchedSubject, null);
  assert.equal(shortMatch.matchType, "UNMATCHED");

  // Exact subjectId "os" resolves unambiguously
  const exactOs = matchStudentSubject(MOCK_SUBJECTS, "os");
  assert.equal(exactOs.matchType, "EXACT");
  assert.equal(exactOs.matchedSubject?.subjectId, "os");
});

test("HR-05: all 4 specialists request clarification on AMBIGUOUS subject without guessing", async () => {
  const ambiguousProgress = toolSuccess(
    GetStudentProgressOutputSchema,
    buildStudentProgressData({
      student: MOCK_STUDENT,
      subjectMatch: matchStudentSubject(MOCK_SUBJECTS, "Systems"),
      enrolledSubjects: MOCK_SUBJECTS,
      progressRecords: [],
    })
  );

  const emptyArtifacts = toolSuccess(GetAgentArtifactsOutputSchema, {
    studentId: MOCK_STUDENT.studentId,
    subjectFilter: {
      requested: "Systems",
      matchedSubjectId: null,
      matchedSubjectName: null,
      matchType: "AMBIGUOUS",
      ambiguousMatches: ["Operating Systems", "Database Management Systems"],
    },
    totalCount: 0,
    countsByAgent: { PLUTO: 0, KABIR: 0, LILIC: 0 },
    artifacts: [],
  });

  const emptyWeak = toolSuccess(GetWeakTopicsOutputSchema, {
    studentId: MOCK_STUDENT.studentId,
    subjectFilter: {
      requested: "Systems",
      matchedSubjectId: null,
      matchedSubjectName: null,
      matchType: "AMBIGUOUS",
      ambiguousMatches: ["Operating Systems", "Database Management Systems"],
    },
    rankingMethodology: "test",
    weakTopics: [],
    unattemptedTopics: [],
  });

  const emptyPlan = toolSuccess(
    GetStudyPlanOutputSchema,
    buildStudyPlanData({
      studentId: MOCK_STUDENT.studentId,
      range: "week",
      referenceDate: now,
      tasks: [],
      exams: [],
    })
  );

  const uzi = await handleUziSpecialist({
    studentId: MOCK_STUDENT.studentId,
    subject: "Systems",
    question: "ATKT rules?",
    reason: "Rule check",
    deps: {
      getStudentProgress: async () => ambiguousProgress,
      getStudyPlan: async () => emptyPlan,
    },
  });
  const kabir = await handleKabirSpecialist({
    studentId: MOCK_STUDENT.studentId,
    subject: "Systems",
    question: "QBank?",
    reason: "QBank check",
    deps: {
      getStudentProgress: async () => ambiguousProgress,
      getAgentArtifacts: async () => emptyArtifacts,
    },
  });
  const pluto = await handlePlutoSpecialist({
    studentId: MOCK_STUDENT.studentId,
    subject: "Systems",
    question: "Notes?",
    reason: "Notes check",
    deps: {
      getStudentProgress: async () => ambiguousProgress,
      getAgentArtifacts: async () => emptyArtifacts,
    },
  });
  const lilic = await handleLilicSpecialist({
    studentId: MOCK_STUDENT.studentId,
    subject: "Systems",
    question: "Doubt?",
    reason: "Concept check",
    deps: {
      getStudentProgress: async () => ambiguousProgress,
      getAgentArtifacts: async () => emptyArtifacts,
      getWeakTopics: async () => emptyWeak,
    },
  });

  for (const res of [uzi, kabir, pluto, lilic]) {
    assert.equal(res.subjectMatched, false);
    assert.equal(res.clarificationRequired, true);
    assert.match(res.summary, /Operating Systems/);
    assert.match(res.summary, /Database Management Systems/);
  }
});

// ---------------------------------------------------------------------------
// HR-06: Untracked vs Confirmed 0% Progress
// ---------------------------------------------------------------------------

test("HR-06: buildStudentProgressData and StudentSnapshotPanel distinguish Untracked from confirmed 0%", () => {
  const confirmedZeroRecord: MaterialProgress = {
    studentId: "test-student",
    subjectId: "os",
    subjectName: "Operating Systems",
    materialType: "BH_NOTES",
    materialName: "OS Unit 1 Notes",
    totalPages: 40,
    completedPages: 0,
    completionPercentage: 0,
    remainingCount: 40,
    updatedAt: now,
  };

  // Case A: os has confirmed 0% tracked record; dbms has ZERO records (untracked)
  const mixed = buildStudentProgressData({
    student: MOCK_STUDENT,
    subjectMatch: matchStudentSubject(MOCK_SUBJECTS),
    enrolledSubjects: MOCK_SUBJECTS.slice(0, 2),
    progressRecords: [confirmedZeroRecord],
  });

  assert.equal(mixed.overallSummary.trackingStatus, "PARTIAL");
  const osSubj = mixed.subjects.find((s) => s.subjectId === "os")!;
  const dbmsSubj = mixed.subjects.find((s) => s.subjectId === "dbms")!;
  assert.equal(osSubj.progressStatus, "TRACKED");
  assert.equal(osSubj.hasProgressRecords, true);
  assert.equal(osSubj.averageCompletionPercentage, 0);
  assert.equal(dbmsSubj.progressStatus, "UNTRACKED");
  assert.equal(dbmsSubj.hasProgressRecords, false);

  const bhNotesType = mixed.byMaterialType.find((m) => m.materialType === "BH_NOTES")!;
  const pyqType = mixed.byMaterialType.find((m) => m.materialType === "PYQ")!;
  assert.equal(bhNotesType.trackingStatus, "TRACKED");
  assert.equal(pyqType.trackingStatus, "UNTRACKED");

  const html = renderToStaticMarkup(
    React.createElement(StudentSnapshotPanel, {
      persona: {
        studentId: "test-student",
        progress: mixed,
        weakTopics: {
          studentId: "test-student",
          subjectFilter: { requested: null, matchedSubjectId: null, matchedSubjectName: null },
          rankingMethodology: "test",
          weakTopics: [],
          unattemptedTopics: [],
        },
        studyPlan: buildStudyPlanData({
          studentId: "test-student",
          range: "3days",
          referenceDate: now,
          tasks: [],
          exams: [],
        }),
        artifacts: {
          studentId: "test-student",
          subjectFilter: { requested: null, matchedSubjectId: null, matchedSubjectName: null },
          totalCount: 0,
          countsByAgent: { PLUTO: 0, KABIR: 0, LILIC: 0 },
          artifacts: [],
        },
        loadedAtIso: now.toISOString(),
      },
      onOpenArtifact: () => {},
    })
  );

  // Confirmed 0% material type shows "0%" while untracked ones show "Untracked"
  assert.match(html, />0%</);
  assert.match(html, /Untracked/);
  assert.match(html, /No tracked study material progress recorded for this subject yet/);

  // Case B: Completely untracked student
  const allUntracked = buildStudentProgressData({
    student: MOCK_STUDENT,
    subjectMatch: matchStudentSubject(MOCK_SUBJECTS),
    enrolledSubjects: MOCK_SUBJECTS,
    progressRecords: [],
  });
  assert.equal(allUntracked.overallSummary.trackingStatus, "UNTRACKED");
});

// ---------------------------------------------------------------------------
// HR-01: START_QUIZ Module/Topic Validation & QBank Alignment (All 6 cases)
// ---------------------------------------------------------------------------

test("HR-01: resolveStartQuizSelection validates module/topic and aligns QBank accurately", () => {
  const osSubject = MOCK_SUBJECTS[0];

  // 1. Valid moduleNumber resolves module + aligned QBank
  const validMod3 = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    moduleNumber: 3,
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(validMod3.ok, true);
  if (validMod3.ok) {
    assert.equal(validMod3.data.card.moduleNumber, 3);
    assert.equal(validMod3.data.card.moduleName, "Deadlocks");
    assert.equal(validMod3.data.card.linkedQBankArtifactId, "art-kabir-os-m3");
  }

  // 2. Non-existent moduleNumber fails cleanly (NOT_FOUND) without falling back
  const missingMod99 = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    moduleNumber: 99,
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(missingMod99.ok, false);
  if (!missingMod99.ok) {
    assert.equal(missingMod99.code, "NOT_FOUND");
  }

  // 3. Valid moduleNumber + mismatched topicName rejects with VALIDATION_ERROR
  const mismatchedModTopic = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    moduleNumber: 1,
    topicName: "Banker's Algorithm",
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(mismatchedModTopic.ok, false);
  if (!mismatchedModTopic.ok) {
    assert.equal(mismatchedModTopic.code, "VALIDATION_ERROR");
  }

  // 4. Unambiguous topicName only (no moduleNumber) resolves exact module + aligned QBank
  const topicOnlyUnambiguous = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    topicName: "Banker's Algorithm",
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(topicOnlyUnambiguous.ok, true);
  if (topicOnlyUnambiguous.ok) {
    assert.equal(topicOnlyUnambiguous.data.card.moduleNumber, 3);
    assert.equal(topicOnlyUnambiguous.data.card.linkedQBankArtifactId, "art-kabir-os-m3");
  }

  // 5a. Unknown topicName only -> NOT_FOUND
  const unknownTopic = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    topicName: "Quantum Teleportation",
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(unknownTopic.ok, false);
  if (!unknownTopic.ok) {
    assert.equal(unknownTopic.code, "NOT_FOUND");
  }

  // 5b. Ambiguous topicName across multiple modules ("Trees") -> VALIDATION_ERROR
  const ambiguousTopic = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    topicName: "Trees",
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(ambiguousTopic.ok, false);
  if (!ambiguousTopic.ok) {
    assert.equal(ambiguousTopic.code, "VALIDATION_ERROR");
  }

  // 6. Neither moduleNumber nor topicName -> subject-level card, NO modules[0] fallback, NO mismatched module QBank
  const subjectLevelOnly = resolveStartQuizSelection({
    studentId: "test-student",
    subject: osSubject,
    modulePerformances: MOCK_MODULES,
    kabirQBankArtifacts: MOCK_QBANKS,
  });
  assert.equal(subjectLevelOnly.ok, true);
  if (subjectLevelOnly.ok) {
    assert.equal(subjectLevelOnly.data.card.moduleNumber, null);
    assert.equal(subjectLevelOnly.data.card.moduleName, null);
    assert.equal(subjectLevelOnly.data.card.topicName, null);
    assert.equal(subjectLevelOnly.data.card.linkedQBankArtifactId, null);
  }
});

// ---------------------------------------------------------------------------
// HR-04: Uzi Exam Selection & Past/Completed Exam Summary
// ---------------------------------------------------------------------------

test("HR-04: Uzi avoids guessing upcomingExams[0] when ATKT count != 1 and surfaces pastOrCompletedCount", async () => {
  const progressAll = toolSuccess(
    GetStudentProgressOutputSchema,
    buildStudentProgressData({
      student: MOCK_STUDENT,
      subjectMatch: matchStudentSubject(MOCK_SUBJECTS),
      enrolledSubjects: MOCK_SUBJECTS,
      progressRecords: [],
    })
  );

  // Case A: 2 upcoming ATKT exams -> clarificationRequired: true
  const twoAtktExams: Exam[] = [
    {
      examId: "ex-1",
      studentId: "test-student",
      subjectId: "os",
      subjectName: "Operating Systems",
      examName: "OS ATKT Paper",
      examType: "ATKT",
      examDate: new Date("2026-12-20T09:00:00.000Z"),
      status: "UPCOMING",
      createdAt: now,
      updatedAt: now,
    },
    {
      examId: "ex-2",
      studentId: "test-student",
      subjectId: "dbms",
      subjectName: "Database Management Systems",
      examName: "DBMS ATKT Paper",
      examType: "ATKT",
      examDate: new Date("2026-12-22T09:00:00.000Z"),
      status: "UPCOMING",
      createdAt: now,
      updatedAt: now,
    },
  ];
  const uziMultiple = await handleUziSpecialist({
    studentId: "test-student",
    question: "Which ATKT exam rules apply?",
    reason: "ATKT query",
    deps: {
      getStudentProgress: async () => progressAll,
      getStudyPlan: async () =>
        toolSuccess(
          GetStudyPlanOutputSchema,
          buildStudyPlanData({
            studentId: "test-student",
            range: "week",
            referenceDate: now,
            tasks: [],
            exams: twoAtktExams,
          })
        ),
    },
  });
  assert.equal(uziMultiple.clarificationRequired, true);
  assert.ok(
    uziMultiple.verifiedFacts.some((f) => f.includes("Multiple upcoming ATKT exams exist"))
  );

  // Case B: 0 upcoming exams, 1 COMPLETED historical exam
  const completedExam: Exam[] = [
    {
      examId: "ex-past",
      studentId: "test-student",
      subjectId: "os",
      subjectName: "Operating Systems",
      examName: "OS May Sem Exam",
      examType: "REGULAR",
      examDate: new Date("2026-05-15T09:00:00.000Z"),
      status: "COMPLETED",
      createdAt: now,
      updatedAt: now,
    },
  ];
  const planWithPast = buildStudyPlanData({
    studentId: "test-student",
    range: "week",
    referenceDate: now,
    tasks: [],
    exams: completedExam,
  });
  assert.equal(planWithPast.upcomingExams.length, 0);
  assert.equal(planWithPast.examSummary?.pastOrCompletedCount, 1);

  const uziPast = await handleUziSpecialist({
    studentId: "test-student",
    question: "Do I have any exams?",
    reason: "Exam history check",
    deps: {
      getStudentProgress: async () => progressAll,
      getStudyPlan: async () => toolSuccess(GetStudyPlanOutputSchema, planWithPast),
    },
  });
  assert.ok(
    uziPast.verifiedFacts.some((f) =>
      f.includes("1 past or completed exam record(s) exist in history")
    )
  );
});

// ---------------------------------------------------------------------------
// HR-07: Metadata-Only Specialist Handoff vs Content & Kabir PYQ Rule
// ---------------------------------------------------------------------------

test("HR-07: Kabir, Pluto, Lilic explicitly mark metadata-only artifact handoffs and prompts enforce PYQ/content rules", async () => {
  const progressAll = toolSuccess(
    GetStudentProgressOutputSchema,
    buildStudentProgressData({
      student: MOCK_STUDENT,
      subjectMatch: matchStudentSubject(MOCK_SUBJECTS, "os"),
      enrolledSubjects: MOCK_SUBJECTS,
      progressRecords: [],
    })
  );

  const kabirArtifacts = toolSuccess(GetAgentArtifactsOutputSchema, {
    studentId: "test-student",
    subjectFilter: {
      requested: "os",
      matchedSubjectId: "os",
      matchedSubjectName: "Operating Systems",
    },
    totalCount: 1,
    countsByAgent: { PLUTO: 0, KABIR: 1, LILIC: 0 },
    artifacts: [
      {
        artifactId: "art-kabir-os-m3",
        studentId: "test-student",
        subjectId: "os",
        subjectName: "Operating Systems",
        agentType: "KABIR",
        artifactType: "QBANK",
        title: "Deadlocks High-Yield QBank",
        description: "Banker's Algorithm numericals.",
        module: "Module 3: Deadlocks",
        tags: ["deadlocks"],
        content: "Hidden stored body not checked unless get_agent_artifacts called directly.",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ],
  });

  const plutoArtifacts = toolSuccess(GetAgentArtifactsOutputSchema, {
    studentId: "test-student",
    subjectFilter: {
      requested: "os",
      matchedSubjectId: "os",
      matchedSubjectName: "Operating Systems",
    },
    totalCount: 1,
    countsByAgent: { PLUTO: 1, KABIR: 0, LILIC: 0 },
    artifacts: [
      {
        artifactId: "art-pluto-os",
        studentId: "test-student",
        subjectId: "os",
        subjectName: "Operating Systems",
        agentType: "PLUTO",
        artifactType: "NOTES",
        title: "Deadlock Quick Summary",
        description: "Saved summary notes.",
        module: "Module 3: Deadlocks",
        tags: ["deadlocks"],
        content: "Stored note body",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ],
  });

  const kabir = await handleKabirSpecialist({
    studentId: "test-student",
    subject: "os",
    question: "Give me PYQs and Deadlocks QBank questions",
    reason: "Practice",
    deps: {
      getStudentProgress: async () => progressAll,
      getAgentArtifacts: async () => kabirArtifacts,
    },
  });

  const pluto = await handlePlutoSpecialist({
    studentId: "test-student",
    subject: "os",
    question: "Show my saved notes",
    reason: "Notes",
    deps: {
      getStudentProgress: async () => progressAll,
      getAgentArtifacts: async () => plutoArtifacts,
    },
  });

  const lilic = await handleLilicSpecialist({
    studentId: "test-student",
    subject: "os",
    question: "Explain thrashing",
    reason: "Doubt",
    deps: {
      getStudentProgress: async () => progressAll,
      getAgentArtifacts: async () => kabirArtifacts,
      getWeakTopics: async () =>
        toolSuccess(GetWeakTopicsOutputSchema, {
          studentId: "test-student",
          subjectFilter: {
            requested: "os",
            matchedSubjectId: "os",
            matchedSubjectName: "Operating Systems",
          },
          rankingMethodology: "test",
          weakTopics: [],
          unattemptedTopics: [],
        }),
    },
  });

  assert.equal(kabir.artifactContentIncluded, false);
  assert.equal(pluto.artifactContentIncluded, false);
  assert.equal(lilic.artifactContentIncluded, false);

  assert.ok(kabir.verifiedFacts.some((f) => f.includes("METADATA ONLY")));
  assert.ok(kabir.verifiedFacts.some((f) => f.includes("untracked")));
  assert.ok(pluto.verifiedFacts.some((f) => f.includes("METADATA ONLY")));
  assert.ok(pluto.verifiedFacts.some((f) => f.includes("untracked")));
  assert.ok(lilic.verifiedFacts.some((f) => f.includes("METADATA ONLY")));
  assert.ok(
    kabir.limitations.some((l) => l.includes("official university PYQs"))
  );

  const systemPrompt = buildBhaiSystemPrompt(MOCK_STUDENT);
  assert.match(systemPrompt, /artifactContentIncluded: false/);
  assert.match(systemPrompt, /NEVER label newly generated practice questions as official university PYQs/);
});
