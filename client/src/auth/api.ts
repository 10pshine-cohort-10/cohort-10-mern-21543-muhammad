export interface User {
  id: number;
  name: string;
  email: string;
}
export interface Credentials {
  email: string;
  password: string;
}
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
async function call(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/auth/" + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      ...(body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch (error: unknown) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      0,
      "Unable to reach the server. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      400: "Check your details and try again.",
      401: "Invalid email or password.",
      403: "This request was blocked. Refresh the page and try again.",
      409: "An account with this email already exists.",
      429: "Too many attempts. Please wait before trying again.",
    };
    throw new ApiError(
      response.status,
      messages[response.status] ??
        "The server could not complete your request. Please try again.",
    );
  }
  if (response.status === 204) return undefined;
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new ApiError(
      0,
      "The server returned an unexpected response. Please try again.",
    );
  }
}
function userFrom(value: unknown): User {
  const user =
    value && typeof value === "object" && "user" in value
      ? value.user
      : undefined;
  if (
    !user ||
    typeof user !== "object" ||
    !("id" in user) ||
    !Number.isSafeInteger(user.id) ||
    !("name" in user) ||
    typeof user.name !== "string" ||
    !("email" in user) ||
    typeof user.email !== "string"
  ) {
    throw new ApiError(
      0,
      "The server returned an unexpected response. Please try again.",
    );
  }
  return { id: user.id as number, name: user.name, email: user.email };
}
export const authApi = {
  async current(signal?: AbortSignal): Promise<User | null> {
    try {
      return userFrom(await call("me", undefined, signal));
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  async login(data: Credentials): Promise<User> {
    try {
      return userFrom(await call("login", data));
    } catch (error: unknown) {
      throw error;
    }
  },
  async register(data: Credentials & { name: string }): Promise<void> {
    try {
      await call("register", data);
    } catch (error: unknown) {
      throw error;
    }
  },
  async logout(): Promise<void> {
    try {
      await call("logout", {});
    } catch (error: unknown) {
      throw error;
    }
  },
};
