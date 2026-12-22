import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

describe('Homepage trust fixes (matteoppet/unisphere-life#6)', () => {
  it('names Matteo Petrini as data controller, maintainer, and footer creator', () => {
    const privacyHtml = readRepoFile('pages/privacy.html');
    assert.ok(privacyHtml.includes('<strong>Data Controller:</strong> Matteo Petrini'));
    assert.ok(privacyHtml.includes('Last updated: 22 December 2026'));
    assert.ok(privacyHtml.includes('Built by Matteo Petrini'));
    assert.equal(privacyHtml.includes('UniSphere Project Maintainer'), false);

    const termsHtml = readRepoFile('pages/terms.html');
    assert.ok(termsHtml.includes('<strong>Maintainer &amp; DSA Point of Contact:</strong> Matteo Petrini'));
    assert.ok(termsHtml.includes('Last updated: 22 December 2026'));
    assert.ok(termsHtml.includes('Built by Matteo Petrini'));
    assert.equal(termsHtml.includes('UniSphere Project Maintainer'), false);

    const indexHtml = readRepoFile('index.html');
    assert.ok(indexHtml.includes('Built by Matteo Petrini'));
  });

  it('aligns open-source badge, FAQ, and footer copy with full MIT Open Source', () => {
    const landing = readRepoFile('src/pages/LandingPage.tsx');
    assert.ok(landing.includes('MIT Open Source · €0 Forever'));
    assert.equal(landing.includes('[ OPEN SOURCE ACADEMIC CONSOLE ]'), false);
    assert.ok(landing.includes('Full codebase open source on GitHub'));

    for (const file of ['index.html', 'pages/privacy.html', 'pages/terms.html']) {
      const html = readRepoFile(file);
      assert.ok(html.includes('MIT Open Source'), `${file} must state MIT Open Source`);
      assert.equal(html.includes('Open-source UI (MIT)'), false, `${file} must reflect full MIT open source`);
    }

    const indexHtml = readRepoFile('index.html');
    assert.ok(indexHtml.includes('full codebase'));
    assert.ok(indexHtml.includes('Only live deployment secrets and user data stay private.'));
  });

  it('ships real static feature card screenshots and updated hero poster without autoplay', () => {
    const mediaFiles = [
      'public/media/preview-dashboard.png',
      'public/media/preview-courses.png',
      'public/media/preview-exams.png',
      'public/media/intro-poster.jpg',
    ];
    for (const relPath of mediaFiles) {
      const fullPath = path.join(repoRoot, relPath);
      assert.equal(fs.existsSync(fullPath), true, `${relPath} must exist`);
      assert.ok(fs.statSync(fullPath).size > 10_000, `${relPath} must be larger than 10KB`);
    }

    const landing = readRepoFile('src/pages/LandingPage.tsx');
    for (const src of [
      '/media/preview-dashboard.png',
      '/media/preview-courses.png',
      '/media/preview-exams.png',
      '/media/intro-poster.jpg',
    ]) {
      assert.ok(landing.includes(src), `LandingPage.tsx must reference ${src}`);
    }

    for (const src of [
      '/media/preview-dashboard.png',
      '/media/preview-courses.png',
      '/media/preview-exams.png',
    ]) {
      const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const imgMatch = landing.match(new RegExp(`<img[\\s\\S]*?src="${escaped}(?:\\?v=[^"]+)?"[\\s\\S]*?/>`));
      assert.ok(imgMatch, `LandingPage.tsx must render an <img> for ${src}`);
      assert.match(imgMatch[0], /alt="[^"]{10,}"/, `${src} image must have descriptive alt text`);
      assert.ok(imgMatch[0].includes('loading="lazy"'), `${src} image must use loading="lazy"`);
    }

    const videoMatch = landing.match(/<video[\s\S]*?id="intro-video"[\s\S]*?>/);
    assert.ok(videoMatch, 'LandingPage.tsx must render #intro-video');
    assert.equal(/autoPlay/i.test(videoMatch[0]), false, '#intro-video must not autoplay');
  });

  it('uses plain student-facing headlines and Features navigation with matching anchor', () => {
    const landing = readRepoFile('src/pages/LandingPage.tsx');
    assert.ok(landing.includes('Track courses, exams, and'));
    assert.ok(landing.includes('study sessions.'));
    assert.ok(landing.includes('Everything for your semester.'));
    assert.ok(landing.includes('href="#features"'));
    assert.ok(landing.includes('id="features"'));
    assert.match(landing, />\s*Features\s*</);

    for (const forbidden of ['Ship your semester', 'Control plane', 'CONTROL PLANE', 'committed.']) {
      assert.equal(landing.includes(forbidden), false, `LandingPage.tsx must not contain "${forbidden}"`);
    }

    for (const file of ['index.html', 'src/components/ui/UniSphereLogo.tsx', 'public/site.webmanifest']) {
      const content = readRepoFile(file);
      assert.equal(content.includes('committed.'), false, `${file} must not contain "committed."`);
    }
  });
});
