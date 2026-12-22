import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import calendarFeedHandler from './api/calendar/feed.js';
import calendarIcsFetchHandler from './api/calendar/ics-fetch.js';
import googleCalendarOAuthHandler from './api/calendar/google/oauth.js';
import googleCalendarCallbackHandler from './api/calendar/google/callback.js';
import moodleSyncHandler from './api/moodle/sync.js';
import verifyCaptchaHandler from './api/auth/verify-captcha.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BLOCKED_PATH_PATTERNS = [
  /^\/\.(env|git|vercel|aistudio|DS_Store)/i,
  /^\/(firestore\.rules|server\.ts|server\.js|package\.json|bun\.lock|tsconfig\.json|vercel\.json|vite\.config\.ts|components\.json|metadata\.json)/i,
  /^\/firebase-(blueprint|applet-config).*\.json$/i,
];

const CANONICAL_BASE_URL = 'https://www.unispherelife.me';

const CLEAN_ROUTE_REDIRECTS: Record<string, string> = {
  '/login': '/pages/login.html',
  '/pages/login': '/pages/login.html',
  '/privacy': '/pages/privacy.html',
  '/pages/privacy': '/pages/privacy.html',
  '/terms': '/pages/terms.html',
  '/pages/terms': '/pages/terms.html',
  '/dashboard': '/pages/dashboard.html',
  '/pages/dashboard': '/pages/dashboard.html',
  '/courses': '/pages/courses.html',
  '/pages/courses': '/pages/courses.html',
  '/logs': '/pages/logs.html',
  '/pages/logs': '/pages/logs.html',
  '/assignments': '/pages/assignments.html',
  '/pages/assignments': '/pages/assignments.html',
  '/squads': '/pages/squads.html',
  '/pages/squads': '/pages/squads.html',
  '/settings': '/pages/settings.html',
  '/pages/settings': '/pages/settings.html',
};

const CANONICAL_LINK_MAP: Record<string, string> = {
  '/': `${CANONICAL_BASE_URL}/`,
  '/index.html': `${CANONICAL_BASE_URL}/`,
  '/pages/login.html': `${CANONICAL_BASE_URL}/pages/login.html`,
  '/pages/privacy.html': `${CANONICAL_BASE_URL}/pages/privacy.html`,
  '/pages/terms.html': `${CANONICAL_BASE_URL}/pages/terms.html`,
};

const NOINDEX_PATHS = new Set([
  '/pages/dashboard.html',
  '/pages/courses.html',
  '/pages/logs.html',
  '/pages/assignments.html',
  '/pages/squads.html',
  '/pages/settings.html',
]);

function isBlockedPath(reqPath: string): boolean {
  let normalized: string;
  try {
    normalized = decodeURIComponent(String(reqPath || '')).replace(/\\/g, '/');
  } catch {
    return true;
  }
  if (normalized.includes('..')) return true;
  return BLOCKED_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  let port = process.env.PORT ? parseInt(process.env.PORT) : 3000;
  const portArgIndex = process.argv.indexOf('--port');
  if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
    const p = parseInt(process.argv[portArgIndex + 1]);
    if (!isNaN(p)) port = p;
  }

  // Global Security Headers & Sensitive File Access Guard
  app.use((req, res, next) => {
    const isProd = process.env.NODE_ENV === 'production';
    const scriptSrc = isProd
      ? "script-src 'self' 'sha256-i0yDRA9hb5wValr6Sot0mR3718XKZLRmQrc+l/cSJEA=' 'sha256-Qy0Sr96/cy4CCv2tlXagU85gq5ViIDTUGiigwc3jSv8=' https://www.gstatic.com https://apis.google.com https://va.vercel-scripts.com https://challenges.cloudflare.com"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.gstatic.com https://apis.google.com https://va.vercel-scripts.com https://challenges.cloudflare.com";
    const cspDirectives = [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: https: blob:",
      "media-src 'self'",
      "connect-src 'self' ws: wss: https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://github.com https://challenges.cloudflare.com",
      "frame-ancestors 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');

    res.setHeader('Content-Security-Policy', cspDirectives);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (isBlockedPath(req.path)) {
      return res.status(404).json({ error: 'Not found' });
    }

    const redirectTarget = CLEAN_ROUTE_REDIRECTS[req.path];
    if (redirectTarget) {
      const qsIndex = req.originalUrl.indexOf('?');
      const qs = qsIndex !== -1 ? req.originalUrl.slice(qsIndex) : '';
      return res.redirect(308, `${redirectTarget}${qs}`);
    }

    const canonicalUrl = CANONICAL_LINK_MAP[req.path];
    if (canonicalUrl) {
      res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    } else if (NOINDEX_PATHS.has(req.path)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }

    next();
  });

  // Local dev parity for Vercel Serverless /api/* endpoints
  app.get('/api/calendar/feed', (req, res) => {
    void calendarFeedHandler(
      { method: req.method, query: req.query as Record<string, string> },
      res
    );
  });
  app.post('/api/calendar/ics-fetch', (req, res) => {
    void calendarIcsFetchHandler({ method: req.method, headers: req.headers, body: req.body }, res);
  });
  app.post('/api/calendar/google/oauth', (req, res) => {
    void googleCalendarOAuthHandler({ method: req.method, headers: req.headers, body: req.body }, res);
  });
  app.get('/api/calendar/google/callback', (req, res) => {
    void googleCalendarCallbackHandler(
      {
        method: req.method,
        headers: req.headers,
        query: req.query as Record<string, string | string[] | undefined>,
      },
      res
    );
  });
  app.post('/api/moodle/sync', (req, res) => {
    void moodleSyncHandler({ method: req.method, headers: req.headers, body: req.body }, res);
  });
  app.post('/api/auth/verify-captcha', (req, res) => {
    void verifyCaptchaHandler({ method: req.method, headers: req.headers, body: req.body }, res);
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(
      express.static(path.join(__dirname, 'dist'), {
        dotfiles: 'deny',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            const normalizedPath = filePath.replace(/\\/g, '/');
            if (
              normalizedPath.includes('/media/') ||
              normalizedPath.endsWith('/robots.txt') ||
              normalizedPath.endsWith('/sitemap.xml')
            ) {
              res.setHeader('Cache-Control', 'public, max-age=86400');
            }
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(404).sendFile(path.join(__dirname, 'dist', '404.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const listenHost = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(port, listenHost, () => {
    console.log(`UniSphere server active on http://${listenHost}:${port}`);
  });
}

startServer();
