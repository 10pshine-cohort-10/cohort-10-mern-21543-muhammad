import {
  useEffect,
  useState,
  useRef,
  type ReactElement,
  type FormEvent,
} from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { notesApi, type Note } from "./api";
import { cleanContent, contentBytes } from "./content";
import { ApiError } from "../auth/api";
interface Props {
  note: Note | null;
  onSaved: () => void;
  onCancel: () => void;
  onExpired: () => void;
}
export function NoteEditor({
  note,
  onSaved,
  onCancel,
  onExpired,
}: Props): ReactElement {
  const [title, setTitle] = useState(note?.title ?? "");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [expired, setExpired] = useState(false);
  const lock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: false,
        underline: false,
      }),
    ],
    content: cleanContent(note?.content ?? ""),
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": "Note content",
        "aria-multiline": "true",
      },
      transformPastedHTML: cleanContent,
    },
    onUpdate: () => setDirty(true),
  });
  useEffect(() => {
    editor?.setEditable(!busy, false);
  }, [editor, busy]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent): void => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (lock.current || !editor || expired) return;
    const content = cleanContent(editor.getHTML());
    if (!title.trim() || Array.from(title.trim()).length > 200) {
      setError("Title must contain 1 to 200 characters.");
      return;
    }
    if (contentBytes(content) > 50000) {
      setError("Your note is too large. Shorten it before saving.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      await notesApi.save(
        note?.id,
        { title: title.trim(), content },
        controller.signal,
      );
      if (!controller.signal.aborted) onSaved();
    } catch (failure: unknown) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) {
        setExpired(true);
        setError(
          "Your session expired. Copy any unsaved text before returning to login.",
        );
      } else
        setError(
          failure instanceof Error
            ? failure.message
            : "Unable to save. Please try again.",
        );
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="editor-card" aria-labelledby="editor-title">
      <h2 id="editor-title">{note ? "Edit note" : "New note"}</h2>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      {expired && <button onClick={onExpired}>Return to login</button>}
      <form onSubmit={save}>
        <label>
          Title
          <input
            autoFocus
            value={title}
            disabled={busy}
            required
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
        </label>
        <div className="toolbar" role="group" aria-label="Text formatting">
          <button
            type="button"
            disabled={busy || !editor}
            aria-pressed={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            Bold
          </button>
          <button
            type="button"
            disabled={busy || !editor}
            aria-pressed={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            Italic
          </button>
          <button
            type="button"
            disabled={busy || !editor}
            aria-pressed={editor?.isActive("heading", { level: 2 }) ?? false}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            Heading
          </button>
          <button
            type="button"
            disabled={busy || !editor}
            aria-pressed={editor?.isActive("bulletList") ?? false}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            Bullet list
          </button>
          <button
            type="button"
            disabled={busy || !editor}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={busy || !editor}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            Redo
          </button>
        </div>
        <EditorContent editor={editor} />
        <div className="actions">
          <button className="primary" disabled={busy || !editor || expired}>
            {busy ? "Saving…" : "Save note"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => (dirty ? setDiscard(true) : onCancel())}
          >
            Cancel
          </button>
        </div>
      </form>
      {discard && (
        <div className="message" role="group" aria-label="Discard changes">
          <p>Discard your unsaved changes?</p>
          <button disabled={busy} onClick={onCancel}>Discard changes</button>{" "}
          <button disabled={busy} onClick={() => setDiscard(false)}>Keep editing</button>
        </div>
      )}
    </section>
  );
}
