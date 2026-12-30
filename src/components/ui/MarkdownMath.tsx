import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/cn";

export interface MarkdownMathProps {
  expression: string;
  display?: boolean;
  className?: string;
}

export function MarkdownMath({
  expression,
  display = false,
  className,
}: MarkdownMathProps) {
  const rendered = useMemo(() => {
    try {
      return {
        html: katex.renderToString(expression, {
          displayMode: display,
          throwOnError: false,
          strict: "ignore",
          trust: false,
          maxExpand: 1000,
          maxSize: 20,
          errorColor: "var(--color-danger)",
        }),
        failed: false,
      };
    } catch {
      return { html: "", failed: true };
    }
  }, [expression, display]);

  if (rendered.failed) {
    return (
      <code
        className={cn(
          "rounded-[4px] border border-[var(--color-danger)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--color-danger)]",
          className
        )}
      >
        {expression}
      </code>
    );
  }

  if (display) {
    return (
      <div
        className={cn("max-w-full overflow-x-auto", className)}
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    );
  }

  return (
    <span
      className={cn("inline-block align-baseline", className)}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
}
