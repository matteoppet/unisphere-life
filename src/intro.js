import { inject } from '@vercel/analytics';
import {
  THEME_STORAGE_KEY,
  normalizeThemePreference,
  resolveEffectiveTheme,
  getNextTheme,
  getThemeToggleDisplay,
} from './utils/uiState.js';
import { resolveIntroHomeHref, resolveLegalHeaderCta } from './utils/introRouting.js';
import { initVantaDots } from './vantaDots.js';

let vantaController = null;
let analyticsInjected = false;

function initWebAnalytics() {
  if (analyticsInjected) return;
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof document.createElement !== 'function' ||
    !document.head
  ) {
    return;
  }
  analyticsInjected = true;
  try {
    inject();
  } catch {}
}

function getRawStoredTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getStoredTheme() {
  try {
    return normalizeThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function getSystemPrefersDark() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  } catch {
    return false;
  }
}

function applyIntroTheme(theme) {
  const effective = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', effective);
  vantaController?.setTheme(effective);
  const toggleBtn = document.getElementById('btn-theme-toggle');
  if (toggleBtn) {
    const display = getThemeToggleDisplay(effective);
    toggleBtn.textContent = display.label;
    toggleBtn.setAttribute('aria-label', display.ariaLabel);
  }
  const badgeEls = document.querySelectorAll?.('[data-launch-orbit-badge]');
  if (badgeEls && badgeEls.length > 0) {
    const badgeUrl = `https://launchorbit.co/api/badge?theme=${effective}&v=10`;
    badgeEls.forEach((el) => {
      el.setAttribute('src', badgeUrl);
    });
  }
}

function bindThemeToggle() {
  const rawStored = getRawStoredTheme();
  const initial =
    rawStored === 'her'
      ? 'light'
      : resolveEffectiveTheme(getStoredTheme(), getSystemPrefersDark());
  applyIntroTheme(initial);

  const toggleBtn = document.getElementById('btn-theme-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const domTheme = document.documentElement.getAttribute('data-theme');
      const current =
        domTheme === 'dark' || domTheme === 'light'
          ? domTheme
          : resolveEffectiveTheme(getStoredTheme(), getSystemPrefersDark());
      const next = getNextTheme(current);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {}
      applyIntroTheme(next);
    });
  }

  window.addEventListener('storage', (e) => {
    if (e.key === THEME_STORAGE_KEY) {
        const stored = getStoredTheme();
    const initial = stored === 'her' ? 'light' : resolveEffectiveTheme(stored, getSystemPrefersDark());
    applyIntroTheme(initial);
    }
  });

  const mediaQuery =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', (e) => {
      if (getStoredTheme() === null) {
        applyIntroTheme(resolveEffectiveTheme(null, Boolean(e.matches)));
      }
    });
  }
}

function bindVideoFallback() {
  const video = document.getElementById('intro-video');
  const fallback = document.getElementById('intro-video-fallback');
  if (!video || !fallback) return;

  const showFallback = () => {
    video.hidden = true;
    fallback.hidden = false;
  };

  video.addEventListener('error', showFallback);
  video.querySelectorAll('source').forEach((sourceEl) => {
    sourceEl.addEventListener('error', showFallback);
  });

  if (
    video.error ||
    (typeof HTMLMediaElement !== 'undefined' &&
      video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)
  ) {
    showFallback();
  }
}

function hydrateIntroHomeLinks() {
  const homeEls = document.querySelectorAll('[data-intro-home-link]');
  if (!homeEls || homeEls.length === 0) return;

  let sessionEmail = '';
  try {
    sessionEmail = localStorage.getItem('unisphere_workspace_session_email') || '';
  } catch {}

  const href = resolveIntroHomeHref(sessionEmail);
  homeEls.forEach((homeEl) => {
    homeEl.setAttribute('href', href);
  });
}

function hydrateLegalHeaderCta() {
  const ctaEls = document.querySelectorAll('[data-legal-app-cta]');
  if (!ctaEls || ctaEls.length === 0) return;

  let sessionEmail = '';
  try {
    sessionEmail = localStorage.getItem('unisphere_workspace_session_email') || '';
  } catch {}

  const cta = resolveLegalHeaderCta(sessionEmail);
  ctaEls.forEach((ctaEl) => {
    ctaEl.textContent = cta.label;
    ctaEl.setAttribute('href', cta.href);
  });
}

export function initIntroPage() {
  if (typeof document === 'undefined') return;
  initWebAnalytics();
  const vantaCanvas = document.getElementById('intro-vanta-canvas');
  if (vantaController) {
    vantaController.destroy();
    vantaController = null;
  }
  if (vantaCanvas) {
    const initialTheme = document.documentElement.getAttribute('data-theme') || 'light';
    vantaController = initVantaDots(vantaCanvas, { theme: initialTheme });
  }
  bindThemeToggle();
  bindVideoFallback();
  hydrateIntroHomeLinks();
  hydrateLegalHeaderCta();
}

initIntroPage();
