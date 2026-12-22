import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatSyncStatus,
  sliceRecentLogsForDashboard,
  parseDashboardQueryParams,
  buildDashboardUrl,
  THEME_STORAGE_KEY,
  normalizeThemePreference,
  resolveEffectiveTheme,
  getNextTheme,
  getThemeToggleDisplay,
  AVAILABLE_THEMES,
  SPACING_STORAGE_KEY,
  normalizeSpacingPreference,
  FONT_FAMILY_STORAGE_KEY,
  normalizeFontFamilyPreference,
  FONT_SIZE_STORAGE_KEY,
  normalizeFontSizePreference,
  PERSONALIZATION_STORAGE_KEYS,
  isSettingsRoute,
  resolveSettingsRouteFromPath,
} from './uiState.js';

describe('formatSyncStatus (#truthful-sync-status)', () => {
  it('returns Not Signed In when unauthenticated', () => {
    assert.deepEqual(
      formatSyncStatus({ isAuthenticated: false, email: 'a@uni.it', hasDb: true }),
      { text: 'Not Signed In', tone: 'neutral', showRetry: false }
    );
    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: false,
        email: '',
        actionMessage: 'Logged out',
      }),
      { text: 'Logged out — Not Signed In', tone: 'neutral', showRetry: false }
    );
  });

  it('reports local-only mode when Firestore db is unavailable', () => {
    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: false,
        isOnline: true,
      }),
      { text: 'Local only (demo@uni.it)', tone: 'warn', showRetry: false }
    );
  });

  it('reports offline and offline-pending states truthfully', () => {
    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: false,
        hasPendingLocalSync: false,
      }),
      { text: 'Offline (demo@uni.it)', tone: 'warn', showRetry: false }
    );
    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: false,
        hasPendingLocalSync: true,
      }),
      {
        text: 'Offline — changes saved locally (demo@uni.it)',
        tone: 'warn',
        showRetry: false,
      }
    );
  });

  it('reports sync errors with retry trigger and syncing/pending/synced states', () => {
    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: true,
        syncState: 'error',
      }),
      {
        text: 'Sync failed — saved locally (demo@uni.it)',
        tone: 'error',
        showRetry: true,
      }
    );

    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: true,
        syncState: 'syncing',
        actionMessage: 'Notes saved',
      }),
      {
        text: 'Notes saved — Syncing… (demo@uni.it)',
        tone: 'neutral',
        showRetry: false,
      }
    );

    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: true,
        syncState: 'synced',
        hasPendingLocalSync: true,
      }),
      {
        text: 'Pending sync (demo@uni.it)',
        tone: 'warn',
        showRetry: true,
      }
    );

    assert.deepEqual(
      formatSyncStatus({
        isAuthenticated: true,
        email: 'demo@uni.it',
        hasDb: true,
        isOnline: true,
        syncState: 'synced',
        hasPendingLocalSync: false,
      }),
      {
        text: 'Synced (demo@uni.it)',
        tone: 'ok',
        showRetry: false,
      }
    );
  });
});

describe('Duplicate listener & modal guards (#dashboard-guards)', () => {
  it('guards all dialog.showModal() calls with !dialog.open and binds dashboard controls once', () => {
    const appSrc = fs.readFileSync(path.resolve('src/app.js'), 'utf8');
    const lines = appSrc.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('.showModal()')) {
        const context = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
        assert.match(
          context,
          /!dialog\.open/,
          `showModal() at src/app.js:${i + 1} must be guarded by !dialog.open`
        );
      }
    }

    for (const id of [
      'dash-course-status',
      'tab-dash-resources',
      'tab-dash-notes',
      'btn-dash-add-course',
      'btn-dash-add-log',
      'btn-dash-add-resource',
      'btn-dash-save-notes',
    ]) {
      assert.ok(
        appSrc.includes(`bindOnce(document.getElementById('${id}')`),
        `Dashboard control #${id} must use bindOnce`
      );
    }
  });
});

describe('Dashboard semantic row action buttons & undo (#dashboard-row-actions)', () => {
  it('wires #dash-undo-banner in Dashboard HTML and uses <button> elements for Dashboard row actions', () => {
    for (const htmlFile of ['pages/dashboard.html']) {
      const html = fs.readFileSync(path.resolve(htmlFile), 'utf8');
      assert.ok(html.includes('id="dash-undo-banner"'), `${htmlFile} must include #dash-undo-banner`);
    }
    const appSrc = fs.readFileSync(path.resolve('src/app.js'), 'utf8');
    assert.match(appSrc, /<button[^>]*data-open-course=/);
    assert.match(appSrc, /<button[^>]*data-delete-log=/);
    assert.match(appSrc, /<button[^>]*data-delete-resource=/);
    assert.ok(appSrc.includes('showUndoBanner'), 'app.js must provide undo restore for deleted dashboard logs/resources');
  });
});

describe('sliceRecentLogsForDashboard (#dashboard-logs-cap)', () => {
  it('sorts newest-first and caps rendered rows while reporting total and hidden counts', () => {
    const sample = Array.from({ length: 20 }, (_, i) => ({
      id: `log-${i + 1}`,
      courseName: 'Analisi 1',
      durationMinutes: 60,
      date: `2026-11-${String((i % 20) + 1).padStart(2, '0')}`,
      timestamp: i + 1,
    }));

    const res = sliceRecentLogsForDashboard(sample, 15);
    assert.equal(res.totalCount, 20);
    assert.equal(res.hiddenCount, 5);
    assert.equal(res.logs.length, 15);
    assert.equal(res.logs[0].date, '2026-11-20');
    assert.equal(res.logs[14].date, '2026-11-06');

    assert.deepEqual(sliceRecentLogsForDashboard([], 15), {
      logs: [],
      totalCount: 0,
      hiddenCount: 0,
    });
  });
});

describe('Dashboard URL query parameter sync (#dashboard-url-state)', () => {
  it('parses valid status & panel params and falls back safely for invalid values', () => {
    assert.deepEqual(parseDashboardQueryParams(''), {
      courseStatus: 'active',
      panel: 'resources',
    });
    assert.deepEqual(parseDashboardQueryParams('?status=completed&panel=notes'), {
      courseStatus: 'completed',
      panel: 'notes',
    });
    assert.deepEqual(parseDashboardQueryParams('?status=hacked&panel=unknown'), {
      courseStatus: 'active',
      panel: 'resources',
    });
  });

  it('builds clean URLs omitting default active/resources params while preserving unrelated params', () => {
    assert.equal(
      buildDashboardUrl('/pages/dashboard.html', '?foo=1&status=all&panel=notes', {
        courseStatus: 'active',
        panel: 'resources',
      }),
      '/pages/dashboard.html?foo=1'
    );
    assert.equal(
      buildDashboardUrl('/', '', {
        courseStatus: 'planned',
        panel: 'notes',
      }),
      '/?status=planned&panel=notes'
    );
  });
});

describe('Theme color-scheme & dark mode palette (#theme-dark-mode)', () => {
  it('resolves, toggles, and labels light/dark themes accurately', () => {
    assert.equal(THEME_STORAGE_KEY, 'unisphere_theme');
    assert.equal(normalizeThemePreference('dark'), 'dark');
    assert.equal(normalizeThemePreference('light'), 'light');
    assert.equal(normalizeThemePreference('sepia'), null);

    assert.equal(resolveEffectiveTheme(null, false), 'light');
    assert.equal(resolveEffectiveTheme(null, true), 'dark');
    assert.equal(resolveEffectiveTheme('light', true), 'light');
    assert.equal(resolveEffectiveTheme('dark', false), 'dark');

    assert.equal(getNextTheme('light'), 'dark');
    assert.equal(getNextTheme('dark'), 'light');

    assert.deepEqual(getThemeToggleDisplay('light'), {
      label: 'Dark Theme',
      ariaLabel: 'Switch to dark theme',
    });
    assert.deepEqual(getThemeToggleDisplay('dark'), {
      label: 'Light Theme',
      ariaLabel: 'Switch to light theme',
    });
  });

  it('declares color-scheme light dark, data-theme selectors, and prefers-color-scheme fallback in src/index.css', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
    assert.match(css, /color-scheme:\s*light dark/);
    assert.match(css, /html\[data-theme="dark"\]/);
    assert.match(css, /@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)/);
  });

  it('wires #btn-theme-toggle and boot theme script across all HTML pages', () => {
    for (const htmlFile of [
      'index.html',
      'pages/dashboard.html',
      'pages/login.html',
      'pages/courses.html',
      'pages/logs.html',
      'pages/assignments.html',
      'pages/squads.html',
      'pages/settings.html',
      'pages/settings-personalization.html',
      'pages/settings-general.html',
      'pages/privacy.html',
      'pages/terms.html',
    ]) {
      const html = fs.readFileSync(path.resolve(htmlFile), 'utf8');
      assert.ok(html.includes('id="btn-theme-toggle"'), `${htmlFile} must include #btn-theme-toggle`);
      assert.ok(html.includes('unisphere_theme'), `${htmlFile} must include pre-paint theme script`);
    }
  });

  it('provides dark-theme overrides for Squads summary, progress, status, and modal text/borders', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
    const darkSection = css.slice(css.indexOf('html[data-theme="dark"]'));
    for (const selector of [
      '.squad-summary-value-bold',
      '.squad-summary-sub',
      '.squad-progress-track',
      '.squad-progress-fill',
      '.squad-progress-meta',
      '.squad-sort-label',
      '.squad-unified-summary',
      '.squad-bottom-section',
      '.subsection-title',
      '.card-subtitle',
      '.next-session-attendees',
      '.status-live',
      '.status-online',
      '.status-offline',
      '.live-library-meta',
      '.live-library-submeta',
      '.course-info-label',
      '.course-info-value',
    ]) {
      assert.ok(
        darkSection.includes(selector),
        `Dark theme CSS must override ${selector}`
      );
    }
  });

  it('styles passed course status in green across light and dark themes and wires it in app.js', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
    const darkSection = css.slice(css.indexOf('html[data-theme="dark"]'));
    const appJs = fs.readFileSync(path.resolve('src/app.js'), 'utf8');

    assert.match(css, /\.course-status-passed\s*\{[\s\S]*?color:\s*#008000[\s\S]*?font-weight:\s*bold/);
    assert.ok(darkSection.includes('.course-status-passed'), 'Dark theme CSS must override .course-status-passed');
    assert.match(appJs, /function renderCourseStatusHtml/);
    assert.match(appJs, /course-status-passed/);
  });
});

describe('Settings multi-page sidepanel & personalization preferences', () => {
  it('normalizes spacing, font family, font size, and exposes extensible theme & storage keys', () => {
    assert.deepEqual(
      AVAILABLE_THEMES.map((t) => t.id),
      ['light', 'dark']
    );
    assert.equal(normalizeSpacingPreference('compact'), 'compact');
    assert.equal(normalizeSpacingPreference('large'), 'large');
    assert.equal(normalizeSpacingPreference('invalid'), 'default');

    assert.equal(normalizeFontFamilyPreference('serif'), 'serif');
    assert.equal(normalizeFontFamilyPreference('sans'), 'sans');
    assert.equal(normalizeFontFamilyPreference('mono'), 'mono');
    assert.equal(normalizeFontFamilyPreference('comic'), 'serif');

    assert.equal(normalizeFontSizePreference('small'), 'small');
    assert.equal(normalizeFontSizePreference('large'), 'large');
    assert.equal(normalizeFontSizePreference('huge'), 'default');

    assert.deepEqual(PERSONALIZATION_STORAGE_KEYS, [
      THEME_STORAGE_KEY,
      SPACING_STORAGE_KEY,
      FONT_FAMILY_STORAGE_KEY,
      FONT_SIZE_STORAGE_KEY,
    ]);
  });

  it('resolves and identifies all three settings routes accurately', () => {
    assert.equal(isSettingsRoute('settings'), true);
    assert.equal(isSettingsRoute('settings-personalization'), true);
    assert.equal(isSettingsRoute('settings-general'), true);
    assert.equal(isSettingsRoute('dashboard'), false);

    assert.equal(resolveSettingsRouteFromPath('/pages/settings.html', ''), 'settings');
    assert.equal(
      resolveSettingsRouteFromPath('/pages/settings-personalization.html', ''),
      'settings-personalization'
    );
    assert.equal(
      resolveSettingsRouteFromPath('/pages/settings-general.html', ''),
      'settings-general'
    );
    assert.equal(resolveSettingsRouteFromPath('/', '#settings-personalization'), 'settings-personalization');
    assert.equal(resolveSettingsRouteFromPath('/', '#settings-general'), 'settings-general');
    assert.equal(resolveSettingsRouteFromPath('/pages/dashboard.html', ''), null);
  });

  it('renders dedicated Account, Personalization, and General settings pages with sidepanel navigation and Vite inputs', () => {
    const viteConfig = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
    assert.ok(viteConfig.includes('pages/settings.html'));
    assert.ok(viteConfig.includes('pages/settings-personalization.html'));
    assert.ok(viteConfig.includes('pages/settings-general.html'));

    const accountHtml = fs.readFileSync(path.resolve('pages/settings.html'), 'utf8');
    const personalizationHtml = fs.readFileSync(path.resolve('pages/settings-personalization.html'), 'utf8');
    const generalHtml = fs.readFileSync(path.resolve('pages/settings-general.html'), 'utf8');

    for (const [html, dataPage, activeNav] of [
      [accountHtml, 'settings', 'data-nav="settings" class="settings-nav-link active" aria-current="page"'],
      [
        personalizationHtml,
        'settings-personalization',
        'data-nav="settings-personalization" class="settings-nav-link active" aria-current="page"',
      ],
      [
        generalHtml,
        'settings-general',
        'data-nav="settings-general" class="settings-nav-link active" aria-current="page"',
      ],
    ]) {
      assert.ok(html.includes(`data-page="${dataPage}"`), `Missing data-page="${dataPage}"`);
      assert.ok(html.includes('class="settings-layout"'), `${dataPage} must include .settings-layout`);
      assert.ok(html.includes('class="card settings-sidebar"'), `${dataPage} must include .settings-sidebar`);
      assert.ok(html.includes('data-nav="settings"'), `${dataPage} sidepanel must link to Account`);
      assert.ok(
        html.includes('data-nav="settings-personalization"'),
        `${dataPage} sidepanel must link to Personalization`
      );
      assert.ok(html.includes('data-nav="settings-general"'), `${dataPage} sidepanel must link to General`);
      assert.ok(html.includes(activeNav), `${dataPage} must mark its active sidepanel link`);
    }

    // Common accessibility & header quality across all 3 pages
    for (const [html, label] of [
      [accountHtml, 'settings'],
      [personalizationHtml, 'settings-personalization'],
      [generalHtml, 'settings-general'],
    ]) {
      assert.ok(html.includes('class="skip-link"'), `${label} must include .skip-link`);
      assert.ok(html.includes('class="site-brand"'), `${label} must use .site-brand link in header`);
      assert.ok(
        html.includes('id="sync-status" class="sync-status" role="status" aria-live="polite"'),
        `${label} must expose live status region on #sync-status`
      );
      assert.ok(html.includes('tabindex="-1"'), `${label} must set tabindex="-1" on #app-main`);
    }

    // Account page sections
    assert.ok(accountHtml.includes('id="form-settings-account"'));
    assert.ok(accountHtml.includes('id="settings-account-tbody"'));
    assert.ok(accountHtml.includes('id="settings-danger-zone"'));
    assert.ok(!accountHtml.includes('id="btn-sign-out"'), 'Duplicate #btn-sign-out should be removed');
    assert.ok(!accountHtml.includes('id="pref-theme-options"'));

    // Personalization page sections
    assert.ok(personalizationHtml.includes('id="settings-personalization-preview"'));
    assert.ok(personalizationHtml.includes('id="pref-theme-options"'));
    assert.ok(personalizationHtml.includes('data-pref-theme="light"'));
    assert.ok(personalizationHtml.includes('data-pref-theme="dark"'));
    assert.ok(personalizationHtml.includes('id="pref-spacing-options"'));
    assert.ok(personalizationHtml.includes('data-pref-spacing="compact"'));
    assert.ok(personalizationHtml.includes('data-pref-spacing="default"'));
    assert.ok(personalizationHtml.includes('data-pref-spacing="large"'));
    assert.ok(personalizationHtml.includes('id="pref-font-family-options"'));
    assert.ok(personalizationHtml.includes('data-pref-font-family="serif"'));
    assert.ok(personalizationHtml.includes('data-pref-font-family="sans"'));
    assert.ok(personalizationHtml.includes('data-pref-font-family="mono"'));
    assert.ok(personalizationHtml.includes('id="pref-font-size-options"'));
    assert.ok(personalizationHtml.includes('data-pref-font-size="small"'));
    assert.ok(personalizationHtml.includes('data-pref-font-size="default"'));
    assert.ok(personalizationHtml.includes('data-pref-font-size="large"'));

    // General page sections
    assert.ok(generalHtml.includes('id="form-settings-general"'));
    assert.ok(generalHtml.includes('id="set-country"'));
    assert.ok(generalHtml.includes('id="btn-export-json"'));
    assert.ok(generalHtml.includes('<button type="button" id="btn-import-json">Import JSON Backup</button>'));
    assert.ok(
      generalHtml.includes('id="input-import-json" accept=".json" class="sr-only"'),
      'Import file input must not use hidden (display:none)'
    );
    assert.match(generalHtml, /class="card danger-zone-card"[\s\S]*id="btn-reset-data"/);
  });

  it('applies pre-paint personalization attributes across workspace HTML pages and defines CSS overrides', () => {
    for (const htmlFile of [
      'pages/dashboard.html',
      'pages/login.html',
      'pages/courses.html',
      'pages/logs.html',
      'pages/assignments.html',
      'pages/squads.html',
      'pages/settings.html',
      'pages/settings-personalization.html',
      'pages/settings-general.html',
    ]) {
      const html = fs.readFileSync(path.resolve(htmlFile), 'utf8');
      assert.ok(html.includes('unisphere_spacing'), `${htmlFile} must boot spacing preference`);
      assert.ok(html.includes('unisphere_font_family'), `${htmlFile} must boot font family preference`);
      assert.ok(html.includes('unisphere_font_size'), `${htmlFile} must boot font size preference`);
    }

    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
    const darkSection = css.slice(css.indexOf('html[data-theme="dark"]'));
    for (const selector of [
      '.settings-layout',
      '.settings-sidebar',
      '.settings-nav-link',
      '.personalization-option-btn',
      'html[data-spacing="compact"]',
      'html[data-spacing="large"]',
      'html[data-font-family="sans"]',
      'html[data-font-family="mono"]',
      'html[data-font-size="small"]',
      'html[data-font-size="large"]',
      '@media (max-width: 720px), (pointer: coarse)',
    ]) {
      assert.ok(css.includes(selector), `src/index.css must define ${selector}`);
    }
    assert.ok(
      !css.includes('box-shadow: inset 0 0 0 1px #3B77BC') &&
        !css.includes('box-shadow: inset 0 0 0 1px #5592d6'),
      'Active personalization buttons should use outline rather than inset colored box-shadow'
    );

    for (const darkSelector of [
      '.settings-nav-link',
      '.settings-nav-link.active',
      'button.personalization-option-btn',
      'button.personalization-option-btn.active',
    ]) {
      assert.ok(darkSection.includes(darkSelector), `Dark theme CSS must override ${darkSelector}`);
    }
  });
});
