import {
  CalendarIntegrationsHub,
  type CalendarIntegrationsHubProps,
} from "@/components/integrations/CalendarIntegrationsHub";

export function IntegrationsSettingsSection(props: CalendarIntegrationsHubProps) {
  return (
    <div className="flex flex-col gap-5">
      <CalendarIntegrationsHub {...props} />
    </div>
  );
}
