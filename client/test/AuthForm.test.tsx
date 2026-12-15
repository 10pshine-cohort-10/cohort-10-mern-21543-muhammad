import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthForm } from "../src/auth/AuthForm";
import { authApi, ApiError, type User } from "../src/auth/api";
jest.mock("../src/auth/api", (): typeof import("../src/auth/api") => {
  const actual =
    jest.requireActual<typeof import("../src/auth/api")>("../src/auth/api");
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      login: jest.fn<
        ReturnType<typeof actual.authApi.login>,
        Parameters<typeof actual.authApi.login>
      >(),
      register: jest.fn<
        ReturnType<typeof actual.authApi.register>,
        Parameters<typeof actual.authApi.register>
      >(),
    },
  };
});
const api = jest.mocked(authApi);
beforeEach(() => {
  jest.resetAllMocks();
  api.login.mockResolvedValue({
    id: 1,
    name: "Test",
    email: "用户@example.test",
  });
  api.register.mockResolvedValue(undefined);
});
test.each(["login", "register"])(
  "accepts API-supported international email in %s",
  async (mode) => {
    const loggedIn = jest.fn<void, [User]>();
    render(<AuthForm onLogin={loggedIn} />);
    try {
      if (mode === "register") {
        await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
        fireEvent.change(screen.getByLabelText("Name"), {
          target: { value: "Test" },
        });
      }
      const email = screen.getByLabelText("Email");
      expect(email).toHaveAttribute("type", "text");
      expect(email).toHaveAttribute("inputmode", "email");
      expect(email).toBeRequired();
      expect(email).toHaveAttribute("maxlength", "254");
      fireEvent.change(email, { target: { value: " 用户@EXAMPLE.test " } });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "test password 123" },
      });
      if (mode === "register")
        fireEvent.change(screen.getByLabelText("Confirm password"), {
          target: { value: "test password 123" },
        });
      await userEvent.click(
        screen.getByRole("button", {
          name: mode === "register" ? "Create account" : "Log in",
        }),
      );
      await waitFor(() =>
        expect(
          mode === "register" ? api.register : api.login,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ email: "用户@example.test" }),
        ),
      );
    } catch (error: unknown) {
      throw error;
    }
  },
);
test.each([
  "missing-at.test",
  "a@localhost",
  "a b@example.test",
  "a@@example.test",
])("rejects malformed email %s", async (email) => {
  render(<AuthForm onLogin={jest.fn<void, [User]>()} />);
  try {
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "test password 123" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a valid email address",
    );
    expect(api.login).not.toHaveBeenCalled();
  } catch (error: unknown) {
    throw error;
  }
});
test.each(["Password", "Confirm password"])(
  "clears stale mismatch feedback when %s changes",
  async (field) => {
    render(<AuthForm onLogin={jest.fn<void, [User]>()} />);
    try {
      await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
      fireEvent.change(screen.getByLabelText("Name"), {
        target: { value: "Test" },
      });
      fireEvent.change(screen.getByLabelText("Email"), {
        target: { value: "test@example.test" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "test password 123" },
      });
      fireEvent.change(screen.getByLabelText("Confirm password"), {
        target: { value: "other password 123" },
      });
      await userEvent.click(
        screen.getByRole("button", { name: "Create account" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Passwords do not match",
      );
      fireEvent.change(screen.getByLabelText(field), {
        target: {
          value:
            field === "Password" ? "other password 123" : "test password 123",
        },
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(api.register).not.toHaveBeenCalled();
    } catch (error: unknown) {
      throw error;
    }
  },
);
test("keeps unrelated server feedback when editing a password", async () => {
  api.login.mockRejectedValue(new ApiError(503, "Service unavailable"));
  render(<AuthForm onLogin={jest.fn<void, [User]>()} />);
  try {
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "test@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "test password 123" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Service unavailable",
    );
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "changed password 123" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable");
  } catch (error: unknown) {
    throw error;
  }
});

test("clears only email validation feedback when email is edited", async (): Promise<void> => {
  render(<AuthForm onLogin={jest.fn<void, [User]>()} />);
  try {
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "missing-at.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "test password 123" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a valid email address.",
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "test@example.test" },
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
    api.login.mockRejectedValue(new ApiError(503, "Service unavailable"));
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Service unavailable",
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "other@example.test" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable");
  } catch (error: unknown) {
    throw error;
  }
});
