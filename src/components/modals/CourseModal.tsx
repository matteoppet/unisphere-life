import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, Modal } from "@heroui/react";
import { FormCheckbox } from "@/components/ui/WorkspaceControls";
import { isValidISODateString } from "@/lib/dateUtils";
import { sanitizeResourceUrl } from "../../utils/sanitize.js";
import {
  DEFAULT_SLOT_END,
  DEFAULT_SLOT_START,
  WEEKDAYS,
  formatScheduleSlots,
  parseScheduleStringToSlots,
  resolveAvailableCourseYears,
  sanitizeScheduleSlots,
  validateScheduleSlots,
} from "../../utils/courseMetadata.js";
import type {
  Course,
  CourseScheduleSlot,
  CourseStatus,
  WeekdayKey,
} from "@/types/academic";

interface CourseModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  initialCourse?: Course | null;
  programLengthYears?: number | null;
  onSave: (course: Omit<Course, "id">, existingId?: string) => void;
}

const DAY_OPTIONS = WEEKDAYS as readonly {
  key: WeekdayKey;
  short: string;
  label: string;
}[];
const WEEKDAY_BY_KEY = new Map(DAY_OPTIONS.map((d) => [d.key, d]));

export function CourseModal({
  isOpen,
  onOpenChange,
  initialCourse,
  programLengthYears = null,
  onSave,
}: CourseModalProps) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [instructor, setInstructor] = useState("");
  const [year, setYear] = useState<number>(1);
  const [semester, setSemester] = useState<1 | 2>(1);
  const [credits, setCredits] = useState("6");
  const [weeklyTargetHours, setWeeklyTargetHours] = useState("6");
  const [scheduleSlots, setScheduleSlots] = useState<CourseScheduleSlot[]>([]);
  const [legacySchedule, setLegacySchedule] = useState("");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<CourseStatus>("active");
  const [termEndDate, setTermEndDate] = useState("");
  const [syncToCalendar, setSyncToCalendar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableYears = resolveAvailableCourseYears(
    programLengthYears,
    initialCourse?.year
  );

  useEffect(() => {
    if (isOpen) {
      setError(null);
      if (initialCourse) {
        setCode(initialCourse.code);
        setName(initialCourse.name);
        setInstructor(initialCourse.instructor);
        setYear(initialCourse.year || 1);
        setSemester(initialCourse.semester === 2 ? 2 : 1);
        setCredits(String(initialCourse.credits));
        setWeeklyTargetHours(String(initialCourse.weeklyTargetHours));

        const initialSlots = initialCourse.scheduleSlots?.length
          ? sanitizeScheduleSlots(initialCourse.scheduleSlots)
          : parseScheduleStringToSlots(initialCourse.schedule);
        setScheduleSlots(initialSlots);
        setLegacySchedule(
          initialSlots.length === 0 &&
            initialCourse.schedule &&
            initialCourse.schedule !== "Schedule TBA"
            ? initialCourse.schedule
            : ""
        );

        setUrl(
          initialCourse.url &&
            !/^https?:\/\/example\.edu(?:\/|$)/i.test(initialCourse.url.trim())
            ? initialCourse.url
            : ""
        );
        setStatus(initialCourse.status);
        setTermEndDate(initialCourse.termEndDate || "");
        setSyncToCalendar(
          initialSlots.length > 0
            ? initialCourse.syncToCalendar !== false
            : false
        );
      } else {
        setCode("");
        setName("");
        setInstructor("");
        setYear(1);
        setSemester(1);
        setCredits("6");
        setWeeklyTargetHours("6");
        setScheduleSlots([]);
        setLegacySchedule("");
        setUrl("");
        setStatus("active");
        setTermEndDate("");
        setSyncToCalendar(false);
      }
    }
  }, [isOpen, initialCourse]);

  const toggleWeekday = (day: WeekdayKey) => {
    setError(null);
    setLegacySchedule("");
    setScheduleSlots((prev) => {
      const exists = prev.some((slot) => slot.day === day);
      if (exists) {
        const next = prev.filter((slot) => slot.day !== day);
        if (next.length === 0) setSyncToCalendar(false);
        return next;
      }
      if (prev.length === 0) setSyncToCalendar(true);
      return sanitizeScheduleSlots([
        ...prev,
        { day, startTime: DEFAULT_SLOT_START, endTime: DEFAULT_SLOT_END },
      ]);
    });
  };

  const updateSlotTime = (
    day: WeekdayKey,
    field: "startTime" | "endTime",
    value: string
  ) => {
    setError(null);
    setScheduleSlots((prev) =>
      prev.map((slot) =>
        slot.day === day ? { ...slot, [field]: value } : slot
      )
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    const cleanCode = code.trim();
    const cleanName = name.trim();
    if (!cleanCode) {
      setError("Enter a course code (e.g. CS 201).");
      return;
    }
    if (!cleanName) {
      setError("Enter a course title.");
      return;
    }

    const scheduleValidation = validateScheduleSlots(scheduleSlots);
    if (!scheduleValidation.valid) {
      setError(scheduleValidation.error);
      return;
    }

    const parsedCredits = Number(credits);
    const cleanCredits = Number.isFinite(parsedCredits)
      ? Math.min(60, Math.max(1, Math.round(parsedCredits)))
      : 6;

    const parsedTarget = Number(weeklyTargetHours);
    const cleanTarget = Number.isFinite(parsedTarget)
      ? Math.min(40, Math.max(1, Math.round(parsedTarget)))
      : 6;

    const cleanSlots = sanitizeScheduleSlots(scheduleSlots);
    const formattedSchedule =
      cleanSlots.length > 0
        ? formatScheduleSlots(cleanSlots)
        : legacySchedule || "Schedule TBA";

    let cleanUrl = "";
    const rawUrl = url.trim();
    if (rawUrl) {
      const normalized = sanitizeResourceUrl(rawUrl);
      if (!normalized) {
        setError("Enter a valid course URL (or leave blank).");
        return;
      }
      cleanUrl = normalized;
    }

    const maxAllowedYear = availableYears[availableYears.length - 1] ?? 6;
    const cleanYear = Math.min(maxAllowedYear, Math.max(1, Math.round(year)));
    const cleanSemester: 1 | 2 = semester === 2 ? 2 : 1;

    const cleanTermEndDate = termEndDate.trim();
    if (cleanTermEndDate) {
      if (!isValidISODateString(cleanTermEndDate)) {
        setError("Enter a valid course end date (or leave blank).");
        return;
      }
      if (
        initialCourse?.termStartDate &&
        cleanTermEndDate < initialCourse.termStartDate
      ) {
        setError(
          `Course end date cannot be before the course start date (${initialCourse.termStartDate}).`
        );
        return;
      }
    }

    onSave(
      {
        code: cleanCode,
        name: cleanName,
        instructor: instructor.trim() || "Staff",
        credits: cleanCredits,
        year: cleanYear,
        semester: cleanSemester,
        weeklyTargetHours: cleanTarget,
        schedule: formattedSchedule,
        scheduleSlots: cleanSlots,
        url: cleanUrl,
        status,
        colorHue: initialCourse?.colorHue ?? 258,
        syncToCalendar: cleanSlots.length > 0 ? syncToCalendar : false,
        ...(typeof initialCourse?.moodleCourseId === "number"
          ? { moodleCourseId: initialCourse.moodleCourseId }
          : {}),
        ...(initialCourse?.termStartDate
          ? { termStartDate: initialCourse.termStartDate }
          : {}),
        termEndDate: cleanTermEndDate || undefined,
      },
      initialCourse?.id
    );
    onOpenChange(false);
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="md">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <form onSubmit={handleSubmit} noValidate>
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                {initialCourse ? "Edit course" : "Add course"}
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-code"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Course code
                  </label>
                  <input
                    id="course-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="CS 410"
                    className="gh-input font-mono-tabular"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label
                    htmlFor="course-name"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Course title
                  </label>
                  <input
                    id="course-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Distributed Systems"
                    className="gh-input"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-instructor"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Instructor
                  </label>
                  <input
                    id="course-instructor"
                    type="text"
                    value={instructor}
                    onChange={(e) => setInstructor(e.target.value)}
                    placeholder="Prof. Jordan Reyes"
                    className="gh-input"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-year"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Year
                  </label>
                  <select
                    id="course-year"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value) || 1)}
                    className="gh-select"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        Year {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-semester"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Semester
                  </label>
                  <select
                    id="course-semester"
                    value={semester}
                    onChange={(e) =>
                      setSemester(Number(e.target.value) === 2 ? 2 : 1)
                    }
                    className="gh-select"
                  >
                    <option value={1}>Semester 1</option>
                    <option value={2}>Semester 2</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-credits"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Credits
                  </label>
                  <input
                    id="course-credits"
                    type="number"
                    min={1}
                    max={60}
                    value={credits}
                    onChange={(e) => setCredits(e.target.value)}
                    className="gh-input font-mono-tabular"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-target"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Weekly goal (h)
                  </label>
                  <input
                    id="course-target"
                    type="number"
                    min={1}
                    max={40}
                    value={weeklyTargetHours}
                    onChange={(e) => setWeeklyTargetHours(e.target.value)}
                    className="gh-input font-mono-tabular"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-status"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Status
                  </label>
                  <select
                    id="course-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as CourseStatus)}
                    className="gh-select"
                  >
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--color-ink-2)]">
                    Weekly schedule (optional)
                  </span>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    Pick days and start/end times
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Class weekdays"
                  className="grid grid-cols-7 gap-1.5"
                >
                  {DAY_OPTIONS.map((day) => {
                    const isSelected = scheduleSlots.some(
                      (slot) => slot.day === day.key
                    );
                    return (
                      <button
                        key={day.key}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleWeekday(day.key)}
                        className={`h-[32px] rounded-[var(--radius-md)] border text-xs font-medium transition-colors duration-[var(--dur-micro)] ${
                          isSelected
                            ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                            : "border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-[var(--color-ink-2)] hover:border-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>

                {scheduleSlots.length > 0 ? (
                  <div className="divide-y divide-[var(--color-rule)] rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                    {scheduleSlots.map((slot) => {
                      const dayMeta = WEEKDAY_BY_KEY.get(slot.day);
                      const dayLabel = dayMeta?.label ?? slot.day;
                      return (
                        <div
                          key={slot.day}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <span className="min-w-[84px] text-xs font-medium text-[var(--color-ink)]">
                            {dayLabel}
                          </span>
                          <div className="flex flex-1 items-center justify-end gap-2">
                            <input
                              type="time"
                              aria-label={`${dayLabel} start time`}
                              value={slot.startTime}
                              onChange={(e) =>
                                updateSlotTime(
                                  slot.day,
                                  "startTime",
                                  e.target.value
                                )
                              }
                              className="gh-input font-mono-tabular h-[30px] w-[112px] px-2 text-xs"
                            />
                            <span className="text-xs text-[var(--color-muted)]">
                              to
                            </span>
                            <input
                              type="time"
                              aria-label={`${dayLabel} end time`}
                              value={slot.endTime}
                              onChange={(e) =>
                                updateSlotTime(
                                  slot.day,
                                  "endTime",
                                  e.target.value
                                )
                              }
                              className="gh-input font-mono-tabular h-[30px] w-[112px] px-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => toggleWeekday(slot.day)}
                              aria-label={`Remove ${dayLabel}`}
                              className="inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--color-muted)]">
                    {legacySchedule
                      ? `Current schedule: "${legacySchedule}" — select days above to replace it.`
                      : 'No class days selected — saved as "Schedule TBA".'}
                  </p>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="course-end-date"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Course end date (optional)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="course-end-date"
                      type="date"
                      value={termEndDate}
                      onChange={(e) => {
                        setError(null);
                        setTermEndDate(e.target.value);
                      }}
                      className="gh-input font-mono-tabular flex-1"
                    />
                    {termEndDate && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onPress={() => {
                          setError(null);
                          setTermEndDate("");
                        }}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--color-muted)]">
                    Recurring lectures stop after this date on UniSphere, Google
                    Calendar, and Apple Calendar. Leave blank for no end date.
                  </p>
                </div>

                <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2.5">
                  <FormCheckbox
                    checked={scheduleSlots.length > 0 && syncToCalendar}
                    disabled={scheduleSlots.length === 0}
                    onChange={setSyncToCalendar}
                    label="Sync to Calendar?"
                    description={
                      scheduleSlots.length > 0
                        ? "Adds these weekly class hours to your Dashboard Calendar and connected calendars."
                        : "Add at least one class day & time above to sync with your calendar."
                    }
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="course-url"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Course page URL (optional)
                </label>
                <input
                  id="course-url"
                  type="text"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://courses.university.edu/cs-410"
                  className="gh-input font-mono-tabular"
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
                {initialCourse ? "Save changes" : "Create course"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
