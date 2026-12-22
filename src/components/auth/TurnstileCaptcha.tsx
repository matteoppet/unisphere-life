import { useEffect, useRef, useState } from "react";
import {
  resolveTurnstileSiteKey,
  TURNSTILE_SCRIPT_URL,
  type TurnstileClientAction,
} from "@/lib/turnstileClient";

interface TurnstileRenderOptions {
  sitekey: string;
  action: TurnstileClientAction;
  theme: "light" | "dark";
  size: "flexible" | "normal" | "compact";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
  "timeout-callback": () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile requires a browser environment."));
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_URL}"]`
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      const onLoad = () => {
        existing.removeEventListener("error", onError);
        resolve();
      };
      const onError = () => {
        existing.removeEventListener("load", onLoad);
        existing.remove();
        turnstileScriptPromise = null;
        reject(new Error("Could not load Cloudflare Turnstile script."));
      };
      existing.addEventListener("load", onLoad, { once: true });
      existing.addEventListener("error", onError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      turnstileScriptPromise = null;
      reject(new Error("Could not load Cloudflare Turnstile script."));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export interface TurnstileCaptchaProps {
  action: TurnstileClientAction;
  theme: "light" | "dark";
  resetKey: number;
  onTokenChange: (token: string | null) => void;
}

export function TurnstileCaptcha({
  action,
  theme,
  resetKey,
  onTokenChange,
}: TurnstileCaptchaProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const prevResetKeyRef = useRef(resetKey);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  onTokenChangeRef.current = onTokenChange;

  const resolvedKey =
    typeof window !== "undefined"
      ? resolveTurnstileSiteKey(
          import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined,
          window.location.hostname
        )
      : null;

  useEffect(() => {
    if (!resolvedKey) {
      onTokenChangeRef.current(null);
      return;
    }

    let cancelled = false;
    setLoadError(null);
    onTokenChangeRef.current(null);

    loadTurnstileScript()
      .then(() => {
        if (cancelled) return;
        const container = containerRef.current;
        const api = window.turnstile;
        if (!container || !api) {
          setLoadError("Could not initialize CAPTCHA. Please retry.");
          return;
        }

        const widgetId = api.render(container, {
          sitekey: resolvedKey.siteKey,
          action,
          theme,
          size: "flexible",
          callback: (token: string) => {
            if (!cancelled) {
              setLoadError(null);
              onTokenChangeRef.current(token);
            }
          },
          "expired-callback": () => {
            if (!cancelled) {
              onTokenChangeRef.current(null);
            }
          },
          "error-callback": () => {
            if (!cancelled) {
              onTokenChangeRef.current(null);
              setLoadError("CAPTCHA check encountered an error. Please retry.");
            }
          },
          "timeout-callback": () => {
            if (!cancelled) {
              onTokenChangeRef.current(null);
            }
          },
        });
        widgetIdRef.current = widgetId;
      })
      .catch(() => {
        if (!cancelled) {
          onTokenChangeRef.current(null);
          setLoadError(
            "Could not load CAPTCHA verification. Check if a content blocker is active and retry."
          );
        }
      });

    return () => {
      cancelled = true;
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      if (widgetId && window.turnstile) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // Ignore cleanup errors during unmount
        }
      }
    };
  }, [action, theme, resolvedKey?.siteKey, reloadNonce]);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    onTokenChangeRef.current(null);

    const widgetId = widgetIdRef.current;
    if (widgetId && window.turnstile) {
      try {
        window.turnstile.reset(widgetId);
      } catch {
        setReloadNonce((n) => n + 1);
      }
    }
  }, [resetKey]);

  if (!resolvedKey) {
    return (
      <div
        role="alert"
        className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2.5 text-xs text-[var(--color-danger)]"
      >
        CAPTCHA is not configured for this environment.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div ref={containerRef} className="min-h-[65px] w-full" />
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-danger)]"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setReloadNonce((n) => n + 1);
            }}
            className="shrink-0 font-medium text-[var(--color-link)] hover:underline"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
