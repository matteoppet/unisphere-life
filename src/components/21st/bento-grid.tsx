import type React from "react";
import { cn } from "@/lib/cn";

/**
 * Adapted from 21st.dev Kokonut UI "Bento Grid" (#622) to Dusk surfaces.
 * https://21st.dev/@kokonutd/components/bento-grid
 */
export interface BentoItem {
  id?: string;
  title: React.ReactNode;
  description: React.ReactNode;
  icon: React.ReactNode;
  status?: string;
  statusTone?: "neutral" | "accent" | "success" | "warning" | "danger";
  tags?: string[];
  meta?: string;
  cta?: string;
  colSpan?: 1 | 2 | 3;
  hasPersistentHover?: boolean;
  preview?: React.ReactNode;
  className?: string;
}

export interface BentoGridProps {
  items: BentoItem[];
  className?: string;
}

const STATUS_TONE_CLASSES: Record<NonNullable<BentoItem["statusTone"]>, string> = {
  neutral: "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
  accent: "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
  success: "border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)]",
  warning: "border-[var(--color-warning)] bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
  danger: "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
};

export function BentoGrid({ items, className }: BentoGridProps) {
  return (
    <div className={cn("grid grid-cols-1 gap-4 md:grid-cols-3", className)}>
      {items.map((item, index) => (
        <article
          key={item.id ?? index}
          id={item.id}
          className={cn(
            "group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-6 transition-[transform,border-color] duration-200",
            "hover:border-[var(--color-rule-strong)]",
            item.colSpan === 3
              ? "md:col-span-3"
              : item.colSpan === 2
                ? "md:col-span-2"
                : "col-span-1",
            item.hasPersistentHover && "border-[var(--color-rule-strong)]",
            item.className
          )}
        >
          <div className="flex h-full flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-paper-2)] text-[var(--color-accent)]">
                {item.icon}
              </span>
              {item.status && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    STATUS_TONE_CLASSES[item.statusTone ?? "neutral"]
                  )}
                >
                  {item.status}
                </span>
              )}
            </div>

            {item.preview && <div className="flex-1">{item.preview}</div>}

            <div className="mt-auto space-y-1.5">
              <h3 className="flex flex-wrap items-baseline gap-2 font-[var(--font-display)] text-lg font-medium tracking-[var(--tracking-display)] text-[var(--color-ink)]">
                <span>{item.title}</span>
                {item.meta && (
                  <span className="font-mono-tabular text-xs font-normal text-[var(--color-muted)]">
                    {item.meta}
                  </span>
                )}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
                {item.description}
              </p>
            </div>

            {(item.tags?.length || item.cta) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-muted)]">
                  {item.tags?.map((tag, i) => (
                    <span
                      key={i}
                      className="rounded-[var(--radius-sm)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[var(--color-ink-2)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {item.cta && (
                  <span className="text-xs font-medium text-[var(--color-accent)]">
                    {item.cta}
                  </span>
                )}
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
