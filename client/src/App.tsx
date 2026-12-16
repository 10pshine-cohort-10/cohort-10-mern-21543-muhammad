import { useEffect, useState, useRef, type ReactElement } from "react";
import { authApi, type User } from "./auth/api";
import { AuthForm } from "./auth/AuthForm";

export function App(): ReactElement {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const logoutLock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setLoadError("");
    async function restore(): Promise<void> {
      try {
        const current = await authApi.current(controller.signal);
        if (!controller.signal.aborted) setUser(current);
      } catch (error: unknown) {
        if (!controller.signal.aborted)
          setLoadError(
            error instanceof Error
              ? error.message
              : "Unable to check your session.",
          );
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }
    void restore();
    return () => controller.abort();
  }, [retry]);
  async function logout(): Promise<void> {
    if (logoutLock.current) return;
    logoutLock.current = true;
    setBusy(true);
    setLogoutError("");
    try {
      await authApi.logout();
      setUser(null);
    } catch {
      setLogoutError(
        "Logout could not be confirmed. You may still be signed in. Please try again.",
      );
    } finally {
      logoutLock.current = false;
      setBusy(false);
    }
  }
  return (
    <main>
      <header className="brand">
        <span aria-hidden="true">✦</span> Notes
      </header>
      <div className="layout">
        <div className="intro">
          <p className="eyebrow">THOUGHTS, WITH A LITTLE ROOM TO GROW</p>
          <h1>
            A little space
            <br />
            for your ideas.
          </h1>
          <p>
            For the plans, passing thoughts, and discoveries you want to keep
            close.
          </p>
          <div className="decoration" aria-hidden="true">
            <span>
              Good things
              <br />
              start with a note.
            </span>
            <i>✳</i>
          </div>
        </div>
        {checking ? (
          <section className="card" role="status">
            <h2>Opening your space…</h2>
          </section>
        ) : loadError ? (
          <section className="card">
            <h2>Let’s try that again</h2>
            <p role="alert" className="message error">
              {loadError}
            </p>
            <button
              className="primary"
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry
            </button>
          </section>
        ) : user ? (
          <section className="card" aria-labelledby="profile-title">
            <p className="eyebrow">YOUR ACCOUNT</p>
            <h2 id="profile-title">Welcome, {user.name}</h2>
            <p className="muted">You’re signed in to your private space.</p>
            <dl>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </dl>
            {logoutError && (
              <p className="message error" role="alert">
                {logoutError}
              </p>
            )}
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                void logout();
              }}
            >
              {busy ? "Logging out…" : "Log out"}
            </button>
          </section>
        ) : (
          <AuthForm onLogin={setUser} />
        )}
      </div>
      <footer>Notes · A place for what matters.</footer>
    </main>
  );
}
