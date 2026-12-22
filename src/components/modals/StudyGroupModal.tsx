import React, { useEffect, useState } from "react";
import { Button, Modal } from "@heroui/react";

interface StudyGroupModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: {
    name: string;
    courseCode: string;
    description: string;
    weeklyGoalHours: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function StudyGroupModal({
  isOpen,
  onOpenChange,
  onCreate,
}: StudyGroupModalProps) {
  const [name, setName] = useState("");
  const [courseCode, setCourseCode] = useState("CS 301");
  const [description, setDescription] = useState("");
  const [weeklyGoalHours, setWeeklyGoalHours] = useState("25");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setBusy(false);
      setName("");
      setCourseCode("CS 301");
      setDescription("");
      setWeeklyGoalHours("25");
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    if (!name.trim()) {
      setError("Enter a group name.");
      return;
    }

    const parsedGoal = Number(weeklyGoalHours);
    const cleanGoal = Number.isFinite(parsedGoal)
      ? Math.min(200, Math.max(5, Math.round(parsedGoal)))
      : 25;

    setBusy(true);
    try {
      const res = await onCreate({
        name: name.trim(),
        courseCode: courseCode.trim() || "General",
        description:
          description.trim() || "Shared study sessions and exam prep.",
        weeklyGoalHours: cleanGoal,
      });
      if (!res.ok) {
        setError(res.error || "Could not create study group.");
        return;
      }
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create study group."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="md">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <form onSubmit={(e) => void handleSubmit(e)} noValidate>
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                Create study group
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
                  htmlFor="group-name"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Group name
                </label>
                <input
                  id="group-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Operating Systems Kernel Lab"
                  className="gh-input"
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="group-code"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Course code
                  </label>
                  <input
                    id="group-code"
                    type="text"
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="CS 320"
                    className="gh-input font-mono-tabular"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="group-goal"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Shared weekly goal (hours)
                  </label>
                  <input
                    id="group-goal"
                    type="number"
                    min={5}
                    max={200}
                    value={weeklyGoalHours}
                    onChange={(e) => setWeeklyGoalHours(e.target.value)}
                    className="gh-input font-mono-tabular"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="group-desc"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Description
                </label>
                <textarea
                  id="group-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What your group meets to practice…"
                  className="gh-textarea"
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
              <Button type="submit" variant="primary" size="sm" isDisabled={busy}>
                {busy ? "Creating…" : "Create group"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
