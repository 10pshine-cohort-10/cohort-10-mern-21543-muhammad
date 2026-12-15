import type { User } from "../src/auth/api";
jest.mock("../src/notes/Dashboard", () => ({
  Dashboard: ({
    user,
    onLogout,
    logoutBusy,
    logoutError,
  }: {
    user: User;
    onLogout: () => void;
    logoutBusy: boolean;
    logoutError: string;
  }) => (
    <section>
      <h2>Welcome, {user.name}</h2>
      {logoutError && <p role="alert">{logoutError}</p>}
      <button disabled={logoutBusy} onClick={onLogout}>
        Log out
      </button>
    </section>
  ),
}));
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../src/App";
const user = { id: 1, name: "Saad", email: "saad@example.test" };
const mockFetch = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
function response(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}
beforeEach(() => {
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
});
async function credentials(): Promise<ReturnType<typeof userEvent.setup>> {
  const ui = userEvent.setup();
  try {
    await ui.type(await screen.findByLabelText("Email"), user.email);
    await ui.type(screen.getByLabelText("Password"), "a secure password");
    return ui;
  } catch (error: unknown) {
    throw error;
  }
}
test("restores a session without showing login or exposing tokens", async () => {
  mockFetch.mockResolvedValueOnce(response(200, { user }));
  render(<App />);
  try {
    expect(
      await screen.findByRole("heading", { name: "Welcome, Saad" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
        method: "GET",
      }),
    );
  } catch (error: unknown) {
    throw error;
  }
});
test("logs in and confirms logout before returning to login", async () => {
  mockFetch
    .mockResolvedValueOnce(response(401))
    .mockResolvedValueOnce(response(200, { user }))
    .mockResolvedValueOnce(response(204));
  render(<App />);
  try {
    const ui = await credentials();
    await ui.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Welcome, Saad")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: user.email,
          password: "a secure password",
        }),
      }),
    );
    await ui.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByLabelText("Password")).toHaveValue("");
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      "/api/auth/logout",
      expect.objectContaining({ method: "POST", body: "{}" }),
    );
  } catch (error: unknown) {
    throw error;
  }
});
test("registers then asks for login and clears password fields", async () => {
  mockFetch
    .mockResolvedValueOnce(response(401))
    .mockResolvedValueOnce(response(201, { user }));
  render(<App />);
  try {
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Sign up" }));
    await ui.type(screen.getByLabelText("Name"), "Saad");
    await credentials();
    await ui.type(
      screen.getByLabelText("Confirm password"),
      "a secure password",
    );
    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Account created",
    );
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  } catch (error: unknown) {
    throw error;
  }
});
test("rejects mismatched passwords without sending registration", async () => {
  mockFetch.mockResolvedValueOnce(response(401));
  render(<App />);
  try {
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Sign up" }));
    await ui.type(screen.getByLabelText("Name"), "Saad");
    await credentials();
    await ui.type(
      screen.getByLabelText("Confirm password"),
      "different password",
    );
    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Passwords do not match",
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await ui.click(screen.getByRole("button", { name: "Log in instead" }));
    expect(screen.getByLabelText("Password")).toHaveValue("");
  } catch (error: unknown) {
    throw error;
  }
});
test.each([401, 429, 503])(
  "shows safe login errors for HTTP %i",
  async (status) => {
    mockFetch
      .mockResolvedValueOnce(response(401))
      .mockResolvedValueOnce(
        response(status, { error: "<script>private server detail</script>" }),
      );
    render(<App />);
    try {
      const ui = await credentials();
      await ui.click(screen.getByRole("button", { name: "Log in" }));
      expect(await screen.findByRole("alert")).not.toHaveTextContent(
        "private server detail",
      );
      expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
    } catch (error: unknown) {
      throw error;
    }
  },
);
test("keeps the account visible if logout fails", async () => {
  mockFetch
    .mockResolvedValueOnce(response(200, { user }))
    .mockRejectedValueOnce(new Error("offline"));
  render(<App />);
  try {
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Logout could not be confirmed",
    );
    expect(screen.getByText("Welcome, Saad")).toBeInTheDocument();
  } catch (error: unknown) {
    throw error;
  }
});
test("retries a failed initial session check", async () => {
  mockFetch
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(response(401));
  render(<App />);
  try {
    const ui = userEvent.setup();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to reach the server",
    );
    await ui.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  } catch (error: unknown) {
    throw error;
  }
});
test("disables form submissions while login is pending", async () => {
  let resolve!: (response: Response) => void;
  mockFetch.mockResolvedValueOnce(response(401)).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  render(<App />);
  try {
    const ui = await credentials();
    await ui.click(screen.getByRole("button", { name: "Log in" }));
    expect(screen.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sign up" })).toBeDisabled();
    resolve(response(200, { user }));
    await waitFor(() =>
      expect(screen.getByText("Welcome, Saad")).toBeInTheDocument(),
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
  } catch (error: unknown) {
    throw error;
  }
});
test("rejects invalid session response data", async () => {
  mockFetch.mockResolvedValueOnce(response(200, { user: { id: "bad" } }));
  render(<App />);
  try {
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "unexpected response",
    );
  } catch (error: unknown) {
    throw error;
  }
});
