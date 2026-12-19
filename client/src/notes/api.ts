import { ApiError } from "../auth/api";
export interface NoteSummary {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}
export interface Note extends NoteSummary {
  content: string;
}
export interface NoteInput {
  title: string;
  content: string;
}
export const pageSize = 12;
async function request(
  path: string,
  method = "GET",
  body?: NoteInput,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    const response = await fetch("/api/notes" + path, {
      method,
      signal,
      credentials: "same-origin",
      cache: "no-store",
      ...(body
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    if (!response.ok) {
      const messages: Record<number, string> = {
        400: "Check the title and note size.",
        401: "Your session expired. Please log in again.",
        404: "This note is no longer available.",
        413: "This note is too large.",
        429: "Too many requests. Please wait and try again.",
      };
      throw new ApiError(
        response.status,
        messages[response.status] ??
          "Unable to complete your request. Please try again.",
      );
    }
    if (response.status === 204) return undefined;
    return (await response.json()) as unknown;
  } catch (error: unknown) {
    if (signal?.aborted || error instanceof ApiError) throw error;
    throw new ApiError(
      0,
      "Unable to reach the server or read its response. Please try again.",
    );
  }
}
function summary(value: unknown): value is NoteSummary {
  if (!value || typeof value !== "object") return false;
  const note = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(note.id) &&
    Number(note.id) > 0 &&
    typeof note.title === "string" &&
    typeof note.createdAt === "string" &&
    typeof note.updatedAt === "string"
  );
}
export const notesApi = {
  async list(page: number, signal?: AbortSignal): Promise<NoteSummary[]> {
    try {
      const data = await request(
        "?page=" + page + "&limit=" + pageSize,
        "GET",
        undefined,
        signal,
      );
      if (
        !data ||
        typeof data !== "object" ||
        !("notes" in data) ||
        !Array.isArray(data.notes) ||
        !data.notes.every(summary)
      )
        throw new ApiError(0, "Unexpected notes response. Please try again.");
      return data.notes;
    } catch (error: unknown) {
      throw error;
    }
  },
  async read(id: number, signal?: AbortSignal): Promise<Note> {
    try {
      const data = await request("/" + id, "GET", undefined, signal);
      if (
        !data ||
        typeof data !== "object" ||
        !("note" in data) ||
        !summary(data.note) ||
        !("content" in data.note) ||
        typeof data.note.content !== "string"
      )
        throw new ApiError(0, "Unexpected note response. Please try again.");
      return { ...data.note, content: data.note.content };
    } catch (error: unknown) {
      throw error;
    }
  },
  async save(
    id: number | undefined,
    input: NoteInput,
    signal?: AbortSignal,
  ): Promise<void> {
    try {
      await request(
        id === undefined ? "" : "/" + id,
        id === undefined ? "POST" : "PUT",
        input,
        signal,
      );
    } catch (error: unknown) {
      throw error;
    }
  },
  async remove(id: number, signal?: AbortSignal): Promise<void> {
    try {
      await request("/" + id, "DELETE", undefined, signal);
    } catch (error: unknown) {
      throw error;
    }
  },
};
