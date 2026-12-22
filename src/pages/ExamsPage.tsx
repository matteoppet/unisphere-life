import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@heroui/react";
import { PageHeader } from "@/components/21st/page-header";
import type {
  Course,
  Exam,
  ExamPrepStatus,
  ResolvedGradingSystem,
} from "@/types/academic";
import { formatFullDate, getExamCountdown } from "@/lib/dateUtils";
import {
  formatAveragePrimary,
  formatGradeValue,
  isGradePassing,
} from "../utils/gradingSystems.js";
import {
  computeEsoneroMedia,
  computeItalianExamCfuImpact,
  computeWorkspaceMediaSummary,
  isSplitEsoneroExam,
  resolveNextExamSchedule,
} from "../utils/examEsoneri.js";

interface ExamsPageProps {
  exams: Exam[];
  courses: Course[];
  gradingSystem: ResolvedGradingSystem;
  isItalianSystem: boolean;
  totalTargetCFU: number;
  examUrgentDays?: number;
  examWarnDays?: number;
  onOpenAddExam: () => void;
  onOpenEditExam: (exam: Exam) => void;
  onToggleComplete: (id: string) => void;
  onTogglePartComplete: (id: string, partIndex: 0 | 1) => void;
  onUpdatePrepStatus: (id: string, status: ExamPrepStatus) => void;
  onDeleteExam: (exam: Exam) => void;
}

type ExamBucket = "upcoming" | "completed";

function readInitialExamBucket(): ExamBucket {
  try {
    const raw = new URLSearchParams(window.location.search).get("bucket");
    if (raw === "completed" || raw === "upcoming") return raw;
  } catch {
    // Ignore
  }
  return "upcoming";
}

export function ExamsPage({
  exams,
  courses,
  gradingSystem,
  isItalianSystem,
  totalTargetCFU,
  examUrgentDays = 6,
  examWarnDays = 14,
  onOpenAddExam,
  onOpenEditExam,
  onToggleComplete,
  onTogglePartComplete,
  onUpdatePrepStatus,
  onDeleteExam,
}: ExamsPageProps) {
  const [bucket, setBucket] = useState<ExamBucket>(readInitialExamBucket);
  const [courseFilter, setCourseFilter] = useState("all");
  const [query, setQuery] = useState("");

  const updateBucket = (next: ExamBucket) => {
    setBucket(next);
    try {
      const url = new URL(window.location.href);
      if (next === "upcoming") url.searchParams.delete("bucket");
      else url.searchParams.set("bucket", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch {
      // Ignore
    }
  };

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const mediaSummary = useMemo(
    () => computeWorkspaceMediaSummary(exams, courses, gradingSystem),
    [exams, courses, gradingSystem]
  );

  const upcomingCount = useMemo(
    () => exams.filter((e) => !e.completed).length,
    [exams]
  );
  const completedCount = useMemo(
    () => exams.filter((e) => e.completed).length,
    [exams]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exams
      .filter((e) => (bucket === "upcoming" ? !e.completed : e.completed))
      .filter((e) => courseFilter === "all" || e.courseId === courseFilter)
      .filter((e) => {
        if (!q) return true;
        const c = courseById.get(e.courseId);
        const matchesParts =
          e.examParts?.some(
            (p) =>
              p.room.toLowerCase().includes(q) ||
              p.label.toLowerCase().includes(q)
          ) ?? false;
        return (
          e.title.toLowerCase().includes(q) ||
          e.room.toLowerCase().includes(q) ||
          (c?.code.toLowerCase().includes(q) ?? false) ||
          matchesParts
        );
      })
      .sort((a, b) => {
        const aDate = (isSplitEsoneroExam(a) ? resolveNextExamSchedule(a).date : a.date) || "9999-12-31";
        const bDate = (isSplitEsoneroExam(b) ? resolveNextExamSchedule(b).date : b.date) || "9999-12-31";
        return aDate.localeCompare(bDate);
      });
  }, [exams, bucket, courseFilter, query, courseById]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Exams"
        description="Track upcoming exams, split midterms, prep progress, and final grades."
        actions={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onPress={onOpenAddExam}
            className="gap-1.5 rounded-[var(--radius-md)] text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add exam</span>
          </Button>
        }
      />

      {/* Dusk Ruled Grade Summary Tally */}
      {(isItalianSystem || mediaSummary.gradedExamsCount > 0) && (
        <section
          aria-label="Grade average summary"
          className="dusk-tally grid grid-cols-1 divide-y divide-[var(--color-rule)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          <div className="p-4">
            <div className="text-xs text-[var(--color-muted)]">
              {gradingSystem.primaryAverageLabel}
            </div>
            <div className="font-mono-tabular mt-1 text-xl font-medium text-[var(--color-ink)]">
              {mediaSummary.primaryAverageText}
            </div>
            {mediaSummary.arithmeticAverage !== null &&
              mediaSummary.gradedExamsCount > 1 &&
              mediaSummary.weightedAverage !== null &&
              Math.abs(
                mediaSummary.weightedAverage - mediaSummary.arithmeticAverage
              ) >= 0.005 && (
                <div className="font-mono-tabular mt-0.5 text-xs text-[var(--color-muted)]">
                  Arithmetic:{" "}
                  {formatAveragePrimary(
                    mediaSummary.arithmeticAverage,
                    gradingSystem
                  )}
                </div>
              )}
          </div>

          <div className="p-4">
            <div className="text-xs text-[var(--color-muted)]">
              {gradingSystem.secondarySummaryLabel}
            </div>
            <div className="font-mono-tabular mt-1 text-xl font-medium text-[var(--color-ink)]">
              {mediaSummary.secondarySummaryText}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[var(--color-muted)]">
              Passed exams
            </div>
            <div className="font-mono-tabular mt-1 text-xl font-medium text-[var(--color-success)]">
              {mediaSummary.gradedExamsCount}
            </div>
            <div className="font-mono-tabular mt-0.5 text-xs text-[var(--color-muted)]">
              {mediaSummary.totalGradedCFU} {gradingSystem.creditLabel}
            </div>
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search exams or rooms…"
            aria-label="Search exams"
            className="gh-input pl-8"
          />
        </div>

        <select
          aria-label="Filter exams by course"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="gh-select text-xs"
        >
          <option value="all">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* GitHub Issues-style Exam List */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => updateBucket("upcoming")}
              className={`flex items-center gap-1.5 text-xs font-semibold ${
                bucket === "upcoming"
                  ? "text-[var(--color-ink)]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink-2)]"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upcoming</span>
              <span className="font-mono-tabular rounded-full bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px]">
                {upcomingCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => updateBucket("completed")}
              className={`flex items-center gap-1.5 text-xs font-semibold ${
                bucket === "completed"
                  ? "text-[var(--color-ink)]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink-2)]"
              }`}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Completed</span>
              <span className="font-mono-tabular rounded-full bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px]">
                {completedCount}
              </span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-start gap-3 p-8">
            <p className="text-sm font-medium text-[var(--color-ink)]">
              {bucket === "upcoming"
                ? "No upcoming exams match your filter."
                : "No completed exams recorded yet."}
            </p>
            <Button variant="outline" size="sm" onPress={onOpenAddExam}>
              Schedule an exam
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-rule)]">
            {filtered.map((exam) => {
              const course = courseById.get(exam.courseId);
              const isSplit = isSplitEsoneroExam(exam) && exam.examParts;
              const nextSchedule = resolveNextExamSchedule(exam);
              const activeDate = isSplit ? nextSchedule.date : exam.date;
              const countdown =
                exam.completed || activeDate
                  ? getExamCountdown(activeDate || exam.date, exam.completed, undefined, {
                      urgentDays: examUrgentDays,
                      warnDays: examWarnDays,
                    })
                  : null;
              const isHighlighted =
                !exam.completed &&
                countdown !== null &&
                (countdown.tone === "urgent" || countdown.tone === "soon");
              const rowBgClass =
                !exam.completed && countdown?.tone === "urgent"
                  ? "bg-[var(--color-danger-soft)]"
                  : !exam.completed && countdown?.tone === "soon"
                    ? "bg-[var(--color-warning-soft)]"
                    : "bg-[var(--color-surface)]";
              const badgeTone = !countdown
                ? "text-[var(--color-muted)]"
                : countdown.tone === "done"
                  ? "text-[var(--color-success)]"
                  : countdown.tone === "urgent"
                    ? "text-[var(--color-danger)]"
                    : countdown.tone === "soon"
                      ? "text-[var(--color-warning)]"
                      : "text-[var(--color-ink-2)]";
              const shortPartLabel = nextSchedule.activePartLabel
                ? nextSchedule.activePartLabel.split(/[—–-]/)[0].trim()
                : "";
              const countdownLabel = !countdown
                ? shortPartLabel
                  ? `${shortPartLabel}: Date TBA`
                  : "Date TBA"
                : isSplit && !exam.completed && shortPartLabel
                  ? `${shortPartLabel}: ${countdown.label}`
                  : countdown.label;
              const fullCountdownTitle = !countdown
                ? nextSchedule.activePartLabel
                  ? `${nextSchedule.activePartLabel}: Date TBA`
                  : "Date TBA"
                : isSplit && !exam.completed && nextSchedule.activePartLabel
                  ? `${nextSchedule.activePartLabel}: ${countdown.label}`
                  : countdown.label;

              const splitMedia = isSplit
                ? computeEsoneroMedia(exam.examParts, gradingSystem)
                : null;
              const hasSingleGrade =
                !isSplit &&
                typeof exam.grade === "number" &&
                Number.isFinite(exam.grade);
              const singleGradePassing = hasSingleGrade
                ? isGradePassing(exam.grade as number, gradingSystem)
                : false;

              const cfuImpact = isItalianSystem
                ? computeItalianExamCfuImpact({
                    cfu:
                      course && course.credits > 0
                        ? course.credits
                        : gradingSystem.defaultCourseCredits,
                    grade: isSplit
                      ? (splitMedia?.finalGrade ?? null)
                      : hasSingleGrade && singleGradePassing
                        ? (exam.grade as number)
                        : null,
                    examId: exam.id,
                    otherExams: exams,
                    courses,
                    totalTargetCFU,
                  })
                : null;

              const cfuImpactMeta = cfuImpact ? (
                <>
                  <span className="font-mono-tabular">
                    {cfuImpact.cfu} CFU ({cfuImpact.degreeWeightPercent}% of degree)
                  </span>
                  {cfuImpact.earnedLaureaPoints !== null && (
                    <span className="font-mono-tabular">
                      {cfuImpact.earnedLaureaPoints}/{cfuImpact.maxLaureaPoints} pts on /110
                    </span>
                  )}
                  {cfuImpact.mediaDelta !== null &&
                    cfuImpact.laureaDelta !== null && (
                      <span
                        className={`font-mono-tabular font-medium ${
                          cfuImpact.mediaDelta >= 0
                            ? "text-[var(--color-success)]"
                            : "text-[var(--color-danger)]"
                        }`}
                      >
                        {cfuImpact.mediaDelta >= 0 ? "+" : ""}
                        {cfuImpact.mediaDelta} Media (
                        {cfuImpact.laureaDelta >= 0 ? "+" : ""}
                        {cfuImpact.laureaDelta}/110)
                      </span>
                    )}
                </>
              ) : (
                <span className="font-mono-tabular">
                  Weight {exam.weightPercent}%
                </span>
              );

              return (
                <div
                  key={exam.id}
                  className={`flex flex-col justify-between gap-3 px-4 py-3 md:flex-row md:items-start ${rowBgClass}`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleComplete(exam.id)}
                      aria-label={
                        exam.completed
                          ? `Mark ${exam.title} as upcoming`
                          : `Mark ${exam.title} as completed`
                      }
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border ${
                        exam.completed
                          ? "border-[var(--color-success)] bg-[var(--color-success)] text-[var(--color-accent-ink)]"
                          : "border-[var(--color-rule-strong)] bg-[var(--color-surface)] hover:border-[var(--color-accent)]"
                      }`}
                    >
                      {exam.completed && (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-mono-tabular rounded-[var(--radius-sm)] border border-[var(--color-rule)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)] ${
                            isHighlighted
                              ? "bg-[var(--color-surface)]"
                              : "bg-[var(--color-paper-2)]"
                          }`}
                        >
                          {course?.code ?? "Course"}
                        </span>
                        <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                          {exam.title}
                        </h2>
                        {isSplit && (
                          <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                            Esoneri 1 + 2
                          </span>
                        )}
                        <span
                          title={fullCountdownTitle}
                          className={`font-mono-tabular max-w-full truncate rounded-full border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium ${badgeTone}`}
                        >
                          {countdownLabel}
                        </span>

                        {hasSingleGrade && (
                          <span
                            className={`font-mono-tabular rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              singleGradePassing
                                ? "border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)]"
                                : "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                            }`}
                          >
                            {formatGradeValue(exam.grade, gradingSystem)}
                          </span>
                        )}

                        {splitMedia && (
                          <span
                            title={splitMedia.failReason || undefined}
                            className={`font-mono-tabular rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              splitMedia.status === "pass"
                                ? "border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)]"
                                : splitMedia.status === "fail"
                                  ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                                  : "border-[var(--color-rule)] bg-[var(--color-surface)] font-medium text-[var(--color-muted)]"
                            }`}
                          >
                            {splitMedia.status === "pending"
                              ? "Media pending"
                              : `Media ${splitMedia.mediaText}`}
                          </span>
                        )}
                      </div>

                      {!isSplit ? (
                        <div
                          className={`mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${
                            isHighlighted
                              ? "text-[var(--color-ink-2)]"
                              : "text-[var(--color-muted)]"
                          }`}
                        >
                          <span className="font-mono-tabular">
                            {formatFullDate(exam.date)} at {exam.time}
                          </span>
                          <span>{exam.room}</span>
                          {cfuImpactMeta}
                        </div>
                      ) : (
                        <>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                            {cfuImpactMeta}
                            {splitMedia?.failReason && (
                              <span className="text-[var(--color-danger)]">
                                {splitMedia.failReason}
                              </span>
                            )}
                          </div>

                          <div className="mt-2.5 divide-y divide-[var(--color-rule)] rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                            {exam.examParts!.map((part, idx) => {
                              const partIdx = (idx === 0 ? 0 : 1) as 0 | 1;
                              const partCountdown = part.date
                                ? getExamCountdown(part.date, part.completed, undefined, {
                                    urgentDays: examUrgentDays,
                                    warnDays: examWarnDays,
                                  })
                                : null;
                              const hasPartGrade =
                                typeof part.grade === "number" &&
                                Number.isFinite(part.grade);
                              const partPassing = hasPartGrade
                                ? isGradePassing(part.grade as number, gradingSystem)
                                : false;
                              const partBadgeTone = partCountdown
                                ? partCountdown.tone === "done"
                                  ? "text-[var(--color-success)]"
                                  : partCountdown.tone === "urgent"
                                    ? "text-[var(--color-danger)]"
                                    : partCountdown.tone === "soon"
                                      ? "text-[var(--color-warning)]"
                                      : "text-[var(--color-muted)]"
                                : "text-[var(--color-muted)]";

                              return (
                                <div
                                  key={`${exam.id}-part-${partIdx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                                >
                                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onTogglePartComplete(exam.id, partIdx)
                                      }
                                      aria-label={
                                        part.completed
                                          ? `Mark ${exam.title} ${part.label} as upcoming`
                                          : `Mark ${exam.title} ${part.label} as completed`
                                      }
                                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border ${
                                        part.completed
                                          ? "border-[var(--color-success)] bg-[var(--color-success)] text-[var(--color-accent-ink)]"
                                          : "border-[var(--color-rule-strong)] bg-[var(--color-surface)] hover:border-[var(--color-accent)]"
                                      }`}
                                    >
                                      {part.completed && (
                                        <Check
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </button>
                                    <span className="font-medium text-[var(--color-ink)]">
                                      {part.label}
                                    </span>
                                    <span className="font-mono-tabular text-[var(--color-ink-2)]">
                                      {part.date
                                        ? `${formatFullDate(part.date)} at ${part.time}`
                                        : "Date TBA"}
                                    </span>
                                    <span className="text-[var(--color-muted)]">
                                      {part.room || "TBA"}
                                    </span>
                                    {!part.completed && partCountdown && (
                                      <span
                                        className={`font-mono-tabular text-[11px] font-medium ${partBadgeTone}`}
                                      >
                                        {partCountdown.label}
                                      </span>
                                    )}
                                  </div>

                                  <span
                                    className={`font-mono-tabular rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                      hasPartGrade
                                        ? partPassing
                                          ? "border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)]"
                                          : "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                                        : "border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-muted)]"
                                    }`}
                                  >
                                    {hasPartGrade
                                      ? formatGradeValue(part.grade, gradingSystem)
                                      : "No grade"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-8 md:pl-0">
                    <select
                      aria-label={`Preparation status for ${exam.title}`}
                      value={exam.prepStatus}
                      onChange={(e) =>
                        onUpdatePrepStatus(
                          exam.id,
                          e.target.value as ExamPrepStatus
                        )
                      }
                      className="gh-select h-[30px] px-2.5 text-xs"
                    >
                      <option value="not_started">Not started</option>
                      <option value="reviewing">Reviewing</option>
                      <option value="ready">Ready</option>
                    </select>

                    <Button
                      variant="ghost"
                      size="sm"
                      isIconOnly
                      onPress={() => onOpenEditExam(exam)}
                      aria-label={`Edit ${exam.title}`}
                      className="h-[30px] w-[30px]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      isIconOnly
                      onPress={() => onDeleteExam(exam)}
                      aria-label={`Delete ${exam.title}`}
                      className="h-[30px] w-[30px] text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
