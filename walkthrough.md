# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 1 (plus 2 operational follow-ups documented)

### Issues Resolved

| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Weak Session Secret Fallback | `src/server/auth.ts` | 23–40 | `hashToken()` concatenated `process.env.SESSION_SECRET \|\| ''` with raw session tokens, leaving token hashes derived from an empty pepper when `SESSION_SECRET` was omitted. | Medium | Fixed | Added `getSessionSecret()` with a process-scoped 256-bit `crypto.randomBytes(32).toString('hex')` fallback when `SESSION_SECRET` is not configured. |
| Firebase Browser API Key Scoping | `firebase-applet-config.json` | 2 | Public Firebase client config contains the project Web API key required by Firebase Auth in the browser. | Low | Needs Follow-Up | Keep in client config for Firebase Sign-In, and restrict the key in Google Cloud Console using HTTP referrer allowlists (`https://shivportfolio.ai.studio/*`) and API restrictions limited to Identity Toolkit / Firebase Auth APIs. |
| Transitive Package Advisories | `bun.lock` | — | `bun audit` reports 8 advisories in transitive dependencies of `firebase`/`firebase-admin` (`@grpc/grpc-js`, `websocket-driver`) and dev-only `esbuild` tooling (`vite`, `tsx`, `drizzle-kit`). | Low | Needs Follow-Up | Neither `@grpc/grpc-js` nor Realtime Database `websocket-driver` is imported at runtime, and `esbuild` is build/dev-only; re-check upstream major releases periodically without running `npm audit fix` over `bun.lock`. |

### Safeguards Verified

| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `.env.example`, `src/server/` | Private credentials (`GEMINI_API_KEY`, `SQL_PASSWORD`, `ADMIN_PASSWORD`, `GITHUB_TOKEN`, `SESSION_SECRET`, `RESEND_API_KEY`) stay strictly server-side via `process.env` and are never sent to the browser or committed to `.env.example`. |
| Database Queries | `src/db/schema.ts`, `src/server/app.ts`, `src/server/seo.ts` | All PostgreSQL queries use Drizzle ORM parameterized bindings (`eq`, `asc`, `desc`, typed inserts/updates). |
| SSR Metadata & JSON-LD Injection | `src/server/seo.ts` | All dynamic metadata, canonical links, OpenGraph/Twitter tags, and fallback SSR markup pass through `escapeHtml()`, while embedded `<script type="application/ld+json">` and `__INITIAL_PORTFOLIO__` payloads escape `<`, `>`, `&`, U+2028, and U+2029 via `escapeJsonForHtmlScript()`. |
| Admin Authentication & CSRF | `src/server/auth.ts`, `src/server/app.ts` | Admin endpoints validate SHA-256 hashed session cookies (`HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS), verify CSRF tokens on mutating requests, and rate-limit auth and contact routes. |
| Search & Crawler Hygiene | `server.ts`, `src/server/app.ts`, `src/server/seo.ts` | `/admin` returns `X-Robots-Tag: noindex, nofollow, noarchive` and omits analytics/JSON-LD; unknown routes return HTTP `404` with `noindex, follow`; non-asset `/api/*` JSON routes return `X-Robots-Tag: noindex, nofollow`. |
| HTTP Security Headers | `server.ts` | Responses set `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. |
| Uploaded File Storage | `src/server/validation.ts`, `src/server/storage.ts` | Validates image/PDF MIME types, file signatures, and size limits before persisting blobs to PostgreSQL `stored_objects`. |

## PoC Verification

### Empty Session Secret Pepper Fallback

#### Summary

| Field | Value |
|---|---|
| Issue Type | Weak Default Secret Fallback |
| Impact | Medium |
| Affected File | `src/server/auth.ts:23-40` |
| Test Scenario | Starting the server with `SESSION_SECRET` unset in `process.env` and issuing an admin session token via `createAdminSession()` |

#### How It Was Fixed

Replaced the inline `process.env.SESSION_SECRET || ''` lookup inside `hashToken()` with `getSessionSecret()`, which lazily generates and caches a cryptographically random 32-byte hex secret when `SESSION_SECRET` is missing or whitespace.

#### Step-by-Step Trace

| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin sign-in calls `createAdminSession()` at `src/server/auth.ts:42` | Raw 32-byte session token created |
| 2 | `hashToken(rawToken)` invokes `getSessionSecret()` at `src/server/auth.ts:25-32` | Reads `process.env.SESSION_SECRET`; if empty, generates 256-bit `crypto.randomBytes(32).toString('hex')` |
| 3 | SHA-256 digest computed over `${secret}:${rawToken}` at `src/server/auth.ts:36-39` | **Handled Safely** — Session token hashes are no longer bound to an empty fallback string |

#### Conclusion

**Fix Verified** — Session token hashing always uses either the configured environment secret or a process-unique 256-bit random fallback secret.
