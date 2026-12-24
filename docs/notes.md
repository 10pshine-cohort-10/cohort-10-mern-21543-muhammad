# Notes API

Requires the existing MySQL setup and a valid notes_session cookie from login. No new migration is needed. Startup checks include the notes table. Run npm run db:setup -w server before starting.

| Method | Endpoint | Result |
| --- | --- | --- |
| GET | /api/notes?page=1&limit=20 | 200: { notes, page, limit }; summaries omit content |
| GET | /api/notes/:id | 200: { note } |
| POST | /api/notes | 201: { note }, Location header |
| PUT | /api/notes/:id | 204: replaces title and content |
| DELETE | /api/notes/:id | 204: deleted |

POST and PUT require application/json with exactly title and content. Title is trimmed, 1–200 Unicode characters; content is a string of at most 50,000 UTF-8 bytes and may be empty. The existing 100 KB JSON request limit also applies. Unknown fields (including user_id) are rejected. IDs are positive unsigned 32-bit integers. Pagination defaults to page 1, limit 20; maximum page 10,000 and limit 100. Lists are ordered by updated time descending, then ID descending; concurrent edits can shift pages.

Ownership always comes from the authenticated session. Every read/update/delete query includes user_id. Missing and other users' notes both return 404. Invalid inputs return 400, missing/expired/revoked sessions 401. PUT is a complete replacement and uses last-write-wins behavior. Repeated identical PUTs succeed. Repeating DELETE returns 404.

Browser mutations enforce the configured APP_ORIGIN and reject cross-site requests. DELETE needs no body. All notes responses use no-store. A separate in-memory IP limit permits 120 requests/minute before session lookup. This bounds traffic but is not a guarantee of availability under abuse; notes use the existing application pool and session-read pool. Multi-process deployments need a shared limiter store.

Content is stored as untrusted text, including any markup. This backend does not render HTML. Clients must display it as text or sanitize it with a maintained HTML sanitizer before rich-text rendering; never pass raw content to innerHTML. The React editor sanitizes content on load, paste, and save using DOMPurify; see notes-ui.md.

Pino logs operation, user ID and note ID, without titles or content. Database exceptions are replaced with safe messages before logging; API failures use the global error middleware.
