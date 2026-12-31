# MySQL setup

Requires MySQL 8.0+ (8.4 recommended). Install/run MySQL locally, then use an administrator connection to create a dedicated database and user. Replace the example password before executing:

```sql
CREATE DATABASE notes_app CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'notes_app'@'localhost' IDENTIFIED BY 'choose-a-local-password';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES ON notes_app.* TO 'notes_app'@'localhost';
```

Add DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME from .env.example to your existing root .env. Keep your actual password only in .env, which Git ignores. Do not overwrite existing settings.

For password authentication without TLS, set DB_SERVER_PUBLIC_KEY_PATH to the absolute path of the trusted public_key.pem from the MySQL data directory. The local Windows installation uses this setting. Obtain the public key from your database administrator when using a different server.

Run from the repository root:

```powershell
npm ci
npm run db:setup -w server
```

The setup command checks the connection, creates users and notes, and closes its pool. It can be rerun without deleting rows. MySQL DDL commits independently: if setup stops partway, correct the issue and rerun. This command creates the initial schema; it does not upgrade existing tables. Future changes require versioned migrations.

## Schema

users: unsigned integer id, name, unique email, password_hash, created_at, updated_at.

notes: unsigned integer id, user_id referencing users, title, rich text content, created_at, updated_at. The (user_id, updated_at) index supports a user's dashboard. Deleting a user deletes their notes. Rich text must be sanitized and access scoped by the authenticated user when the notes API is added. Passwords must be hashed by the upcoming authentication service.

## Integration tests

Create a separate notes_app_test database with the same charset and grant your test user access. Set DB_NAME=notes_app_test and matching credentials in the current terminal, then run npm run test:integration -w server. The suite refuses other database names, inserts uniquely named fixtures, and deletes its own fixtures. Regular npm test needs no database. GitHub Actions runs the integration test against an isolated MySQL service.

The application pool is lazy: importing it does not connect. Authentication and notes APIs will use getDatabase() and parameterized execute() queries in upcoming PRs. The existing API health endpoint remains a process health check.
