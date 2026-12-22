import React, { useEffect, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { FormCheckbox } from "@/components/ui/WorkspaceControls";
import type { Course, StudySession } from "@/types/academic";
import { toISODate } from "@/lib/dateUtils";

interface LogSessionModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  initialSession?: StudySession | null;
  defaultCourseId?: string;
  defaultDateIso?: string;
  defaultDurationMinutes?: number;
  defaultSyncToCalendar?: boolean;
  onSave: (session: Omit<StudySession, "id">, existingId?: string) => void;
}

const DURATION_PRESETS = [25, 45, 60, 90];

export function LogSessionModal({
  isOpen,
  onOpenChange,
  courses,
  initialSession,
  defaultCourseId,
  defaultDateIso,
  defaultDurationMinutes = 60,
  defaultSyncToCalendar = false,
  onSave,
}: LogSessionModalProps) {
  const activeCourses = courses.filter((c) => c.status !== "archived");
  const fallbackCourseId = activeCourses[0]?.id ?? courses[0]?.id ?? "general";
  const safeDefaultDuration = String(
    Math.min(240, Math.max(15, Math.round(defaultDurationMinutes ?? 60)))
  );

  const [courseId, setCourseId] = useState(defaultCourseId || fallbackCourseId);
  const [date, setDate] = useState(defaultDateIso || toISODate(new Date()));
  const [startTime, setStartTime] = useState("14:00");
  const [durationMinutes, setDurationMinutes] = useState(safeDefaultDuration);
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");
  const [syncToCalendar, setSyncToCalendar] = useState(defaultSyncToCalendar);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      if (initialSession) {
        setCourseId(initialSession.courseId || fallbackCourseId);
        setDate(initialSession.date || toISODate(new Date()));
        setStartTime(initialSession.startTime || "14:00");
        setDurationMinutes(String(initialSession.durationMinutes || safeDefaultDuration));
        setTopic(initialSession.topic || "");
        setNotes(initialSession.notes || "");
        setSyncToCalendar(initialSession.syncToCalendar !== false);
      } else {
        setCourseId(defaultCourseId || fallbackCourseId);
        setDate(defaultDateIso || toISODate(new Date()));
        setStartTime("14:00");
        setDurationMinutes(safeDefaultDuration);
        setTopic("");
        setNotes("");
        setSyncToCalendar(defaultSyncToCalendar);
      }
    }
  }, [isOpen, initialSession, defaultCourseId, defaultDateIso, fallbackCourseId, safeDefaultDuration, defaultSyncToCalendar]);

  const parsedDuration = Number(durationMinutes);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    if (!topic.trim()) {
      setError("Enter what you studied in the topic field.");
      return;
    }

    const mins = Number.isFinite(parsedDuration)
      ? Math.min(720, Math.max(1, Math.round(parsedDuration)))
      : 0;
    if (mins <= 0) {
      setError("Enter a duration of at least 1 minute.");
      return;
    }

    onSave(
      {
        courseId: courseId || "general",
        date: date || toISODate(new Date()),
        startTime: startTime || "14:00",
        durationMinutes: mins,
        topic: topic.trim(),
        notes: notes.trim(),
        syncToCalendar,
      },
      initialSession?.id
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
                {initialSession ? "Edit study session" : "Log study session"}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4 px-5 py-4">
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
                  htmlFor="log-course"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Course
                </label>
                <select
                  id="log-course"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="gh-select"
                >
                  {courses.length === 0 ? (
                    <option value="general">General study</option>
                  ) : (
                    <>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} {c.name}
                        </option>
                      ))}
                      <option value="general">General study</option>
                    </>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="log-date"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Date
                  </label>
                  <input
                    id="log-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="gh-input font-mono-tabular"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="log-start"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Start time
                  </label>
                  <input
                    id="log-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="gh-input font-mono-tabular"
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="log-duration"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Duration (minutes)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="log-duration"
                    type="number"
                    min={1}
                    max={720}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="gh-input font-mono-tabular w-24"
                    required
                  />
                  <div className="flex items-center gap-1.5">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDurationMinutes(String(preset))}
                        className={`font-mono-tabular h-[34px] rounded-[var(--radius-md)] border px-2.5 text-xs ${
                          parsedDuration === preset
                            ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                            : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                        }`}
                      >
                        {preset}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="log-topic"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Topic
                </label>
                <input
                  id="log-topic"
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Dynamic programming problem set"
                  className="gh-input"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="log-notes"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Notes (optional)
                </label>
                <textarea
                  id="log-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Key takeaways or chapters covered…"
                  className="gh-textarea"
                />
              </div>

              <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2.5">
                <FormCheckbox
                  checked={syncToCalendar}
                  onChange={setSyncToCalendar}
                  label="Sync to Calendar?"
                  description="Shows this study session in your Dashboard Calendar and connected calendars."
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
                {initialSession ? "Save changes" : "Save session"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
