import { useEffect, useState, useRef, type ReactElement } from "react";
import { ApiError, type User } from "../auth/api";
import { notesApi, pageSize, type Note, type NoteSummary } from "./api";
import { NoteEditor } from "./NoteEditor";
interface Props {
  user: User;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
  onExpired: () => void;
}
export function Dashboard({
  user,
  onLogout,
  logoutBusy,
  logoutError,
  onExpired,
}: Props): ReactElement {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Note | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<NoteSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const action = useRef<AbortController | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (editing !== undefined) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setNotes([]);
    async function load(): Promise<void> {
      try {
        const result = await notesApi.list(page, controller.signal);
        if (!controller.signal.aborted) setNotes(result);
      } catch (failure: unknown) {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) onExpired();
        else
          setError(
            failure instanceof Error
              ? failure.message
              : "Unable to load notes.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [page, version, editing, onExpired]);
  async function open(id: number): Promise<void> {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    action.current = controller;
    try {
      const note = await notesApi.read(id, controller.signal);
      if (!controller.signal.aborted) {
        setEditing(note);
        setNotice("");
      }
    } catch (failure: unknown) {
      if (!controller.signal.aborted) {
        if (failure instanceof ApiError && failure.status === 401) onExpired();
        else
          setError(
            failure instanceof Error ? failure.message : "Unable to open note.",
          );
      }
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function remove(): Promise<void> {
    if (lock.current || !deleting) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    action.current = controller;
    try {
      await notesApi.remove(deleting.id, controller.signal);
      if (controller.signal.aborted) return;
      setDeleting(null);
      setNotice("Note deleted.");
      if (notes.length === 1 && page > 1) setPage(page - 1);
      else setVersion((v) => v + 1);
    } catch (failure: unknown) {
      if (!controller.signal.aborted) {
        if (failure instanceof ApiError && failure.status === 401) onExpired();
        else
          setError(
            failure instanceof Error
              ? failure.message
              : "Unable to delete note.",
          );
      }
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (editing !== undefined)
    return (
      <div className="notebook">
        <NoteEditor
          note={editing}
          onExpired={onExpired}
          onCancel={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setPage(1);
            setVersion((v) => v + 1);
            setNotice("Note saved.");
          }}
        />
      </div>
    );
  return (
    <section className="notebook" aria-labelledby="notes-title">
      <div className="notebook-heading">
        <div>
          <p className="eyebrow">YOUR PERSONAL NOTEBOOK</p>
          <h1 id="notes-title">Your notes</h1>
          <p className="muted">Welcome, {user.name}</p>
          <p className="account-email">{user.email}</p>
        </div>
        <div className="actions">
          <button
            className="primary"
            disabled={busy || logoutBusy || !!deleting}
            onClick={() => {
              setEditing(null);
              setNotice("");
            }}
          >
            New note
          </button>
          <button disabled={busy || logoutBusy} onClick={onLogout}>
            {logoutBusy ? "Logging out…" : "Log out"}
          </button>
        </div>
      </div>
      {logoutError && (
        <p className="message error" role="alert">
          {logoutError}
        </p>
      )}
      {error && (
        <div className="message error" role="alert">
          {error}{" "}
          <button disabled={busy} onClick={() => setVersion((v) => v + 1)}>
            Retry list
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="message success">
          {notice}
        </p>
      )}
      {deleting && (
        <div
          className="delete-confirm"
          role="group"
          aria-label="Confirm deletion"
        >
          <p>Delete “{deleting.title}”? This cannot be undone.</p>
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              void remove();
            }}
          >
            {busy ? "Deleting…" : "Delete permanently"}
          </button>{" "}
          <button disabled={busy} onClick={() => setDeleting(null)}>
            Keep note
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading notes…</p>
      ) : !error && notes.length === 0 ? (
        <div className="empty-notes">
          <h2>
            {page === 1
              ? "A fresh page, a fresh thought."
              : "No more notes here."}
          </h2>
          <p>
            {page === 1
              ? "Create your first note to get started."
              : "Go back to the previous page."}
          </p>
        </div>
      ) : (
        <div className="notes-grid">
          {notes.map((note) => (
            <article className="note-card" key={note.id}>
              <h2>
                <button
                  disabled={busy || logoutBusy || !!deleting}
                  onClick={() => {
                    void open(note.id);
                  }}
                >
                  {note.title}
                </button>
              </h2>
              <p className="hint">
                Updated{" "}
                {Number.isNaN(Date.parse(note.updatedAt))
                  ? "recently"
                  : new Date(note.updatedAt).toLocaleDateString()}
              </p>
              <button
                disabled={busy || logoutBusy || !!deleting}
                aria-label={"Delete " + note.title}
                onClick={() => {
                  setDeleting(note);
                  setError("");
                }}
              >
                Delete
              </button>
            </article>
          ))}
        </div>
      )}
      <nav className="pagination" aria-label="Notes pages">
        <button
          disabled={page === 1 || loading || busy || !!deleting}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <span>Page {page}</span>
        <button
          disabled={
            notes.length < pageSize ||
            page >= 10000 ||
            loading ||
            busy ||
            !!deleting
          }
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </nav>
    </section>
  );
}
