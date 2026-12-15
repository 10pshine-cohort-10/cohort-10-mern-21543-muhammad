# React authentication

First follow [MySQL database creation and credentials](database.md), then [authentication setup and APP_ORIGIN](authentication.md). Run `npm run db:setup -w server` before `npm run dev`. Open http://localhost:5173; Vite proxies /api to the backend. Production hosting must route /api to the backend on the same origin and set APP_ORIGIN to the HTTPS frontend origin.

The app checks GET /api/auth/me on load. A 401 shows login; server/network errors show a retry screen. Registration validates matching passwords and returns to login on success (the API does not auto-login). Login displays the current user's account. Logout returns to login only after confirmed server success; a failed logout keeps the account visible with a retry message.

Session cookies remain HttpOnly; no tokens or credentials are written to browser storage. Password fields clear on switching forms and successful registration. Requests include same-origin cookies and use no-store. In-flight session checks abort on unmount. Duplicate form submissions and logout clicks are blocked while pending. Labels, native form constraints, status/error announcements, focus outlines, and mobile styling are included.

Jest, jsdom, and React Testing Library test account flows with mocked API responses. Run npm test -w client; the root npm test now runs both frontend Jest and backend Mocha suites, including in existing CI. Babel transforms test TypeScript/JSX; separate TypeScript checks validate types. No backend changes or database migration are included.

This feature provides the authentication and account screens. The notes dashboard/editor now uses the notes API introduced by PR 4. Session restoration happens on page load; the dashboard handles 401 on expiry and the editor retains unsaved content for copying before returning to login.
