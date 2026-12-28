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

  it("redacts OAuth credentials embedded in URL query strings", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});

    logger.info(
      "Redirected from https://graph.facebook.com/v22.0/oauth/access_token?client_secret=super_client_secret&code=oauth_code_123&access_token=meta_access_tok&refresh_token=meta_refresh_tok#frag",
      {
        callbackUrl:
          "https://adpilot.example/callback?code=cb_secret_code&state=public_state",
        error: new Error(
          "Request failed: https://api.example/me?access_token=err_token_999&fields=id",
        ),
      },
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const raw = spy.mock.calls[0]?.[0] as string;
    const parsed = JSON.parse(raw);

    expect(raw).not.toContain("super_client_secret");
    expect(raw).not.toContain("oauth_code_123");
    expect(raw).not.toContain("meta_access_tok");
    expect(raw).not.toContain("meta_refresh_tok");
    expect(raw).not.toContain("cb_secret_code");
    expect(raw).not.toContain("err_token_999");
    expect(parsed.message).toContain("client_secret=[REDACTED]");
    expect(parsed.message).toContain("code=[REDACTED]");
    expect(parsed.message).toContain("access_token=[REDACTED]");
    expect(parsed.message).toContain("refresh_token=[REDACTED]");
    expect(parsed.context.callbackUrl).toContain("code=[REDACTED]");
    expect(parsed.context.error.message).toContain("access_token=[REDACTED]");
  });
});
