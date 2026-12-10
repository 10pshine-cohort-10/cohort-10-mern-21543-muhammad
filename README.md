# Notes — 10Pearls Internship

Full-stack notes application for Muhammad Saad. The backend provides MySQL storage, session authentication, and private notes CRUD. React authentication, a notes dashboard, rich-text editing, and frontend Jest tests are implemented. SonarQube integration follows separately.

## Requirements

- Node.js 24 LTS and npm
- Git
- MySQL 8.4; configure .env and run npm run db:setup -w server before starting the backend.

## Run locally

From the repository root:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5173 for the frontend. API health: http://localhost:3000/api/health. The Vite development proxy forwards /api requests to port 3000; update the proxy if you change PORT. Never commit your .env file.

## Checks

```powershell
npm run typecheck
npm run build
npm test
```

Root npm test runs frontend Jest/React Testing Library tests and backend Mocha/Chai tests. Backend tests run TypeScript source through tsx. The pretest step also builds the server; typecheck includes source and tests. GitHub Actions runs these checks on PRs into develop and main. Pino records HTTP requests and errors; authorization and cookie headers are redacted. The server provides JSON 404 and error responses.

## Structure

- client/: React, TypeScript, Vite, authentication, notes dashboard, rich-text editor, Jest tests
- server/: Express, TypeScript, Pino, health API, Mocha/Chai tests
- .github/workflows/: automated checks

## Contribution flow

Following the mentor’s updated instruction, create feature branches from the organization main branch and open feature PRs into main. Share each feature PR link with the assigned professor on Discord. CodeRabbit is configured to review PRs targeting both branches.

The frontend production build is in client/dist; the backend build is in server/dist. This foundation does not yet configure production hosting or serve frontend files from Express.

## Known dependency findings

The dependency audit reports moderate findings in development-only Jest/Mocha dependency chains (glob, minimatch, and dependent test packages). No high or critical findings were reported; the production-only audit is clean. Review upstream test-tooling fixes separately.

## Database feature

MySQL connection utilities, initial users/notes schema, and setup instructions are in [docs/database.md](docs/database.md). Run `npm run db:setup -w server` after configuring MySQL. Database integration tests run separately from the regular test suite.

## Authentication feature

See [authentication API setup and endpoints](docs/authentication.md). Rerun `npm run db:setup -w server` to add the session table.

## React authentication

Responsive registration, login, session restoration, and account/logout screens are implemented. See [docs/frontend-auth.md](docs/frontend-auth.md) for setup, behavior, and Jest testing.

## Notes API feature

Authenticated, owner-scoped CRUD and pagination are documented in [docs/notes.md](docs/notes.md).

## Notes dashboard and editor

See [docs/notes-ui.md](docs/notes-ui.md) for the rich-text feature, validation, sanitization, and pending PR dependencies.
