import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "../src/notes/Dashboard";
import { NoteEditor } from "../src/notes/NoteEditor";
import { notesApi, type Note } from "../src/notes/api";
import { cleanContent, contentBytes } from "../src/notes/content";
import { ApiError } from "../src/auth/api";
jest.mock("../src/notes/api", () => ({
  pageSize: 12,
  notesApi: {
    list: jest.fn(),
    read: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  },
}));
const api = jest.mocked(notesApi);
const note: Note = {
  id: 1,
  title: "Project ideas",
  content: "<p><strong>Keep this</strong></p>",
  createdAt: "2026-12-10T10:00:00Z",
  updatedAt: "2026-12-10T10:00:00Z",
};
function dashboard(): { expired: jest.Mock } {
  const expired = jest.fn();
  render(
    <Dashboard
      user={{ id: 1, name: "Saad", email: "saad@example.test" }}
      onLogout={jest.fn()}
      logoutBusy={false}
      logoutError=""
      onExpired={expired}
    />,
  );
  return { expired };
}
beforeEach(() => {
  jest.resetAllMocks();
  api.list.mockResolvedValue([]);
  api.read.mockResolvedValue(note);
  api.save.mockResolvedValue(undefined);
  api.remove.mockResolvedValue(undefined);
});
test("sanitizes active HTML, URLs, attributes and embeds while preserving formatting", () => {
  const result = cleanContent(
    '<p onclick="bad()"><strong>Safe</strong><img src=x onerror=bad()><script>bad()</script><a href="javascript:bad()">link</a><iframe src="https://example.com"></iframe></p>',
  );
  expect(result).toContain("<strong>Safe</strong>");
  expect(result).not.toMatch(/script|onclick|onerror|href|iframe|<img/);
  expect(contentBytes("📝")).toBe(4);
});
test("shows empty state and opens a new note", async () => {
  dashboard();
  try {
    expect(
      await screen.findByText("Create your first note to get started."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New note" }));
    expect(await screen.findByLabelText("Title")).toHaveValue("");
  } catch (error: unknown) {
    throw error;
  }
});
test("opens the selected note with sanitized formatted content", async () => {
  api.list.mockResolvedValue([note]);
  dashboard();
  try {
    await userEvent.click(
      await screen.findByRole("button", { name: note.title }),
    );
    expect(await screen.findByLabelText("Title")).toHaveValue(note.title);
    expect(
      screen
        .getByRole("textbox", { name: "Note content" })
        .querySelector("strong"),
    ).toHaveTextContent("Keep this");
    expect(api.read).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  } catch (error: unknown) {
    throw error;
  }
});
test("paginates without displaying stale notes", async () => {
  api.list
    .mockResolvedValueOnce(
      Array.from({ length: 12 }, (_, i) => ({
        ...note,
        id: i + 1,
        title: "Note " + i,
      })),
    )
    .mockResolvedValueOnce([]);
  dashboard();
  try {
    await screen.findByRole("button", { name: "Note 0" });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("No more notes here.")).toBeInTheDocument();
    expect(api.list).toHaveBeenLastCalledWith(2, expect.any(AbortSignal));
    expect(
      screen.queryByRole("button", { name: "Note 0" }),
    ).not.toBeInTheDocument();
  } catch (error: unknown) {
    throw error;
  }
});
test("requires deletion confirmation and refreshes after success", async () => {
  api.list.mockResolvedValueOnce([note]).mockResolvedValueOnce([]);
  dashboard();
  try {
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete " + note.title }),
    );
    expect(api.remove).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete permanently" }),
    );
    expect(await screen.findByText("Note deleted.")).toBeInTheDocument();
    expect(api.remove).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  } catch (error: unknown) {
    throw error;
  }
});
test("does not claim deletion success when the server rejects it", async () => {
  api.list.mockResolvedValue([note]);
  api.remove.mockRejectedValue(new ApiError(500, "Please retry deletion"));
  dashboard();
  try {
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete " + note.title }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Delete permanently" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please retry deletion",
    );
    expect(screen.queryByText("Note deleted.")).not.toBeInTheDocument();
  } catch (error: unknown) {
    throw error;
  }
});
test("handles expired sessions from notes API", async () => {
  api.list.mockRejectedValue(new ApiError(401, "Expired"));
  const { expired } = dashboard();
  try {
    await waitFor(() => expect(expired).toHaveBeenCalledTimes(1));
  } catch (error: unknown) {
    throw error;
  }
});
test("retains title and content after a failed save and permits retry", async () => {
  api.save
    .mockRejectedValueOnce(new ApiError(500, "Save failed"))
    .mockResolvedValueOnce(undefined);
  const saved = jest.fn();
  render(
    <NoteEditor
      note={note}
      onSaved={saved}
      onCancel={jest.fn()}
      onExpired={jest.fn()}
    />,
  );
  try {
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Updated title" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Save failed");
    expect(screen.getByLabelText("Title")).toHaveValue("Updated title");
    expect(
      screen.getByRole("textbox", { name: "Note content" }),
    ).toHaveTextContent("Keep this");
    expect(saved).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(api.save).toHaveBeenLastCalledWith(
      1,
      { title: "Updated title", content: note.content },
      expect.any(AbortSignal),
    );
  } catch (error: unknown) {
    throw error;
  }
});
test("creates a note and guards unsaved cancellation", async () => {
  const saved = jest.fn(),
    cancel = jest.fn();
  render(
    <NoteEditor
      note={null}
      onSaved={saved}
      onCancel={cancel}
      onExpired={jest.fn()}
    />,
  );
  try {
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "First note" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(api.save).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ title: "First note" }),
      expect.any(AbortSignal),
    );
  } catch (error: unknown) {
    throw error;
  }
});
test("validates Unicode title and content size before calling API", async () => {
  render(
    <NoteEditor
      note={{ ...note, content: "<p>" + "x".repeat(50001) + "</p>" }}
      onSaved={jest.fn()}
      onCancel={jest.fn()}
      onExpired={jest.fn()}
    />,
  );
  try {
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too large");
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "📝".repeat(201) },
    });
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 to 200");
  } catch (error: unknown) {
    throw error;
  }
});

test("preserves unsaved editor content when the session expires during save", async () => {
  api.save.mockRejectedValue(new ApiError(401, "Expired"));
  const expired = jest.fn();
  render(
    <NoteEditor
      note={note}
      onSaved={jest.fn()}
      onCancel={jest.fn()}
      onExpired={expired}
    />,
  );
  try {
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Copy any unsaved text",
    );
    expect(expired).not.toHaveBeenCalled();
    expect(
      screen.getByRole("textbox", { name: "Note content" }),
    ).toHaveTextContent("Keep this");
    await userEvent.click(
      screen.getByRole("button", { name: "Return to login" }),
    );
    expect(expired).toHaveBeenCalledTimes(1);
  } catch (error: unknown) {
    throw error;
  }
});
