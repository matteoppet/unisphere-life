import type React from "react";
import { cn } from "@/lib/cn";

export type SpotlightTone =
  | "neutral"
  | "accent"
  | "cyan"
  | "emerald"
  | "indigo"
  | "amber"
  | "danger";

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: SpotlightTone;
  interactive?: boolean;
  noPadding?: boolean;
  accentTopColor?: string;
}

/**
 * GitLab Engineering-Console flat square card (0px radius, 1px hairline, zero shadow).
 */
export function SpotlightCard({
  tone: _tone = "neutral",
  interactive = true,
  noPadding = false,
  accentTopColor,
  className,
  style,
  children,
  ...rest
}: SpotlightCardProps) {
  return (
    <div
      style={style}
      className={cn(
        "relative overflow-hidden rounded-none border border-[var(--color-rule)] bg-[var(--color-surface)]",
        "transition-colors duration-150",
        interactive && "hover:border-[var(--color-rule-strong)]",
        !noPadding && "p-4",
        className
      )}
      {...rest}
    >
      {accentTopColor && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{ backgroundColor: accentTopColor }}
        />
      )}
      <div className="relative h-full">{children}</div>
    </div>
  );
}
