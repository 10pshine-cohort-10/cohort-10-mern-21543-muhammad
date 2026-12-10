import { useState, useRef, type FormEvent, type ReactElement } from "react";
import { authApi, type User } from "./api";
interface Props {
  onLogin: (user: User) => void;
}
export function AuthForm({ onLogin }: Props): ReactElement {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (lock.current) return;
    setError("");
    setNotice("");
    const normalizedEmail = email.trim().toLowerCase();
    if (
      normalizedEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "register" && !name.trim()) {
      setError("Enter your name.");
      return;
    }
    if (mode === "register" && password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (mode === "register") {
        await authApi.register({
          name: name.trim(),
          email: normalizedEmail,
          password,
        });
        setMode("login");
        setPassword("");
        setConfirm("");
        setNotice("Account created. Log in to continue.");
      } else {
        onLogin(await authApi.login({ email: normalizedEmail, password }));
      }
    } catch (failure: unknown) {
      setError(
        failure instanceof Error ? failure.message : "Please try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function switchMode(): void {
    setMode(mode === "login" ? "register" : "login");
    setPassword("");
    setConfirm("");
    setError("");
    setNotice("");
  }
  return (
    <section className="card" aria-labelledby="form-title">
      <p className="eyebrow">YOUR PERSONAL NOTEBOOK</p>
      <h2 id="form-title">
        {mode === "login" ? "Welcome back" : "Make room for your ideas"}
      </h2>
      <p className="muted">
        {mode === "login"
          ? "Log in to your private space."
          : "Create your free Notes account."}
      </p>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="message success" role="status">
          {notice}
        </p>
      )}
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          {mode === "register" && (
            <label>
              Name
              <input
                name="name"
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="text"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError((current) =>
                  current === "Enter a valid email address." ? "" : current,
                );
              }}
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              required
              minLength={12}
              maxLength={128}
              aria-describedby="password-hint"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError((current) =>
                  current === "Passwords do not match." ? "" : current,
                );
              }}
            />
          </label>
          <p className="hint" id="password-hint">
            Use 12–128 characters.
          </p>
          {mode === "register" && (
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  setError((current) =>
                    current === "Passwords do not match." ? "" : current,
                  );
                }}
              />
            </label>
          )}
          <button className="primary" type="submit">
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Log in"
                : "Create account"}
          </button>
        </fieldset>
      </form>
      <p className="switch">
        {mode === "login" ? "New to Notes?" : "Already have an account?"}{" "}
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={switchMode}
        >
          {mode === "login" ? "Sign up" : "Log in instead"}
        </button>
      </p>
    </section>
  );
}
