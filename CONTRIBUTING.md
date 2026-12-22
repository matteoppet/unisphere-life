# Contributing to UniSphere

Thank you for helping improve UniSphere! The full codebase — frontend (`src/`, `pages/`), serverless API endpoints (`api/`), and Firestore security rules (`firestore.rules`) — is open source under the **MIT License**.

## Local Setup

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/matteoppet/unisphere-life.git
   cd unisphere-life
   ```
2. Install dependencies:
   ```bash
   npm install
   # or
   bun install
   ```
3. Copy environment templates:
   ```bash
   cp .env.example .env
   cp .firebaserc.example .firebaserc # optional, only needed for Firebase CLI deploys
   ```
   Fill in your own Firebase project values and optional integration keys. Never commit `.env` or `.firebaserc`.
4. Start the local dev server:
   ```bash
   npm run dev
   ```

## Architectural & Safety Guidelines

- **Strict `@/` alias:** `@/` resolves strictly to `./src`.
- **Client/server split:** Client code lives in `src/`; serverless endpoints live in `api/`. Never prefix server secrets (`GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`) with `VITE_`.
- **Solo-user isolation:** Social, Squads, and Friends features live strictly inside the Squads route. Solo users must not see forced multiplayer clutter on Dashboard, Courses, Study log, or Exams.
- **Firestore rules:** Any rule change must keep strict owner-only access on `/users/{uid}` and `/users/{uid}/private/calendarSecrets`, zero-enumeration lookups, and the default-deny catch-all.
- **UI consistency:** Match the flat charcoal/paper visual design documented in `DESIGN.md` across Light, Dark, and Her themes, with keyboard accessibility and clear `aria-*` labels.

## Submitting a Pull Request

Before opening a PR, run:

```bash
npm run lint
npm test
npm run build
```

Include before/after screenshots for UI changes and describe how you tested your change.

## Bugs, Features & Security

- **Bug reports:** Open an issue using the [Bug Report template](https://github.com/matteoppet/unisphere-life/issues/new?labels=bug&template=bug-report.md).
- **Feature ideas:** Open an issue using the [Feature Request template](https://github.com/matteoppet/unisphere-life/issues/new?labels=enhancement&template=feature-request.md).
- **Security vulnerabilities:** Follow [SECURITY.md](./SECURITY.md) — email [support@unispherelife.me](mailto:support@unispherelife.me) privately instead of opening a public issue.
