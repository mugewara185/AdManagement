import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/modules/shared/logging/logger";

describe("structured logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redacts sensitive keys and masks MongoDB URI credentials", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    logger.error("Connection failed for mongodb+srv://admin:supersecret@cluster0.example.net/db", {
      accessToken: "meta_live_token",
      password: "pw",
      nested: {
        authorization: "Bearer abc",
        safeField: "visible",
      },
      error: new Error("Failed mongodb://user:pass123@localhost:27017/adpilot"),
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const raw = spy.mock.calls[0]?.[0] as string;
    const parsed = JSON.parse(raw);

    expect(parsed.level).toBe("error");
    expect(parsed.message).not.toContain("supersecret");
    expect(parsed.message).toContain("[REDACTED]:[REDACTED]@");
    expect(parsed.context.accessToken).toBe("[REDACTED]");
    expect(parsed.context.password).toBe("[REDACTED]");
    expect(parsed.context.nested.authorization).toBe("[REDACTED]");
    expect(parsed.context.nested.safeField).toBe("visible");
    expect(parsed.context.error.message).not.toContain("pass123");
    expect(parsed.context.error.stack).toBeUndefined();
  });
});
