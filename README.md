<div align="center">
  <img src="public/favicon.svg" width="52" height="52" alt="UniSphere Life" />
  <h1>UniSphere Life</h1>
  <p>
    <strong>Track courses, exams, and study sessions.</strong>
  </p>
  <p>
    A calm, engineering-console academic workspace built by students, for students.<br />
    <strong>100% free, no paywalls, no ad trackers.</strong>
  </p>
  <p>
    <a href="https://www.unispherelife.me">Live Website</a>
    ·
    <a href="https://github.com/matteoppet/unisphere-life/issues/new?labels=bug&template=bug-report.md">Report a Bug</a>
    ·
    <a href="https://github.com/matteoppet/unisphere-life/issues/new?labels=enhancement">Request a Feature</a>
    ·
    <a href="mailto:support@unispherelife.me">Support</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase" />
    <img src="https://img.shields.io/badge/Vercel-Serverless-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
    <img src="https://img.shields.io/badge/License-MIT-1A7F37?style=flat-square" alt="MIT License" />
  </p>
</div>

<!-- Tip: GitHub strips raw <video> tags in READMEs. To embed GitHub's native inline video player, open README.md in GitHub's web editor and drag-and-drop public/media/intro.mp4 to replace this linked preview block. -->
<div align="center">
  <a href="https://www.unispherelife.me/media/intro.mp4">
    <img src=".github/social-preview.png" width="760" alt="UniSphere: click to watch the 23-second walkthrough video" />
  </a>
  <p>
    ▶ <strong>23-second walkthrough</strong>: click the preview to watch with sound (or view it on <a href="https://www.unispherelife.me/?intro=1">unispherelife.me</a>)
  </p>
</div>

---

## Everything you need for the semester. Nothing extra.

Track your degree on your own in calm silence, or open **Squads** whenever you want to study alongside friends.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Calendar &amp; Moodle Sync</h3>
      <p>
        Connect <strong>Google Calendar</strong> for two-way dedicated calendar sync, subscribe in <strong>Apple Calendar</strong> with a live <code>webcal://</code> feed, and import <strong>Moodle</strong> courses and deadlines via API token or SSO <code>.ics</code>.
      </p>
    </td>
    <td width="50%" valign="top">
      <h3>Courses &amp; Credits</h3>
      <p>
        Organize active, completed, and archived courses with year/semester terms, weekly schedule slots, program length, and country-adapted grading scales (Italy 0-30/CFU, US/CA 4.0 GPA, UK %, Germany, France, Spain, Netherlands, Switzerland, Australia, or a custom scale builder).
      </p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Exams &amp; Deadlines</h3>
      <p>
        Track upcoming written, oral, lab, and split midterm exams with automatic countdown highlights and preparation statuses (<code>Not started</code>, <code>Reviewing</code>, <code>Ready</code>) as exam day approaches.
      </p>
    </td>
    <td width="50%" valign="top">
      <h3>Session Logs &amp; 52-Week Study Graph</h3>
      <p>
        Run a live study timer or log focused blocks manually, and inspect your rhythm across <strong>Day</strong>, <strong>Week</strong>, <strong>Month</strong>, and a GitHub-green <strong>52-week Year</strong> study graph without noisy dashboards.
      </p>
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <h3>Squads &amp; Friends (Strictly Optional)</h3>
      <p>
        Create invite-only study groups with shared weekly goals, live study check-ins, and friends. Everything social lives strictly inside the <strong>Squad</strong> tab. If you study solo, your workspace stays completely distraction-free.
      </p>
    </td>
  </tr>
</table>

## Design &amp; UX

UniSphere uses a flat, high-contrast engineering console layout inspired by [DESIGN.md](./DESIGN.md) and matched to the 9×9 contribution-grid cap logo:

- **Themes:** Matte charcoal Dark mode (`#36353a` canvas, `#3f3e45` raised panels, `#2b2a30` input wells), cool paper white Light mode (`#fcfbfc`), and the warm `Her` theme.
- **Accents &amp; texture:** GitHub contribution-green highlights (`#006d32`, `#26a641`, `#39d353`, `#9be9a8`) paired with halftone green pixel-dither frames and staircase edge mosaics.
- **Strict geometry:** Square `0px` panels divided by crisp `1px` hairlines, `4px` buttons and form fields, and a `3px` active sidebar indicator.
- **Self-hosted typography:** Bundled **Inter Variable** (weights `580`/`660` for headings) and **JetBrains Mono** (tabular numerals and schedule timestamps) with zero external Google Fonts requests.

**Also included:** Command Palette (`Ctrl/Cmd + K`), quick school portal bookmarks, offline-resilient Firestore sync, and full JSON/CSV/ICS data export.

---

## Questions, answered plainly

<details>
  <summary><strong>Is UniSphere really free?</strong></summary>
  <p>
    Yes. UniSphere is 100% free for students, with no paid tiers and no credit card gates.
  </p>
</details>

<details>
  <summary><strong>Do I have to join a Squad or add friends?</strong></summary>
  <p>
    Not at all. Squads and Friends live exclusively inside the <strong>Squad</strong> tab. If you prefer solo tracking, your Dashboard, Courses, Study log, and Exams stay completely quiet.
  </p>
</details>

<details>
  <summary><strong>How is my data handled?</strong></summary>
  <p>
    Your academic data is synced for your workspace and any Squads you choose to join. It is never sold, never used for ads, and never tracked with analytics cookies. You can export your full data as JSON or CSV anytime. Read the <a href="https://www.unispherelife.me/pages/privacy.html">Privacy Policy</a> and <a href="https://www.unispherelife.me/pages/terms.html">Terms &amp; Conditions</a>.
  </p>
</details>

<details>
  <summary><strong>How do I report a bug or request a feature?</strong></summary>
  <p>
    You can open a public issue on <a href="https://github.com/matteoppet/unisphere-life/issues">GitHub Issues</a>, use the built-in feedback modal inside the app, or email <a href="mailto:support@unispherelife.me">support@unispherelife.me</a> directly.
  </p>
</details>

---

## Local Development Setup

### 1. Clone the repository
```bash
git clone https://github.com/matteoppet/unisphere-life.git
cd unisphere-life
```

### 2. Install dependencies
```bash
npm install
# or
bun install
```

### 3. Configure environment variables
Copy `.env.example` to `.env` in the root directory and fill in your Firebase keys (and optionally copy `.firebaserc.example` to `.firebaserc` if deploying Firestore rules via Firebase CLI):
```bash
cp .env.example .env
```

### 4. Start the development server
```bash
npm run dev
```

### Useful scripts
- `npm run dev`: Start local Express + Vite dev server (`server.ts`)
- `npm run lint`: Run TypeScript type-checking (`tsc --noEmit`)
- `npm run build`: Build production bundles with Vite (`dist/`)
- `npm test`: Run Node unit tests (`node --test src/**/*.test.js`)

---

## Contributing

Contributions, bug reports, and feature ideas are **100% welcome**!
- Found a bug or want to suggest an improvement? Open an issue on [GitHub Issues](https://github.com/matteoppet/unisphere-life/issues) or email [support@unispherelife.me](mailto:support@unispherelife.me).
- Want to contribute code? Fork the repo, make your changes, verify `npm run lint` and `npm run build`, and open a pull request.

## License

Distributed under the **MIT License**. Built by students, for students.
