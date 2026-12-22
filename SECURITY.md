# Security Policy

Thank you for helping keep UniSphere and its users safe.

## Supported Versions

Only the latest version on the `main` branch (deployed at https://www.unispherelife.me) receives security updates.

## Reporting a Vulnerability

**Please do not open public GitHub issues for security vulnerabilities.**

Email vulnerability reports directly to **[support@unispherelife.me](mailto:support@unispherelife.me)** with:

- A clear description of the issue and its potential impact
- Steps to reproduce or a minimal proof of concept
- Any affected files, endpoints, or Firestore rule paths

You can expect an initial acknowledgement within **72 hours**, followed by status updates as the issue is triaged, fixed, and verified.

## Scope

In scope for security reports:

- Authentication, OAuth, and session isolation (`src/lib/authService.js`, `api/_lib/firebaseAuthGuard.ts`, `api/_lib/googleOAuthCrypto.ts`, `api/auth/verify-captcha.ts`)
- Cloud Firestore access control (`firestore.rules`)
- Serverless proxies and SSRF protection (`api/calendar/*`, `api/moodle/sync.ts`, `api/_lib/ssrfGuard.ts`)
- Client-side sanitization, XSS, and secret handling (`src/`)

## Secret Hygiene

Live deployment secrets (`GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`), `.env` files, and `.firebaserc` are never committed to this repository.
