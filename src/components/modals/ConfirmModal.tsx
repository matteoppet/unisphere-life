import { AlertTriangle } from "lucide-react";
import { Button, Modal } from "@heroui/react";

interface ConfirmModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  error?: string | null;
  onConfirm: () => Promise<void> | void;
}

/**
 * GitHub-minimalist confirmation modal for destructive actions (courses, exams, squads, friends).
 */
export function ConfirmModal({
  isOpen,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  error = null,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open);
      }}
      isDismissable={!busy}
    >
      <Modal.Container size="sm">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
            <div className="flex items-start gap-2.5">
              {tone === "danger" && (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger)]"
                  aria-hidden="true"
                />
              )}
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                {title}
              </Modal.Heading>
            </div>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-3 px-5 py-4">
            {error && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
              >
                {error}
              </div>
            )}
            <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
              {description}
            </p>
          </Modal.Body>

          <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              isDisabled={busy}
              onPress={() => onOpenChange(false)}
            >
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={tone === "danger" ? "danger" : "primary"}
              size="sm"
              isDisabled={busy}
              onPress={() => void onConfirm()}
            >
              {busy ? "Working…" : confirmLabel}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
