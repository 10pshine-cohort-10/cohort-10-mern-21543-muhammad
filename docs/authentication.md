# Authentication API

Run npm ci and npm run db:setup -w server after updating. This reruns the initial schema safely and applies additive migration 001-auth-sessions for existing databases. The migration preserves users/notes and removes expired sessions; rerun it periodically to clean expired rows. It requires CREATE, REFERENCES, SELECT, INSERT, UPDATE, DELETE permissions as documented for the app database.

Set APP_ORIGIN=http://localhost:5173 in .env for development. Production requires NODE_ENV=production and an HTTPS APP_ORIGIN. Serve the frontend and API through the same origin; Vite's existing /api proxy does this locally. Do not add permissive CORS. The in-memory IP rate limiter assumes direct connections; deployment behind a proxy requires carefully configured trusted proxies, and multiple server instances require a shared limiter store.

| Endpoint | JSON input | Success |
| --- | --- | --- |
| POST /api/auth/register | name, email, password | 201 with user id/name/email; log in separately |
| POST /api/auth/login | email, password | 200 with user and session cookie |
| GET /api/auth/me | None | 200 with current user, or 401 |
| POST /api/auth/logout | {} | 204, revokes session and clears cookie |

Names are trimmed (1–100 characters), emails are trimmed/lowercased (max 254), and passwords must have 12–128 characters. Malformed input returns 400, duplicate registration 409, invalid credentials/session 401, rejected origin 403, non-JSON mutations 415, excessive login/registration attempts 429, and unexpected failures a generic 500. Duplicate registration intentionally reports an existing account; login returns the same error for unknown email and wrong password.

Passwords use salted scrypt (N=32768, r=8, p=3). A random 256-bit session token is sent only in an HttpOnly, SameSite=Strict cookie with /api scope and Secure in production. MySQL stores its SHA-256 hash, never the raw token. Sessions expire after seven days, are revoked on logout, and the browser's previous session is revoked on successful login. Auth responses have Cache-Control: no-store. POST requests require JSON and reject untrusted Origin/cross-site browser requests. Command-line clients without Origin can use the API.

Logs record activity and user IDs without logging passwords or session tokens. Authentication routes are backend-only in this PR; the React screens and notes ownership authorization will be added separately. GET /api/health remains a process health check.

Validation: npm run typecheck, npm run build, npm test. For real MySQL tests, use a dedicated DB_NAME ending in _test and run npm run test:integration -w server. The auth integration suite runs HTTP requests against MySQL, then deletes only its own test user and associated sessions.

## Review hardening

Independent per-IP budgets apply to credentials (20 login/register attempts per 15 minutes), current-user lookups (60/minute), and logout (30/minute). Missing/malformed session tokens bypass the session rate counters and return without database work. Profile traffic cannot consume credential or logout allowances. Users sharing an IP still share each individual endpoint budget; these are single-instance protections, not distributed denial-of-service prevention. Use shared limiter storage and upstream protection when deploying multiple instances.

Database capacity is partitioned: the existing pool allows 5 connections/20 queued requests for credentials/general work, session reads use a separate 2-connection/5-queue pool, and logout uses a separate 1-connection/5-queue pool. This reserves client-side pool capacity across operation classes (up to 8 connections per process); it does not isolate MySQL CPU or locks. Shutdown closes all pools.

The server checks required users/session columns before opening its HTTP listener. Missing schema or database access makes startup fail with setup instructions and a nonzero exit status. Run database setup before starting the server. The health endpoint is still process liveness after startup, not an ongoing database readiness probe.

Login replaces sessions in a single MySQL transaction. A failed replacement insertion rolls back revocation, preserving the prior browser session.

## Lost login response

Session rotation commits before the replacement cookie is sent. If that response is lost, the browser may retain a revoked cookie and must retry login. The undisclosed replacement expires after seven days and is removed by expiry cleanup. This fail-closed recovery limitation is intentional: delivery to a browser cannot be part of a MySQL transaction, and retaining the revoked token would weaken immediate rotation. No authentication authority is granted by the lost response.

## Password capacity and logout availability

All password hashing and verification (including unknown-account dummy verification) share a process-wide limit of two concurrent scrypt jobs with no admission queue. Excess work returns 503 with Retry-After: 2 so the client can retry. This bounds local password-work concurrency; it is not a distributed abuse-control guarantee.

A well-formed unknown session token still requires an indexed lookup/delete to establish its database state. It can consume logout capacity within the existing per-IP limit and bounded dedicated pool. Valid and invalid opaque tokens cannot be classified without that work; no valid-session priority is claimed. This residual availability risk remains in the current single-instance implementation and requires upstream abuse controls for an exposed deployment. Logout only confirms revocation with a successful response. On a database error it returns an error and does not clear the cookie or report success; the client should retry and must not assume the server session is gone.
