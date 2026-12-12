"use client";

interface StarterSubjectOption {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  examType: string;
}

interface StarterPromptsProps {
  studentName: string;
  subjects: StarterSubjectOption[];
  selectedSubjectId: string;
  onSelectSubject: (subjectId: string) => void;
  onSelectPrompt: (promptText: string) => void;
  compact?: boolean;
}

export function buildSixStarterPrompts(subjectName: string): Array<{
  id: string;
  category: string;
  text: string;
}> {
  return [
    {
      id: "plan-3days",
      category: "3-Day Plan",
      text: `Plan my next 3 days for ${subjectName}.`,
    },
    {
      id: "what-study",
      category: "Study Focus",
      text: `What should I study for ${subjectName}?`,
    },
    {
      id: "how-much",
      category: "Time & Scope",
      text: `How much should I study for ${subjectName}?`,
    },
    {
      id: "clear-atkt",
      category: "ATKT & Rules (Uzi)",
      text: `How can I clear my ATKT in ${subjectName}?`,
    },
    {
      id: "weak-fix",
      category: "Weak Modules",
      text: "Where am I weak right now and what should I fix first?",
    },
    {
      id: "existing-packs",
      category: "Notes & Kabir Packs",
      text: `What notes or Kabir packs have I already made for ${subjectName}?`,
    },
  ];
}

export function StarterPrompts({
  studentName,
  subjects,
  selectedSubjectId,
  onSelectSubject,
  onSelectPrompt,
  compact = false,
}: StarterPromptsProps) {
  const activeSubject =
    subjects.find((item) => item.subjectId === selectedSubjectId) ?? subjects[0];
  const subjectName = activeSubject?.subjectName ?? "your enrolled subject";
  const prompts = buildSixStarterPrompts(subjectName);

  return (
    <section aria-label="Starter study prompts" className="w-full">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-600">
          Quick prompts for <span className="font-semibold text-slate-900">{studentName}</span>
          {subjects.length > 0 && (
            <span className="text-slate-500"> · Focus subject:</span>
          )}
        </p>
        {subjects.length > 0 && (
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Select subject for starter prompts"
          >
            {subjects.map((subject) => {
              const selected = subject.subjectId === activeSubject?.subjectId;
              return (
                <button
                  key={subject.subjectId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectSubject(subject.subjectId)}
                  className={[
                    "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600",
                    selected
                      ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                  ].join(" ")}
                >
                  {subject.subjectName}
                  {subject.examType === "ATKT" ? " (ATKT)" : ""}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div
        className={
          compact
            ? "grid grid-cols-1 gap-1.5 sm:grid-cols-2"
            : "grid grid-cols-1 gap-2 sm:grid-cols-2"
        }
      >
        {prompts.map((prompt) => (
          <button
            key={prompt.id}
            type="button"
            onClick={() => onSelectPrompt(prompt.text)}
            className="group flex flex-col items-start rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
              {prompt.category}
            </span>
            <span className="mt-0.5 text-xs font-medium text-slate-800 group-hover:text-slate-950">
              {prompt.text}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
