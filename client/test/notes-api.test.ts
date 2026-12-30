import { notesApi } from "../src/notes/api";
const mockFetch = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
beforeEach(() => {
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
});
test("uses cookie authentication and correct methods for note mutations", async () => {
  mockFetch.mockResolvedValue({ ok: true, status: 204 } as Response);
  try {
    await notesApi.save(undefined, {
      title: "Title",
      content: "<p>Content</p>",
    });
    await notesApi.save(7, { title: "Title", content: "" });
    await notesApi.remove(7);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      "/api/notes",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      "/api/notes/7",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      "/api/notes/7",
      expect.objectContaining({ method: "DELETE" }),
    );
  } catch (error: unknown) {
    throw error;
  }
});
test("rejects malformed list data", async () => {
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ notes: [{ id: "bad" }] }),
  } as Response);
  try {
    await expect(notesApi.list(1)).rejects.toThrow("Unexpected notes response");
  } catch (error: unknown) {
    throw error;
  }
});
test("keeps server error details out of client messages", async () => {
  mockFetch.mockResolvedValue({
    ok: false,
    status: 500,
    json: () => Promise.resolve({ error: "secret SQL" }),
  } as Response);
  try {
    await expect(notesApi.read(1)).rejects.toThrow("Unable to complete");
  } catch (error: unknown) {
    throw error;
  }
});
