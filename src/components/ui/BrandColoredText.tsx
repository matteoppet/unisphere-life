import React from "react";
import {
  GOOGLE_LETTER_COLOR_VARS,
  tokenizeBrandText,
} from "@/utils/brandWordmark.js";

export interface BrandColoredTextProps {
  text: string;
  className?: string;
}

/**
 * Renders text with official brand logo font styling whenever "Google",
 * "Apple", or "Moodle" appears as a standalone word (case-insensitive).
 */
export function BrandColoredText({ text, className }: BrandColoredTextProps) {
  const segments = tokenizeBrandText(text);

  const content = segments.map((seg, idx) => {
    if (seg.type === "text") {
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }

    if (seg.brand === "google") {
      return (
        <span key={idx} className="brand-wordmark-google">
          {Array.from(seg.text).map((ch, chIdx) => (
            <span
              key={chIdx}
              style={{
                color:
                  GOOGLE_LETTER_COLOR_VARS[
                    chIdx % GOOGLE_LETTER_COLOR_VARS.length
                  ],
              }}
            >
              {ch}
            </span>
          ))}
        </span>
      );
    }

    if (seg.brand === "apple") {
      return (
        <span key={idx} className="brand-wordmark-apple">
          {seg.text}
        </span>
      );
    }

    return (
      <span key={idx} className="brand-wordmark-moodle">
        {seg.text}
      </span>
    );
  });

  if (className) {
    return <span className={className}>{content}</span>;
  }

  return <>{content}</>;
}
