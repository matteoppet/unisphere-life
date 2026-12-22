import { useEffect, useState } from "react";
import {
  ArrowRight,
  Calendar,
  ChevronRight,
  GraduationCap,
  Menu,
  RefreshCw,
  X,
} from "lucide-react";
import { UniSphereLogoMark } from "@/components/ui/UniSphereLogo";
import { resolveIntroHomeHref } from "@/utils/introRouting.js";

function readSessionEmail(): string {
  try {
    return localStorage.getItem("unisphere_workspace_session_email") || "";
  } catch {
    return "";
  }
}

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [homeHref, setHomeHref] = useState("/");

  useEffect(() => {
    setHomeHref(resolveIntroHomeHref(readSessionEmail()));
  }, []);

  return (
    <div className="min-h-dvh bg-[var(--gl-canvas)] text-[var(--gl-ink)]">
      {/* Overlay Sticky Header (nav-header-overlay, 69px) */}
      <header className="sticky top-0 z-[var(--z-sticky-nav)] border-b border-[rgba(252,251,252,0.12)] bg-[rgba(54,53,58,0.92)] text-[var(--gl-canvas)] backdrop-blur-[10px]">
        <div className="mx-auto flex h-[69px] max-w-[1170px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <a
              href={homeHref}
              data-intro-home-link
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[16px] font-[660] tracking-[-0.02em] text-[var(--gl-canvas)] no-underline hover:opacity-85"
            >
              <UniSphereLogoMark size={24} />
              <span className="sm:hidden">UniSphere</span>
              <span className="hidden sm:inline">UniSphere Life</span>
            </a>

            <nav aria-label="Public navigation" className="hidden items-center gap-6 lg:flex">
              <a
                href="#platform"
                className="whitespace-nowrap text-[16px] font-normal text-[var(--gl-canvas)] no-underline hover:opacity-75"
              >
                Platform
              </a>
              <a
                href="#features"
                className="whitespace-nowrap text-[16px] font-normal text-[var(--gl-canvas)] no-underline hover:opacity-75"
              >
                Features
              </a>
              <a
                href="#integrations-card"
                className="whitespace-nowrap text-[16px] font-normal text-[var(--gl-canvas)] no-underline hover:opacity-75"
              >
                Integrations
              </a>
              <a
                href="#faq-heading"
                className="whitespace-nowrap text-[16px] font-normal text-[var(--gl-canvas)] no-underline hover:opacity-75"
              >
                FAQ
              </a>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <a
              href="/pages/login.html#login"
              className="hidden h-[40px] items-center rounded-[4px] px-2 text-[16px] font-normal text-[var(--gl-canvas)] no-underline hover:opacity-75 sm:inline-flex"
            >
              Log in
            </a>
            <a
              href="/pages/login.html#register"
              className="gl-btn-primary-inverse !min-h-[42px] !px-4 !text-[15px] sm:!text-[16px]"
            >
              Get started
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-[4px] border border-[var(--gl-hairline-dark)] text-[var(--gl-canvas)] lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-tile)] px-4 py-3 lg:hidden">
            <div className="flex flex-col divide-y divide-[var(--gl-hairline-dark)]">
              <a href="#platform" onClick={() => setMobileMenuOpen(false)} className="py-3 text-[16px] text-[var(--gl-canvas)] no-underline">
                Platform
              </a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="py-3 text-[16px] text-[var(--gl-canvas)] no-underline">
                Features
              </a>
              <a href="#integrations-card" onClick={() => setMobileMenuOpen(false)} className="py-3 text-[16px] text-[var(--gl-canvas)] no-underline">
                Integrations
              </a>
              <a href="#faq-heading" onClick={() => setMobileMenuOpen(false)} className="py-3 text-[16px] text-[var(--gl-canvas)] no-underline">
                FAQ
              </a>
              <a href="/pages/login.html#login" className="py-3 text-[16px] text-[var(--gl-ink-subtle)] no-underline">
                Log in
              </a>
            </div>
          </div>
        )}
      </header>

      <main id="intro-main" tabIndex={-1}>
        {/* Band 1: Dark Graphite Hero (hero-grid) */}
        <section className="gl-hero-grid-bg relative border-b border-[var(--gl-hairline-dark)] text-[var(--gl-canvas)]">
          <div className="mx-auto max-w-[1170px] px-4 py-16 sm:px-6 lg:py-24">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <p className="gl-eyebrow mb-4 text-[var(--gl-ink-subtle)]">
                  [ FREE STUDENT WORKSPACE ]
                </p>
                <h1 className="font-[var(--font-display)] text-[clamp(2.75rem,5.8vw,5.25rem)] font-[660] leading-[1.04] tracking-[-0.03em] text-[var(--gl-canvas)]">
                  Track courses, exams, and{" "}
                  <span className="gl-gradient-text">study sessions.</span>
                </h1>
                <p className="mt-6 max-w-[46ch] text-[20px] font-normal leading-[1.35] tracking-[-0.02em] text-[var(--gl-ink-subtle)] sm:text-[24px]">
                  Keep your classes, calendars, and exam deadlines in one calm workspace. 100% free
                  for students, no paywalls, no ad trackers.
                </p>

                <div className="mt-9 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
                  <a href="/pages/login.html#register" className="gl-btn-hero-gradient">
                    <span>Get started free</span>
                    <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
                  </a>
                  <a href="/pages/login.html#login" className="gl-btn-tertiary-on-dark">
                    <span>Log in</span>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {/* Right Column: Halftone Dither Video Showcase + Staggered Hero Tiles */}
              <div className="min-w-0 space-y-4">
                <div className="gl-dither-panel border border-[var(--gl-hairline-dark)] p-4 sm:p-5">
                  <div className="relative aspect-video w-full overflow-hidden border border-[var(--gl-hairline-dark)] bg-[#2b2a30]">
                    {!videoFailed ? (
                      <video
                        id="intro-video"
                        className="h-full w-full object-cover"
                        controls
                        playsInline
                        preload="metadata"
                        poster="/media/intro-poster.jpg"
                        aria-label="UniSphere 23-second product introduction video"
                        onError={() => setVideoFailed(true)}
                      >
                        <source
                          src="/media/intro.mp4"
                          type="video/mp4"
                          onError={() => setVideoFailed(true)}
                        />
                        Your browser does not support HTML5 video.
                      </video>
                    ) : (
                      <div
                        id="intro-video-fallback"
                        role="status"
                        aria-live="polite"
                        className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-[var(--gl-ink-subtle)]"
                      >
                        <p>The video preview could not load in this browser.</p>
                        <a href="/pages/login.html#register" className="gl-btn-primary-inverse !min-h-[40px] !text-sm">
                          Get started
                        </a>
                      </div>
                    )}
                  </div>
                  <p className="gl-eyebrow-sm mt-3 text-[var(--gl-canvas)]">
                    // 23-SECOND WALKTHROUGH
                  </p>
                </div>

                {/* Staggered card-hero-tile pair */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <a
                    href="#integrations-card"
                    className="block border border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-raised)] p-5 text-[var(--gl-canvas)] no-underline backdrop-blur-[10px] transition-colors hover:border-[var(--gl-ink-subtle)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="gl-eyebrow-sm text-[var(--gl-ink-subtle)]">
                        [ SYNC ]
                      </span>
                      <span className="gl-gradient-text font-mono-tabular text-xs font-medium">
                        LIVE
                      </span>
                    </div>
                    <div className="mt-2 text-[17px] font-[660] leading-snug text-[var(--gl-canvas)]">
                      Google, Apple webcal:// &amp; Moodle
                    </div>
                  </a>
                  <a
                    href="https://github.com/matteoppet/unisphere-life"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block border border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-raised)] p-5 text-[var(--gl-canvas)] no-underline backdrop-blur-[10px] transition-colors hover:border-[var(--gl-ink-subtle)]"
                  >
                    <span className="gl-eyebrow-sm text-[var(--gl-ink-subtle)]">
                      [ LICENSE ]
                    </span>
                    <div className="mt-2 text-[17px] font-[660] leading-snug text-[var(--gl-canvas)]">
                      MIT Open Source · €0 Forever
                    </div>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Grey 8-bit Pixel-Staircase Edge Mosaic */}
        <div aria-hidden="true" className="gl-pixel-mosaic-light" />

        {/* Band 2: Paper White Feature Grid (#fcfbfc) */}
        <section id="platform" className="bg-[var(--gl-canvas)] py-20 text-[var(--gl-ink)] lg:py-24">
          <div className="mx-auto max-w-[1170px] px-4 sm:px-6">
            <div className="mb-12 max-w-2xl">
              <p className="gl-eyebrow mb-3 text-[var(--gl-ink-muted)]">[ PLATFORM ]</p>
              <h2 className="font-[var(--font-display)] text-[clamp(2.25rem,4.4vw,4rem)] font-[660] leading-[1.06] tracking-[-0.03em] text-[var(--gl-ink)]">
                Everything for your semester.
              </h2>
              <p className="mt-4 text-[18px] leading-[1.45] text-[var(--gl-ink-muted)]">
                Every core workflow sits in one calm, focused workspace built for distraction-free
                studying.
              </p>
            </div>

            {/* 2-up top row + full-width bottom card (0px square, 1px hairline) */}
            <div className="grid grid-cols-1 border-l border-t border-[var(--gl-hairline)] md:grid-cols-2">
              {/* Feature Card 1: Calendar & Moodle Sync */}
              <article
                id="integrations-card"
                className="flex flex-col border-b border-r border-[var(--gl-hairline)] bg-[var(--gl-canvas)]"
              >
                <div className="gl-dither-panel p-4 sm:p-5">
                  <div className="overflow-hidden border border-[var(--gl-hairline-dark)] bg-[#36353a]">
                    <img
                      src="/media/preview-schedule.png"
                      alt="UniSphere unified schedule showing weekly classes, exams, and connected Google Calendar, Apple Calendar, and Moodle sync"
                      width={1024}
                      height={640}
                      loading="lazy"
                      decoding="async"
                      className="block aspect-[16/10] w-full object-cover object-top"
                    />
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-8">
                  <span className="gl-eyebrow text-[var(--gl-ink-muted)]">
                    [ CALENDAR &amp; MOODLE SYNC ]
                  </span>
                  <h3 className="mt-2 font-[var(--font-display)] text-[28px] font-[580] leading-[1.12] tracking-[-0.02em] text-[var(--gl-ink)] sm:text-[32px]">
                    One unified schedule
                  </h3>
                  <p className="mt-3 text-[15px] leading-[1.55] text-[var(--gl-ink-muted)]">
                    Connect Google Calendar for two-way sync, subscribe in Apple Calendar with a
                    live <span className="font-mono text-[13px]">webcal://</span> feed, and pull
                    Moodle courses and deadlines automatically.
                  </p>
                  <a href="/pages/login.html#register" className="gl-text-link mt-auto inline-flex items-center gap-1 pt-6 text-[16px]">
                    <span>Connect your calendars</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
              </article>

              {/* Feature Card 2: Courses & Credits */}
              <article className="flex flex-col border-b border-r border-[var(--gl-hairline)] bg-[var(--gl-canvas)]">
                <div className="gl-dither-panel p-4 sm:p-5">
                  <div className="overflow-hidden border border-[var(--gl-hairline-dark)] bg-[#36353a]">
                    <img
                      src="/media/preview-courses.png"
                      alt="UniSphere courses view showing active courses, weekly study pace bars, and credit progress toward graduation"
                      width={1280}
                      height={800}
                      loading="lazy"
                      decoding="async"
                      className="block aspect-[16/10] w-full object-cover object-top"
                    />
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-8">
                  <span className="gl-eyebrow text-[var(--gl-ink-muted)]">
                    [ COURSES &amp; CREDITS ]
                  </span>
                  <h3 className="mt-2 font-[var(--font-display)] text-[28px] font-[580] leading-[1.12] tracking-[-0.02em] text-[var(--gl-ink)] sm:text-[32px]">
                    Pace every credit to graduation
                  </h3>
                  <p className="mt-3 text-[15px] leading-[1.55] text-[var(--gl-ink-muted)]">
                    Organize active, completed, and archived courses with country-adapted grading
                    scales, weekly study targets, and live weighted averages.
                  </p>
                  <a href="/pages/login.html#register" className="gl-text-link mt-auto inline-flex items-center gap-1 pt-6 text-[16px]">
                    <span>Start tracking courses</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
              </article>

              {/* Feature Card 3: Full-Width Exams & Study Logs */}
              <article className="grid grid-cols-1 border-b border-r border-[var(--gl-hairline)] bg-[var(--gl-canvas)] md:col-span-2 md:grid-cols-2">
                <div className="flex flex-col justify-center p-8 lg:p-10">
                  <span className="gl-eyebrow text-[var(--gl-ink-muted)]">
                    [ EXAMS &amp; STUDY LOGS ]
                  </span>
                  <h3 className="mt-2 font-[var(--font-display)] text-[28px] font-[580] leading-[1.12] tracking-[-0.02em] text-[var(--gl-ink)] sm:text-[32px]">
                    Every countdown and study block logged
                  </h3>
                  <p className="mt-3 text-[15px] leading-[1.55] text-[var(--gl-ink-muted)]">
                    Track written, oral, lab, and split midterm exams with automatic urgency
                    highlights, plus daily, weekly, monthly, and 52-week contribution logs.
                  </p>
                  <a href="/pages/login.html#register" className="gl-text-link mt-6 inline-flex items-center gap-1 text-[16px]">
                    <span>Open your workspace</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
                <div className="gl-dither-panel flex items-center p-4 sm:p-6">
                  <div className="w-full overflow-hidden border border-[var(--gl-hairline-dark)] bg-[#36353a]">
                    <img
                      src="/media/preview-study-log.png"
                      alt="UniSphere study log showing the 52-week contribution heatmap and logged study sessions"
                      width={1280}
                      height={800}
                      loading="lazy"
                      decoding="async"
                      className="block aspect-[16/10] w-full object-cover object-top"
                    />
                  </div>
                </div>
              </article>
            </div>

            {/* banner-flex: Dark Solo-First Isolation Banner */}
            <div className="mt-8 flex min-h-[194px] flex-col items-start justify-between gap-6 bg-[var(--gl-surface-dark-tile)] p-8 text-[var(--gl-canvas)] md:flex-row md:items-center md:p-10">
              <div className="max-w-xl">
                <p className="gl-eyebrow text-[var(--gl-ink-subtle)]">[ SOLO-FIRST WORKSPACE ]</p>
                <h3 className="mt-2 font-[var(--font-display)] text-[24px] font-[580] leading-[1.2] tracking-[-0.02em] text-[var(--gl-canvas)]">
                  Zero social clutter by default. Optional Squads live strictly inside their own tab.
                </h3>
              </div>
              <a href="/pages/login.html#register" className="gl-btn-banner-square shrink-0">
                Get started
              </a>
            </div>
          </div>
        </section>

        {/* Grey 8-bit Pixel-Staircase Edge Mosaic into Dark Band */}
        <div aria-hidden="true" className="gl-pixel-mosaic-dark" />

        {/* Band 3: Dark Charcoal Features (#36353a) */}
        <section
          id="features"
          className="bg-[var(--gl-surface-dark-tile)] py-20 text-[var(--gl-canvas)] lg:py-24"
        >
          <div className="mx-auto max-w-[1170px] px-4 sm:px-6">
            <div className="mb-12 max-w-2xl">
              <p className="gl-eyebrow mb-3 text-[var(--gl-ink-subtle)]">[ FEATURES ]</p>
              <h2 className="font-[var(--font-display)] text-[clamp(2.25rem,4.4vw,4rem)] font-[660] leading-[1.06] tracking-[-0.03em] text-[var(--gl-canvas)]">
                One place for every deadline.
              </h2>
            </div>

            {/* 3-up card-numbered */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  num: "01",
                  title: "One source of schedule truth",
                  desc: "Combine lectures, exams, Google Calendar, Apple webcal://, and Moodle deadlines in a single timeline.",
                },
                {
                  num: "02",
                  title: "Real-time pace against exams",
                  desc: "Log study blocks once and see course progress, streaks, and exam countdowns update immediately.",
                },
                {
                  num: "03",
                  title: "Own and export your records",
                  desc: "Export your complete academic history as JSON, CSV, or ICS anytime. Disconnect integrations in one click.",
                },
              ].map((card) => (
                <article
                  key={card.num}
                  className="flex min-h-[243px] flex-col justify-between border border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-raised)] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="gl-gradient-text font-mono-tabular text-[24px] font-medium">
                      {card.num}
                    </span>
                    <ArrowRight className="h-4 w-4 text-[var(--gl-ink-subtle)]" aria-hidden="true" />
                  </div>
                  <div className="mt-8">
                    <h3 className="font-[var(--font-display)] text-[22px] font-[580] leading-[1.2] tracking-[-0.02em] text-[var(--gl-ink-inverse-soft)]">
                      {card.title}
                    </h3>
                    <p className="mt-2.5 text-[14px] leading-[1.55] text-[var(--gl-ink-subtle)]">
                      {card.desc}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {/* 50/50 Lower Split: deploy-card stack + 2x2 card-stat grid */}
            <div className="mt-16 grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="gl-eyebrow mb-4 text-[var(--gl-ink-subtle)]">[ INTEGRATIONS ]</p>
                {[
                  {
                    icon: Calendar,
                    title: "Google Calendar",
                    desc: "Dedicated UniSphere calendar with optional two-way sync for lectures, exams, and study sessions.",
                  },
                  {
                    icon: RefreshCw,
                    title: "Apple Calendar",
                    desc: "Subscribe via a live webcal:// feed or import .ics snapshots directly into iCloud Calendar.",
                  },
                  {
                    icon: GraduationCap,
                    title: "Moodle LMS",
                    desc: "Import enrolled courses and upcoming assignment deadlines via API token or SSO .ics URL.",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="border border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-raised)] p-6 backdrop-blur-[14px]"
                    >
                      <Icon className="h-5 w-5 text-[var(--gl-brand-green-bright)]" aria-hidden="true" />
                      <h3 className="mt-3 font-[var(--font-display)] text-[22px] font-[580] tracking-[-0.02em] text-[var(--gl-canvas)]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[var(--gl-ink-subtle)]">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div>
                <p className="gl-eyebrow mb-4 text-[var(--gl-ink-subtle)]">[ TRANSPARENT BY DESIGN ]</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[
                    { tag: "[ STUDENT PRICE ]", value: "€0", note: "Free forever, no credit card gates" },
                    { tag: "[ AD TRACKERS ]", value: "0", note: "Zero analytics cookies or ads" },
                    { tag: "[ EXPORT FORMATS ]", value: "3", note: "JSON, CSV, and ICS anytime" },
                    { tag: "[ LICENSE ]", value: "MIT", note: "Full codebase open source on GitHub" },
                  ].map((stat) => (
                    <div
                      key={stat.tag}
                      className="border border-[var(--gl-hairline-dark)] bg-[var(--gl-surface-dark-raised)] p-6"
                    >
                      <div className="gl-eyebrow-sm border-b border-[var(--gl-hairline-dark)] pb-2 text-[var(--gl-ink-subtle)]">
                        {stat.tag}
                      </div>
                      <div className="font-mono-tabular mt-4 text-[56px] font-medium leading-[1.15] tracking-[-0.03em] text-[var(--gl-canvas)]">
                        {stat.value}
                      </div>
                      <p className="mt-2 text-[14px] text-[var(--gl-ink-subtle)]">{stat.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 4: Paper White Closing gradient-dither-band */}
        <section className="gl-dither-light border-t border-[var(--gl-hairline)] py-24 text-center text-[var(--gl-ink)] lg:py-28">
          <div className="mx-auto max-w-[1170px] px-4 sm:px-6">
            <p className="gl-eyebrow mb-4 text-[var(--gl-ink-muted)]">[ START TODAY ]</p>
            <h2 className="mx-auto max-w-3xl font-[var(--font-display)] text-[clamp(2.5rem,5.2vw,4.75rem)] font-[660] leading-[1.04] tracking-[-0.03em] text-[var(--gl-ink)]">
              Start your calmer semester today.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[18px] leading-[1.45] text-[var(--gl-ink-muted)] sm:text-[20px]">
              Organize your courses, exams, and study sessions in under a minute.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-6">
              <a href="/pages/login.html#register" className="gl-btn-primary">
                Get started
              </a>
              <a href="/pages/login.html#login" className="gl-btn-tertiary">
                <span>Log in</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <div className="mt-10 flex justify-center">
              <a
                href="https://launchorbit.co"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex transition-opacity hover:opacity-85"
              >
                <img
                  data-launch-orbit-badge
                  src="https://launchorbit.co/api/badge?theme=light&v=10"
                  alt="View this product on Launch Orbit"
                  width={240}
                  height={64}
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              </a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
