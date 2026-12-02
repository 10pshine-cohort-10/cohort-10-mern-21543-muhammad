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
