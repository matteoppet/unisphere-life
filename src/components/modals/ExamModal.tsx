import React, { useEffect, useMemo, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { FormCheckbox } from "@/components/ui/WorkspaceControls";
import type {
  Course,
  Exam,
  ExamPart,
  ExamPrepStatus,
  ResolvedGradingSystem,
} from "@/types/academic";
import { toISODate } from "@/lib/dateUtils";
import {
  formatGradeValue,
  getGradeValidationError,
  parseGradeInput,
} from "../../utils/gradingSystems.js";
import {
  computeEsoneroMedia,
  computeItalianExamCfuImpact,
  isSplitEsoneroExam,
  resolveNextExamSchedule,
} from "../../utils/examEsoneri.js";

interface ExamModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  existingExams: Exam[];
  totalTargetCFU: number;
  initialExam?: Exam | null;
  isItalianSystem: boolean;
  gradingSystem: ResolvedGradingSystem;
  defaultSyncToCalendar?: boolean;
  onSave: (exam: Omit<Exam, "id">, existingId?: string) => void;
}

function isIncompleteDecimalInput(raw: string): boolean {
  return /^\d+[.,]$/.test(raw.trim());
}

export function ExamModal({
  isOpen,
  onOpenChange,
  courses,
  existingExams,
  totalTargetCFU,
  initialExam,
  isItalianSystem,
  gradingSystem,
  defaultSyncToCalendar = true,
  onSave,
}: ExamModalProps) {
  const defaultCourse = courses[0]?.id ?? "general";
  const [courseId, setCourseId] = useState(defaultCourse);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(toISODate(new Date()));
  const [time, setTime] = useState("09:00");
  const [room, setRoom] = useState("");
  const [gradeInput, setGradeInput] = useState("");
  const [weightPercent, setWeightPercent] = useState("25");
  const [prepStatus, setPrepStatus] = useState<ExamPrepStatus>("not_started");

  const [isSplitEsoneri, setIsSplitEsoneri] = useState(false);

  const [part1Date, setPart1Date] = useState(toISODate(new Date()));
  const [part1Time, setPart1Time] = useState("09:00");
  const [part1Room, setPart1Room] = useState("");
  const [part1Grade, setPart1Grade] = useState("");
  const [part1Completed, setPart1Completed] = useState(false);

  const [part2Date, setPart2Date] = useState("");
  const [part2Time, setPart2Time] = useState("09:00");
  const [part2Room, setPart2Room] = useState("");
  const [part2Grade, setPart2Grade] = useState("");
  const [part2Completed, setPart2Completed] = useState(false);
  const [syncToCalendar, setSyncToCalendar] = useState(defaultSyncToCalendar);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const todayIso = toISODate(new Date());

    if (initialExam) {
      setCourseId(initialExam.courseId || defaultCourse);
      setTitle(initialExam.title);
      setDate(initialExam.date || todayIso);
      setTime(initialExam.time || "09:00");
      setRoom(initialExam.room);
      setWeightPercent(String(initialExam.weightPercent));
      setPrepStatus(initialExam.prepStatus);
      setGradeInput(
        initialExam.grade !== undefined && initialExam.grade !== null
          ? formatGradeValue(initialExam.grade, gradingSystem, { forInput: true })
          : ""
      );

      if (isItalianSystem && isSplitEsoneroExam(initialExam) && initialExam.examParts) {
        const [p1, p2] = initialExam.examParts;
        setIsSplitEsoneri(true);
        setPart1Date(p1.date || initialExam.date || todayIso);
        setPart1Time(p1.time || initialExam.time || "09:00");
        setPart1Room(p1.room || initialExam.room || "");
        setPart1Grade(
          p1.grade !== null && p1.grade !== undefined
            ? formatGradeValue(p1.grade, gradingSystem, { forInput: true })
            : ""
        );
        setPart1Completed(Boolean(p1.completed));

        setPart2Date(p2.date || "");
        setPart2Time(p2.time || initialExam.time || "09:00");
        setPart2Room(p2.room || initialExam.room || "");
        setPart2Grade(
          p2.grade !== null && p2.grade !== undefined
            ? formatGradeValue(p2.grade, gradingSystem, { forInput: true })
            : ""
        );
        setPart2Completed(Boolean(p2.completed));
      } else {
        setIsSplitEsoneri(false);
        setPart1Date(initialExam.date || todayIso);
        setPart1Time(initialExam.time || "09:00");
        setPart1Room(initialExam.room || "");
        setPart1Grade("");
        setPart1Completed(false);
        setPart2Date("");
        setPart2Time("09:00");
        setPart2Room("");
        setPart2Grade("");
        setPart2Completed(false);
      }
      setSyncToCalendar(initialExam.syncToCalendar !== false);
    } else {
      setCourseId(defaultCourse);
      setTitle("");
      setDate(todayIso);
      setTime("09:00");
      setRoom("Hall 101");
      setGradeInput("");
      setWeightPercent("25");
      setPrepStatus("not_started");
      setIsSplitEsoneri(false);

      setPart1Date(todayIso);
      setPart1Time("09:00");
      setPart1Room("Hall 101");
      setPart1Grade("");
      setPart1Completed(false);

      setPart2Date("");
      setPart2Time("09:00");
      setPart2Room("");
      setPart2Grade("");
      setPart2Completed(false);
      setSyncToCalendar(defaultSyncToCalendar);
    }
  }, [isOpen, initialExam, defaultCourse, isItalianSystem, gradingSystem, defaultSyncToCalendar]);

  const handleToggleSplitMode = (split: boolean) => {
    if (!isItalianSystem) return;
    if (split && !isSplitEsoneri) {
      const todayIso = toISODate(new Date());
      if (!part1Date || part1Date === todayIso) {
        setPart1Date(date || todayIso);
      }
      if (!part1Time || part1Time === "09:00") {
        setPart1Time(time || "09:00");
      }
      if (!part1Room.trim() || part1Room === "Hall 101") {
        setPart1Room(room);
      }
    }
    setError(null);
    setIsSplitEsoneri(split);
  };

  const livePreview = useMemo(() => {
    if (!isSplitEsoneri) return null;
    const p1Parsed = parseGradeInput(part1Grade, gradingSystem);
    const p2Parsed = parseGradeInput(part2Grade, gradingSystem);
    const hasInvalid =
      (!p1Parsed.valid && !isIncompleteDecimalInput(part1Grade)) ||
      (!p2Parsed.valid && !isIncompleteDecimalInput(part2Grade));
    const media = computeEsoneroMedia(
      [
        { label: "Esonero 1", grade: p1Parsed.valid ? p1Parsed.value : null },
        { label: "Esonero 2", grade: p2Parsed.valid ? p2Parsed.value : null },
      ],
      gradingSystem
    );
    return { p1Parsed, p2Parsed, hasInvalid, media };
  }, [isSplitEsoneri, part1Grade, part2Grade, gradingSystem]);

  const selectedCourseCfu = useMemo(() => {
    const course = courses.find((c) => c.id === courseId);
    return course && course.credits > 0
      ? course.credits
      : gradingSystem.defaultCourseCredits;
  }, [courses, courseId, gradingSystem.defaultCourseCredits]);

  const cfuImpact = useMemo(() => {
    if (!isItalianSystem) return null;
    let effectiveGrade: number | null = null;
    if (isSplitEsoneri) {
      effectiveGrade = livePreview?.media.finalGrade ?? null;
    } else {
      const parsedSingle = parseGradeInput(gradeInput, gradingSystem);
      effectiveGrade =
        parsedSingle.valid && !parsedSingle.isEmpty ? parsedSingle.value : null;
    }
    return computeItalianExamCfuImpact({
      cfu: selectedCourseCfu,
      grade: effectiveGrade,
      examId: initialExam?.id ?? null,
      otherExams: existingExams,
      courses,
      totalTargetCFU,
    });
  }, [
    isItalianSystem,
    isSplitEsoneri,
    livePreview,
    gradeInput,
    gradingSystem,
    selectedCourseCfu,
    initialExam?.id,
    existingExams,
    courses,
    totalTargetCFU,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    if (!title.trim()) {
      setError("Enter an exam title.");
      return;
    }

    const parsedWeight = Number(weightPercent);
    const cleanWeight = isItalianSystem
      ? Math.min(100, Math.max(0, Math.round(cfuImpact?.degreeWeightPercent ?? 0)))
      : Number.isFinite(parsedWeight)
        ? Math.min(100, Math.max(0, Math.round(parsedWeight)))
        : 25;

    if (isItalianSystem && isSplitEsoneri) {
      if (!part1Date) {
        setError("Select a date for Esonero 1.");
        return;
      }

      const p1Parsed = parseGradeInput(part1Grade, gradingSystem);
      if (!p1Parsed.valid) {
        setError(`Esonero 1: ${getGradeValidationError(gradingSystem)}`);
        return;
      }

      const p2Parsed = parseGradeInput(part2Grade, gradingSystem);
      if (!p2Parsed.valid) {
        setError(`Esonero 2: ${getGradeValidationError(gradingSystem)}`);
        return;
      }

      const parts: [ExamPart, ExamPart] = [
        {
          label: "Esonero 1",
          date: part1Date,
          time: part1Time || "09:00",
          room: part1Room.trim() || "TBA",
          grade: p1Parsed.value,
          completed: part1Completed,
        },
        {
          label: "Esonero 2",
          date: part2Date.trim(),
          time: part2Time || "09:00",
          room: part2Room.trim() || "TBA",
          grade: p2Parsed.value,
          completed: part2Completed,
        },
      ];

      const completed = parts[0].completed && parts[1].completed;
      const nextSchedule = resolveNextExamSchedule({
        date: part1Date,
        time: part1Time || "09:00",
        room: part1Room.trim() || "TBA",
        completed,
        examParts: parts,
      });

      onSave(
        {
          courseId: courseId || "general",
          title: title.trim(),
          date: nextSchedule.date || part1Date,
          time: nextSchedule.time || "09:00",
          room: nextSchedule.room || "TBA",
          weightPercent: cleanWeight,
          prepStatus,
          completed,
          grade: null,
          examParts: parts,
          syncToCalendar,
        },
        initialExam?.id
      );
      onOpenChange(false);
      return;
    }

    if (!date) {
      setError("Select an exam date.");
      return;
    }

    const parsedGrade = parseGradeInput(gradeInput, gradingSystem);
    if (!parsedGrade.valid) {
      setError(getGradeValidationError(gradingSystem));
      return;
    }

    onSave(
      {
        courseId: courseId || "general",
        title: title.trim(),
        date,
        time: time || "09:00",
        room: room.trim() || "TBA",
        weightPercent: cleanWeight,
        prepStatus,
        completed: initialExam?.completed ?? false,
        grade: parsedGrade.value,
        examParts: undefined,
        syncToCalendar,
      },
      initialExam?.id
    );
    onOpenChange(false);
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size={isSplitEsoneri ? "lg" : "md"}>
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <form onSubmit={handleSubmit} noValidate>
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                {initialExam ? "Edit exam" : "Add exam"}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto px-5 py-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="exam-course"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Course
                </label>
                <select
                  id="exam-course"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="gh-select"
                >
                  {courses.length === 0 ? (
                    <option value="general">General (no courses yet)</option>
                  ) : (
                    <>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} {c.name}
                        </option>
                      ))}
                      <option value="general">General</option>
                    </>
                  )}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="exam-title"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Exam title
                </label>
                <input
                  id="exam-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isItalianSystem
                      ? "e.g. Analisi Matematica 1"
                      : "Midterm I: Concurrency and Threads"
                  }
                  className="gh-input"
                  required
                />
              </div>

              {isItalianSystem && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--color-ink-2)]">
                    Exam structure
                  </span>
                  <div
                    role="group"
                    aria-label="Exam structure"
                    className="grid grid-cols-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSplitMode(false)}
                      className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium ${
                        !isSplitEsoneri
                          ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                          : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                      }`}
                    >
                      Single exam
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSplitMode(true)}
                      className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium ${
                        isSplitEsoneri
                          ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                          : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                      }`}
                    >
                      Esonero 1 &amp; Esonero 2
                    </button>
                  </div>
                </div>
              )}

              {isItalianSystem && isSplitEsoneri ? (
                <>
                  {/* Esonero 1 panel */}
                  <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-[var(--color-ink)]">
                          Esonero 1
                        </span>
                        <span className="ml-2 text-[11px] text-[var(--color-muted)]">
                          First half of topics
                        </span>
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-ink-2)]">
                        <input
                          type="checkbox"
                          checked={part1Completed}
                          onChange={(e) => setPart1Completed(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                        />
                        <span>Completed</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero1-date"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Date
                        </label>
                        <input
                          id="esonero1-date"
                          type="date"
                          value={part1Date}
                          onChange={(e) => setPart1Date(e.target.value)}
                          className="gh-input font-mono-tabular"
                          required
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero1-time"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Start time
                        </label>
                        <input
                          id="esonero1-time"
                          type="time"
                          value={part1Time}
                          onChange={(e) => setPart1Time(e.target.value)}
                          className="gh-input font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero1-room"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Room
                        </label>
                        <input
                          id="esonero1-room"
                          type="text"
                          value={part1Room}
                          onChange={(e) => setPart1Room(e.target.value)}
                          placeholder="Aula A"
                          className="gh-input"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero1-grade"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Grade (/30)
                        </label>
                        <input
                          id="esonero1-grade"
                          type="text"
                          inputMode="decimal"
                          value={part1Grade}
                          onChange={(e) => setPart1Grade(e.target.value)}
                          placeholder="e.g. 27.5 or 27,5"
                          className="gh-input font-mono-tabular"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Esonero 2 panel */}
                  <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-[var(--color-ink)]">
                          Esonero 2
                        </span>
                        <span className="ml-2 text-[11px] text-[var(--color-muted)]">
                          Second half of topics
                        </span>
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-ink-2)]">
                        <input
                          type="checkbox"
                          checked={part2Completed}
                          onChange={(e) => setPart2Completed(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                        />
                        <span>Completed</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero2-date"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Date{" "}
                          <span className="font-normal text-[var(--color-muted)]">
                            (optional if TBA)
                          </span>
                        </label>
                        <input
                          id="esonero2-date"
                          type="date"
                          value={part2Date}
                          onChange={(e) => setPart2Date(e.target.value)}
                          className="gh-input font-mono-tabular"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero2-time"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Start time
                        </label>
                        <input
                          id="esonero2-time"
                          type="time"
                          value={part2Time}
                          onChange={(e) => setPart2Time(e.target.value)}
                          className="gh-input font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero2-room"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Room
                        </label>
                        <input
                          id="esonero2-room"
                          type="text"
                          value={part2Room}
                          onChange={(e) => setPart2Room(e.target.value)}
                          placeholder="Aula B"
                          className="gh-input"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="esonero2-grade"
                          className="text-xs font-medium text-[var(--color-ink-2)]"
                        >
                          Grade (/30)
                        </label>
                        <input
                          id="esonero2-grade"
                          type="text"
                          inputMode="decimal"
                          value={part2Grade}
                          onChange={(e) => setPart2Grade(e.target.value)}
                          placeholder="e.g. 27.5 or 27,5"
                          className="gh-input font-mono-tabular"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Live automatic Media preview */}
                  {livePreview && (
                    <div
                      className={`rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs ${
                        livePreview.hasInvalid
                          ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                          : livePreview.media.status === "pass"
                            ? "border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)]"
                            : livePreview.media.status === "fail"
                              ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
                      }`}
                    >
                      {livePreview.hasInvalid ? (
                        <span>{getGradeValidationError(gradingSystem)}</span>
                      ) : livePreview.media.status === "pass" ? (
                        <span className="font-medium">
                          Final grade (Media):{" "}
                          <span className="font-mono-tabular font-semibold">
                            {livePreview.media.mediaText}
                          </span>{" "}
                          · Passed
                        </span>
                      ) : livePreview.media.status === "fail" ? (
                        <span className="font-medium">
                          Media:{" "}
                          <span className="font-mono-tabular font-semibold">
                            {livePreview.media.mediaText}
                          </span>{" "}
                          · Not passed
                          {livePreview.media.failReason
                            ? ` (${livePreview.media.failReason})`
                            : ""}
                        </span>
                      ) : livePreview.media.part1Grade !== null ? (
                        <span>
                          Esonero 1:{" "}
                          <span className="font-mono-tabular font-semibold">
                            {formatGradeValue(livePreview.media.part1Grade, gradingSystem)}
                          </span>{" "}
                          · Enter Esonero 2 grade to calculate the final Media automatically
                        </span>
                      ) : livePreview.media.part2Grade !== null ? (
                        <span>
                          Esonero 2:{" "}
                          <span className="font-mono-tabular font-semibold">
                            {formatGradeValue(livePreview.media.part2Grade, gradingSystem)}
                          </span>{" "}
                          · Enter Esonero 1 grade to calculate the final Media automatically
                        </span>
                      ) : (
                        <span>
                          Enter both grades to calculate the final Media automatically
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="exam-date"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Date
                      </label>
                      <input
                        id="exam-date"
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="gh-input font-mono-tabular"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="exam-time"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Start time
                      </label>
                      <input
                        id="exam-time"
                        type="time"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        className="gh-input font-mono-tabular"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="exam-room"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Room
                      </label>
                      <input
                        id="exam-room"
                        type="text"
                        value={room}
                        onChange={(e) => setRoom(e.target.value)}
                        placeholder="Gates 204"
                        className="gh-input"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="exam-grade"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Grade
                      </label>
                      <input
                        id="exam-grade"
                        type="text"
                        inputMode="decimal"
                        value={gradeInput}
                        onChange={(e) => setGradeInput(e.target.value)}
                        placeholder={gradingSystem.placeholders.gradeSingle}
                        className="gh-input font-mono-tabular"
                      />
                    </div>
                  </div>
                </>
              )}

              {isItalianSystem && cfuImpact ? (
                <>
                  <div className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--color-ink)]">
                        CFU weight &amp; final grade impact
                      </span>
                      <span className="font-mono-tabular text-[var(--color-ink-2)]">
                        {cfuImpact.cfu} CFU · {cfuImpact.degreeWeightPercent}% of{" "}
                        {cfuImpact.targetCfu} CFU
                      </span>
                    </div>
                    {cfuImpact.earnedLaureaPoints !== null && (
                      <div className="mt-0.5 flex flex-col gap-1 border-t border-[var(--color-rule)] pt-1.5">
                        <div className="font-mono-tabular text-[var(--color-ink)]">
                          Degree contribution:{" "}
                          <span className="font-semibold">
                            {cfuImpact.earnedLaureaPoints} /{" "}
                            {cfuImpact.maxLaureaPoints} pts on /110
                          </span>
                          {cfuImpact.lostFrom30On110 !== null &&
                            cfuImpact.lostFrom30On110 > 0 && (
                              <span className="ml-1.5 text-[var(--color-muted)]">
                                (-{cfuImpact.lostFrom30On110} vs 30)
                              </span>
                            )}
                        </div>
                        {cfuImpact.mediaDelta !== null &&
                        cfuImpact.laureaDelta !== null ? (
                          <div
                            className={`font-mono-tabular font-medium ${
                              cfuImpact.mediaDelta >= 0
                                ? "text-[var(--color-success)]"
                                : "text-[var(--color-danger)]"
                            }`}
                          >
                            Media impact:{" "}
                            {cfuImpact.mediaDelta >= 0 ? "+" : ""}
                            {cfuImpact.mediaDelta} / 30 (
                            {cfuImpact.laureaDelta >= 0 ? "+" : ""}
                            {cfuImpact.laureaDelta} pts on /110) →{" "}
                            {cfuImpact.projectedWeightedAverage} / 30 (
                            {cfuImpact.projectedLaureaBase} / 110)
                          </div>
                        ) : (
                          <div className="font-mono-tabular text-[var(--color-ink-2)]">
                            Projected Media: {cfuImpact.projectedWeightedAverage} / 30 (
                            {cfuImpact.projectedLaureaBase} / 110)
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="exam-prep"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Prep status
                    </label>
                    <select
                      id="exam-prep"
                      value={prepStatus}
                      onChange={(e) =>
                        setPrepStatus(e.target.value as ExamPrepStatus)
                      }
                      className="gh-select"
                    >
                      <option value="not_started">Not started</option>
                      <option value="reviewing">Reviewing</option>
                      <option value="ready">Ready</option>
                    </select>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="exam-weight"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Grade weight %
                    </label>
                    <input
                      id="exam-weight"
                      type="number"
                      min={0}
                      max={100}
                      value={weightPercent}
                      onChange={(e) => setWeightPercent(e.target.value)}
                      className="gh-input font-mono-tabular"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="exam-prep"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Prep status
                    </label>
                    <select
                      id="exam-prep"
                      value={prepStatus}
                      onChange={(e) =>
                        setPrepStatus(e.target.value as ExamPrepStatus)
                      }
                      className="gh-select"
                    >
                      <option value="not_started">Not started</option>
                      <option value="reviewing">Reviewing</option>
                      <option value="ready">Ready</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2.5">
                <FormCheckbox
                  checked={syncToCalendar}
                  onChange={setSyncToCalendar}
                  label="Sync to Calendar?"
                  description="Shows this exam on your Dashboard Calendar and connected calendars."
                />
              </div>
            </Modal.Body>
            <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {initialExam ? "Save exam" : "Add exam"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
