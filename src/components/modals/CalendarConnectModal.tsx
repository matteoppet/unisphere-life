import { Button, Modal } from "@heroui/react";
import { Calendar, Settings } from "lucide-react";
import { BrandColoredText } from "@/components/ui/BrandColoredText";
import {
  CalendarIntegrationsHub,
  type CalendarIntegrationsHubProps,
} from "@/components/integrations/CalendarIntegrationsHub";

interface CalendarConnectModalProps extends CalendarIntegrationsHubProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSettingsIntegrations: () => void;
}

export function CalendarConnectModal({
  isOpen,
  onOpenChange,
  onOpenSettingsIntegrations,
  ...hubProps
}: CalendarConnectModalProps) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="lg">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <Modal.Header className="flex items-center justify-between border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                <BrandColoredText text="Connect Calendars & Moodle" />
              </Modal.Heading>
            </div>
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onOpenSettingsIntegrations();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent)] hover:underline"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open in Settings</span>
            </button>
          </Modal.Header>

          <Modal.Body className="max-h-[74vh] overflow-y-auto px-5 py-4">
            <CalendarIntegrationsHub {...hubProps} />
          </Modal.Body>

          <Modal.Footer className="border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => onOpenChange(false)}
            >
              <span>Done</span>
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
