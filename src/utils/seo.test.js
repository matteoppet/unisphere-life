import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveIntroHomeHref } from './introRouting.js';

const repoRoot = path.resolve(import.meta.dirname || '.', '../..');
const BASE_URL = 'https://www.unispherelife.me';

const PUBLIC_PAGES = [
  { file: 'index.html', url: `${BASE_URL}/` },
  { file: 'pages/login.html', url: `${BASE_URL}/pages/login.html` },
  { file: 'pages/privacy.html', url: `${BASE_URL}/pages/privacy.html` },
  { file: 'pages/terms.html', url: `${BASE_URL}/pages/terms.html` },
];

const PRIVATE_PAGES = [
  'pages/dashboard.html',
  'pages/courses.html',
  'pages/logs.html',
  'pages/assignments.html',
  'pages/squads.html',
  'pages/settings.html',
];

describe('SEO, Sitemap, Robots & Structured Data', () => {
  it('ships public/sitemap.xml with only the 4 public canonical URLs', () => {
    const sitemapPath = path.join(repoRoot, 'public/sitemap.xml');
    assert.equal(fs.existsSync(sitemapPath), true, 'public/sitemap.xml must exist');

    const xml = fs.readFileSync(sitemapPath, 'utf8');
    assert.ok(xml.includes('http://www.sitemaps.org/schemas/sitemap/0.9'));

    for (const page of PUBLIC_PAGES) {
      assert.ok(
        xml.includes(`<loc>${page.url}</loc>`),
        `sitemap.xml must include <loc>${page.url}</loc>`
      );
    }

    for (const privatePage of PRIVATE_PAGES) {
      assert.equal(
        xml.includes(privatePage),
        false,
        `sitemap.xml must exclude auth-gated ${privatePage}`
      );
    }
  });

  it('declares Allow: / and Sitemap URL in public/robots.txt', () => {
    const robots = fs.readFileSync(path.join(repoRoot, 'public/robots.txt'), 'utf8');
    assert.match(robots, /User-agent:\s*\*/);
    assert.match(robots, /Allow:\s*\//);
    assert.ok(
      robots.includes(`Sitemap: ${BASE_URL}/sitemap.xml`),
      'robots.txt must reference the canonical sitemap.xml URL'
    );
  });

  it('configures /sitemap.xml caching and XML content-type in vercel.json and server.ts', () => {
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
    const sitemapRule = vercelCfg.headers.find((h) => h.source === '/sitemap.xml');
    assert.ok(sitemapRule, 'vercel.json must configure headers for /sitemap.xml');

    const cacheHeader = sitemapRule.headers.find((h) => h.key === 'Cache-Control')?.value || '';
    const contentType = sitemapRule.headers.find((h) => h.key === 'Content-Type')?.value || '';
    assert.ok(cacheHeader.includes('public, max-age=86400'));
    assert.ok(contentType.includes('application/xml'));

    const serverTs = fs.readFileSync(path.join(repoRoot, 'server.ts'), 'utf8');
    assert.ok(serverTs.includes('/sitemap.xml'), 'server.ts must cache /sitemap.xml');
  });

  it('configures canonical, robots, Open Graph, Twitter, and valid JSON-LD in index.html without referencing Firebase', () => {
    const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

    assert.equal(/firebase/i.test(html), false, 'index.html must not reference Firebase');
    assert.ok(html.includes('<meta name="robots" content="index, follow" />'));
    assert.ok(html.includes(`<link rel="canonical" href="${BASE_URL}/" />`));
    const ogPreviewPath = path.join(repoRoot, 'public/media/og-preview.jpg');
    assert.equal(fs.existsSync(ogPreviewPath), true, 'public/media/og-preview.jpg must exist');
    assert.ok(fs.statSync(ogPreviewPath).size > 5_000, 'og-preview.jpg must be non-empty');

    assert.match(html, /<meta\s+[^>]*property="og:title"/);
    assert.match(html, /<meta\s+[^>]*property="og:description"/);
    assert.ok(html.includes(`<meta property="og:image" content="${BASE_URL}/media/og-preview.jpg" />`));
    assert.ok(html.includes('<meta property="og:image:width" content="1024" />'));
    assert.ok(html.includes('<meta property="og:image:height" content="512" />'));
    assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image" />'));
    assert.ok(html.includes(`<meta name="twitter:image" content="${BASE_URL}/media/og-preview.jpg" />`));

    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, 'index.html must contain a JSON-LD script');

    const ldJson = JSON.parse(ldMatch[1]);
    const types = (ldJson['@graph'] || []).map((item) => item['@type']);
    for (const expectedType of ['WebSite', 'Organization', 'SoftwareApplication', 'VideoObject', 'FAQPage']) {
      assert.ok(types.includes(expectedType), `JSON-LD @graph must include ${expectedType}`);
    }

    const video = ldJson['@graph'].find((item) => item['@type'] === 'VideoObject');
    assert.match(
      video.uploadDate,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/,
      'VideoObject.uploadDate must be a full ISO 8601 datetime with time and timezone'
    );
    assert.equal(Number.isNaN(Date.parse(video.uploadDate)), false, 'VideoObject.uploadDate must be a valid datetime');

    const faq = ldJson['@graph'].find((item) => item['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, 6, 'FAQPage schema must cover all 6 visible FAQ questions');
    const visibleFaqCount = (html.match(/<details\s+class="faq-item"/g) || []).length;
    assert.equal(
      visibleFaqCount,
      faq.mainEntity.length,
      'FAQPage schema count must match visible FAQ items'
    );
  });

  it('sets matching canonical and og:url tags on secondary public pages', () => {
    for (const page of PUBLIC_PAGES.slice(1)) {
      const html = fs.readFileSync(path.join(repoRoot, page.file), 'utf8');
      assert.ok(
        html.includes('<meta name="robots" content="index, follow" />'),
        `${page.file} must allow indexing`
      );
      assert.ok(
        html.includes(`<link rel="canonical" href="${page.url}" />`),
        `${page.file} must declare canonical ${page.url}`
      );
      assert.ok(
        html.includes(`<meta property="og:url" content="${page.url}" />`),
        `${page.file} must declare og:url ${page.url}`
      );
      assert.ok(
        html.includes(`<meta property="og:image" content="${BASE_URL}/media/og-preview.jpg" />`),
        `${page.file} must declare og:image ${BASE_URL}/media/og-preview.jpg`
      );
      assert.ok(
        html.includes('<meta property="og:image:width" content="1024" />') &&
          html.includes('<meta property="og:image:height" content="512" />'),
        `${page.file} must declare og:image dimensions 1024x512`
      );
      assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image" />'));
      assert.ok(
        html.includes(`<meta name="twitter:image" content="${BASE_URL}/media/og-preview.jpg" />`),
        `${page.file} must declare twitter:image ${BASE_URL}/media/og-preview.jpg`
      );
    }
  });

  it('marks all 6 auth-gated workspace pages as noindex, nofollow', () => {
    for (const privatePage of PRIVATE_PAGES) {
      const html = fs.readFileSync(path.join(repoRoot, privatePage), 'utf8');
      assert.ok(
        html.includes('<meta name="robots" content="noindex, nofollow" />'),
        `${privatePage} must include noindex, nofollow`
      );
    }
  });

  it('includes description and start_url in public/site.webmanifest', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'public/site.webmanifest'), 'utf8')
    );
    assert.equal(manifest.start_url, '/');
    assert.ok(typeof manifest.description === 'string' && manifest.description.length > 10);
  });

  it('wires @vercel/analytics for Vite/React/HTML entrypoints and discloses it in privacy.html', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    assert.ok(pkg.dependencies['@vercel/analytics'], 'package.json must depend on @vercel/analytics');

    for (const tsxEntry of ['src/login-main.tsx', 'src/react-main.tsx']) {
      const src = fs.readFileSync(path.join(repoRoot, tsxEntry), 'utf8');
      assert.ok(
        src.includes('@vercel/analytics/react'),
        `${tsxEntry} must import from @vercel/analytics/react`
      );
      assert.equal(
        src.includes('@vercel/analytics/next'),
        false,
        `${tsxEntry} must not import @vercel/analytics/next in a Vite app`
      );
    }

    const introJs = fs.readFileSync(path.join(repoRoot, 'src/intro.js'), 'utf8');
    assert.ok(
      introJs.includes("from '@vercel/analytics'") && introJs.includes('inject'),
      'src/intro.js must inject @vercel/analytics for static HTML pages'
    );

    const privacyHtml = fs.readFileSync(path.join(repoRoot, 'pages/privacy.html'), 'utf8');
    assert.ok(privacyHtml.includes('Vercel Web Analytics'));
    assert.ok(privacyHtml.includes('zero tracking cookies'));
  });

  it('resolveIntroHomeHref points guests to canonical / and signed-in users to /?intro=1', () => {
    assert.equal(resolveIntroHomeHref(''), '/');
    assert.equal(resolveIntroHomeHref('   '), '/');
    assert.equal(resolveIntroHomeHref(null), '/');
    assert.equal(resolveIntroHomeHref(undefined), '/');
    assert.equal(resolveIntroHomeHref('student@uni.it'), '/?intro=1');
  });

  it('removes hardcoded href="/?intro=1" from public pages and AuthPage while hydrating data-intro-home-link', () => {
    for (const file of ['index.html', 'pages/privacy.html', 'pages/terms.html']) {
      const html = fs.readFileSync(path.join(repoRoot, file), 'utf8');
      assert.equal(
        html.includes('href="/?intro=1"'),
        false,
        `${file} must not hardcode duplicate href="/?intro=1"`
      );
      assert.ok(
        html.includes('data-intro-home-link'),
        `${file} must mark home/overview links with data-intro-home-link`
      );
    }

    const authPage = fs.readFileSync(path.join(repoRoot, 'src/pages/AuthPage.tsx'), 'utf8');
    assert.equal(
      authPage.includes('href="/?intro=1"'),
      false,
      'src/pages/AuthPage.tsx must not hardcode duplicate href="/?intro=1"'
    );
    assert.ok(
      authPage.includes('resolveIntroHomeHref'),
      'src/pages/AuthPage.tsx must compute overview href via resolveIntroHomeHref'
    );

    const introJs = fs.readFileSync(path.join(repoRoot, 'src/intro.js'), 'utf8');
    assert.ok(
      introJs.includes('resolveIntroHomeHref') && introJs.includes('data-intro-home-link'),
      'src/intro.js must hydrate [data-intro-home-link] via resolveIntroHomeHref'
    );
  });

  it('configures vercel.json with trailingSlash: false, no catch-all rewrite, permanent clean redirects, HTTP canonical Link headers, and X-Robots-Tag noindex', () => {
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));

    assert.equal(vercelCfg.trailingSlash, false, 'vercel.json must enforce trailingSlash: false');
    assert.equal(vercelCfg.cleanUrls, undefined, 'vercel.json must not enable cleanUrls when canonical URLs end in .html');
    assert.equal(vercelCfg.rewrites, undefined, 'vercel.json must not include a catch-all SPA rewrite to /index.html');

    const redirects = vercelCfg.redirects || [];
    const indexRedirect = redirects.find((r) => r.source === '/index.html');
    assert.equal(indexRedirect, undefined, 'vercel.json must not manually redirect /index.html -> / (prevents redirect loops)');

    const expectedAliases = [
      ['/login', '/pages/login.html'],
      ['/pages/login', '/pages/login.html'],
      ['/privacy', '/pages/privacy.html'],
      ['/pages/privacy', '/pages/privacy.html'],
      ['/terms', '/pages/terms.html'],
      ['/pages/terms', '/pages/terms.html'],
      ['/dashboard', '/pages/dashboard.html'],
      ['/pages/dashboard', '/pages/dashboard.html'],
      ['/courses', '/pages/courses.html'],
      ['/pages/courses', '/pages/courses.html'],
      ['/logs', '/pages/logs.html'],
      ['/pages/logs', '/pages/logs.html'],
      ['/assignments', '/pages/assignments.html'],
      ['/pages/assignments', '/pages/assignments.html'],
      ['/squads', '/pages/squads.html'],
      ['/pages/squads', '/pages/squads.html'],
      ['/settings', '/pages/settings.html'],
      ['/pages/settings', '/pages/settings.html'],
    ];
    for (const [source, destination] of expectedAliases) {
      const rule = redirects.find((r) => r.source === source && r.destination === destination);
      assert.ok(rule, `vercel.json must permanently redirect ${source} -> ${destination}`);
      assert.equal(rule.permanent, true, `redirect ${source} -> ${destination} must be permanent`);
    }

    const expectedCanonicalHeaders = [
      ['/', `${BASE_URL}/`],
      ['/index.html', `${BASE_URL}/`],
      ['/pages/login.html', `${BASE_URL}/pages/login.html`],
      ['/pages/privacy.html', `${BASE_URL}/pages/privacy.html`],
      ['/pages/terms.html', `${BASE_URL}/pages/terms.html`],
    ];
    for (const [source, canonicalUrl] of expectedCanonicalHeaders) {
      const entry = vercelCfg.headers.find((h) => h.source === source);
      assert.ok(entry, `vercel.json must configure headers for ${source}`);
      const linkHeader = entry.headers.find((h) => h.key === 'Link')?.value || '';
      assert.equal(linkHeader, `<${canonicalUrl}>; rel="canonical"`);
    }

    for (const privatePage of PRIVATE_PAGES) {
      const source = `/${privatePage}`;
      const entry = vercelCfg.headers.find((h) => h.source === source);
      assert.ok(entry, `vercel.json must configure X-Robots-Tag header for ${source}`);
      const robotsHeader = entry.headers.find((h) => h.key === 'X-Robots-Tag')?.value || '';
      assert.equal(robotsHeader, 'noindex, nofollow');
    }
  });

  it('ships a noindex public/404.html linking back to / and configures server.ts to serve 404 + canonical/noindex headers', () => {
    const notFoundPath = path.join(repoRoot, 'public/404.html');
    assert.equal(fs.existsSync(notFoundPath), true, 'public/404.html must exist');
    const notFoundHtml = fs.readFileSync(notFoundPath, 'utf8');
    assert.ok(notFoundHtml.includes('<meta name="robots" content="noindex, nofollow" />'));
    assert.ok(notFoundHtml.includes('href="/"'));

    const serverTs = fs.readFileSync(path.join(repoRoot, 'server.ts'), 'utf8');
    assert.ok(serverTs.includes('rel="canonical"'), 'server.ts must send HTTP Link canonical headers');
    assert.ok(serverTs.includes('X-Robots-Tag'), 'server.ts must send X-Robots-Tag headers');
    assert.ok(serverTs.includes("res.status(404).sendFile(path.join(__dirname, 'dist', '404.html'))"), 'server.ts must return 404.html with HTTP 404 for unknown routes');
    assert.equal(
      serverTs.includes("res.sendFile(path.join(__dirname, 'dist', 'index.html'))"),
      false,
      'server.ts must not fall back unknown routes to index.html'
    );
  });

  it('uses a regular hyphen (-) instead of an em dash (—) in <title>, og:title, and twitter:title across public pages and 404.html', () => {
    for (const file of [...PUBLIC_PAGES.map((p) => p.file), 'public/404.html']) {
      const html = fs.readFileSync(path.join(repoRoot, file), 'utf8');
      const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/);
      assert.ok(titleMatch, `${file} must have a <title> tag`);
      assert.equal(titleMatch[1].includes('—'), false, `${file} <title> must not contain an em dash`);
      assert.ok(titleMatch[1].includes(' - '), `${file} <title> must use " - " separator`);

      for (const metaKey of ['og:title', 'twitter:title']) {
        const metaRegex = new RegExp(`<meta\\s+[^>]*(?:property|name)="${metaKey}"[^>]*content="([^"]*)"`, 's');
        const metaMatch = html.match(metaRegex);
        if (file !== 'public/404.html') {
          assert.ok(metaMatch, `${file} must have ${metaKey}`);
          assert.equal(metaMatch[1].includes('—'), false, `${file} ${metaKey} must not contain an em dash`);
          assert.ok(metaMatch[1].includes(' - '), `${file} ${metaKey} must use " - " separator`);
        }
      }
    }
  });

  it('declares full Search-compatible favicon links, sized favicon.svg, ImageObject logo, and clean static asset headers', () => {
    for (const page of PUBLIC_PAGES) {
      const html = fs.readFileSync(path.join(repoRoot, page.file), 'utf8');
      for (const expected of [
        '<link rel="icon" href="/favicon.ico?v=2" sizes="any" />',
        '<link rel="shortcut icon" href="/favicon.ico?v=2" />',
        '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png?v=2" />',
        '<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png?v=2" />',
        '<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png?v=2" />',
        '<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2" />',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2" />',
      ]) {
        assert.ok(html.includes(expected), `${page.file} must include ${expected}`);
      }
    }

    const svg = fs.readFileSync(path.join(repoRoot, 'public/favicon.svg'), 'utf8');
    assert.ok(svg.includes('width="48"') && svg.includes('height="48"'), 'public/favicon.svg must set width="48" and height="48"');

    const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    const ldMatch = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const ldJson = JSON.parse(ldMatch[1]);
    const webSite = ldJson['@graph'].find((item) => item['@type'] === 'WebSite');
    assert.ok(Array.isArray(webSite.alternateName) && webSite.alternateName.includes('unispherelife.me'));

    const org = ldJson['@graph'].find((item) => item['@type'] === 'Organization');
    assert.equal(org.logo['@type'], 'ImageObject');
    assert.equal(org.logo.url, `${BASE_URL}/favicon-512x512.png`);
    assert.equal(org.logo.width, 512);
    assert.equal(org.logo.height, 512);

    const vercelCfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
    const globalHeaders = vercelCfg.headers.find((h) => h.source === '/(.*)')?.headers || [];
    assert.equal(globalHeaders.some((h) => h.key === 'Pragma' || h.key === 'Expires'), false, 'vercel.json global /(.*) rule must not emit Pragma or Expires onto cached static assets');
  });
});
