import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";

/**
 * Adapted from 21st.dev "Hero Section" (#5260) into Hallmark Dusk Stage posture.
 * https://21st.dev/@ravikatiyar162/components/hero-section-2
 */
export interface HeroSectionProps {
  title: React.ReactNode;
  subtitle: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  media: React.ReactNode;
  mediaCaption?: React.ReactNode;
  className?: string;
}

export const HeroSection = React.forwardRef<HTMLElement, HeroSectionProps>(
  ({ className, title, subtitle, actions, footer, media, mediaCaption }, ref) => {
    return (
      <section
        ref={ref}
        className={cn(
          "relative mx-auto flex w-full max-w-[1312px] items-center px-4 pt-24 pb-12 sm:px-6 md:min-h-[86dvh] md:pt-28 md:pb-16 lg:px-8",
          className
        )}
      >
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          {/* Left Column: Narrative & Primary Action */}
          <div className="flex min-w-0 flex-col items-start">
            <h1 className="min-w-0 max-w-[18ch] break-words font-[var(--font-display)] text-[length:var(--text-display)] font-medium leading-[1.04] tracking-[var(--tracking-display)] text-[var(--color-ink)]">
              {title}
            </h1>

            <p className="mt-5 max-w-[44ch] text-[length:var(--text-lead)] leading-[1.45] text-[var(--color-ink-2)]">
              {subtitle}
            </p>

            {actions && (
              <div className="mt-8 flex w-full flex-wrap items-center gap-3">
                {actions}
              </div>
            )}

            {footer && <div className="mt-8 w-full">{footer}</div>}
          </div>

          {/* Right Column: Dusk Smoked-Glass Showcase Stage (visible without JS) */}
          <motion.div
            className="min-w-0"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="dusk-glass overflow-hidden rounded-[var(--radius-xl)] p-2">
              {media}
            </div>
            {mediaCaption && (
              <p className="mt-3 text-sm text-[var(--color-muted)]">{mediaCaption}</p>
            )}
          </motion.div>
        </div>
      </section>
    );
  }
);

HeroSection.displayName = "HeroSection";
