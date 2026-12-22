import React from "react";
import { Button } from "@heroui/react";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export interface AsyncActionButtonProps {
  children: React.ReactNode;
  pendingLabel: string;
  successLabel: string;
  errorLabel?: string;
  onAction: () => Promise<unknown> | unknown;
  resetAfter?: number;
  disabled?: boolean;
  className?: string;
}

export function AsyncActionButton({
  children,
  pendingLabel,
  successLabel,
  errorLabel = "Sync failed",
  onAction,
  resetAfter = 2600,
  disabled = false,
  className,
}: AsyncActionButtonProps) {
  const [status, setStatus] = React.useState<"idle" | "pending" | "success" | "error">("idle");

  const handleAction = async () => {
    if (status === "pending" || disabled) return;
    setStatus("pending");
    try {
      await onAction();
      setStatus("success");
      window.setTimeout(() => setStatus("idle"), resetAfter);
    } catch {
      setStatus("error");
      window.setTimeout(() => setStatus("idle"), resetAfter);
    }
  };

  return (
    <Button
      type="button"
      variant="primary"
      size="sm"
      isDisabled={disabled || status === "pending"}
      onPress={() => void handleAction()}
      className={cn("gap-1.5", className)}
    >
      {status === "pending" && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      {status === "success" && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>
        {status === "pending"
          ? pendingLabel
          : status === "success"
            ? successLabel
            : status === "error"
              ? errorLabel
              : children}
      </span>
    </Button>
  );
}

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: React.ReactNode;
  "aria-label"?: string;
}

export interface SegmentedTabsProps<T extends string> {
  options: readonly SegmentedTabOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  "aria-label": string;
  className?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onValueChange,
  "aria-label": ariaLabel,
  className,
}: SegmentedTabsProps<T>) {
  const tabListRef = React.useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (options.length === 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % options.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + options.length) % options.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = options.length - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    const nextOpt = options[nextIdx];
    onValueChange(nextOpt.value);
    const tabs = tabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[nextIdx]?.focus();
  };

  return (
    <div
      ref={tabListRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-0 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5",
        className
      )}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const isFocusable = active || (value === null && idx === 0);
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            tabIndex={isFocusable ? 0 : -1}
            aria-selected={active}
            aria-label={opt["aria-label"]}
            onClick={() => onValueChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "rounded-[2px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-[var(--dur-micro)]",
              active
                ? "bg-[var(--color-accent)] font-[660] text-[var(--color-accent-ink)]"
                : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: ToggleSwitchProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--color-ink)]">{label}</div>
        {description && (
          <div className="mt-0.5 text-[11px] text-[var(--color-muted)]">{description}</div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
          disabled && "cursor-not-allowed opacity-60",
          checked
            ? "border-[var(--color-accent)] bg-[var(--color-accent)]"
            : "border-[var(--color-rule-strong)] bg-[var(--color-paper-3)]"
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-[var(--color-surface)] shadow-xs transition-transform",
            checked ? "translate-x-5.5" : "translate-x-1"
          )}
        />
      </button>
    </div>
  );
}

export interface FormCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function FormCheckbox({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: FormCheckboxProps) {
  return (
    <label
      className={cn(
        "flex items-start gap-2.5 text-xs",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--color-rule-strong)] accent-[var(--color-accent)]"
      />
      <span className="min-w-0">
        <span className="block font-medium text-[var(--color-ink)]">{label}</span>
        {description && (
          <span className="mt-0.5 block text-[11px] text-[var(--color-muted)]">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
