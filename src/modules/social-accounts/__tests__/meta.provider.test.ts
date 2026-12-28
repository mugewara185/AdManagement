import { describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import {
  getMetaConfigFromEnv,
  MetaClient,
} from "@/modules/social-accounts/providers/meta/meta.client";
import { mapMetaErrorToAppError } from "@/modules/social-accounts/providers/meta/meta.errors";
import {
  DEFAULT_META_OAUTH_SCOPES,
  MetaProvider,
} from "@/modules/social-accounts/providers/meta/meta.provider";
import type { MetaConfig } from "@/modules/social-accounts/providers/meta/meta.types";

const testConfig: MetaConfig = {
  appId: "test_app_id",
  appSecret: "test_app_secret",
  graphApiVersion: "v22.0",
  redirectUri: "http://localhost:3000/api/v1/social-accounts/connections/meta/callback",
  requestTimeoutMs: 5000,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("MetaProvider and MetaClient", () => {
  it("fails clearly when required Meta configuration variables are missing", () => {
    expect(() => getMetaConfigFromEnv({})).toThrow(/Meta integration is not configured/i);
  });

  it("constructs authorization URL with configured version, redirect URI, state, and default scopes", () => {
    const provider = new MetaProvider(new MetaClient(testConfig, vi.fn()));
    const url = new URL(provider.buildAuthorizationUrl({ state: "opaque_state_123" }));

    expect(url.origin).toBe("https://www.facebook.com");
    expect(url.pathname).toBe("/v22.0/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe("test_app_id");
    expect(url.searchParams.get("redirect_uri")).toBe(testConfig.redirectUri);
    expect(url.searchParams.get("state")).toBe("opaque_state_123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe(DEFAULT_META_OAUTH_SCOPES.join(","));
  });

  it("exchanges code for short-lived token and long-lived token without automatic retries", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "short_tok",
          token_type: "bearer",
          expires_in: 3600,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "long_tok",
          token_type: "bearer",
          expires_in: 5184000,
        }),
      );

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    const shortLived = await provider.exchangeCodeForToken("auth_code_1");
    expect(shortLived.accessToken).toBe("short_tok");
    expect(shortLived.expiresAt).toBeInstanceOf(Date);

    const longLived = await provider.exchangeForLongLivedToken(shortLived.accessToken);
    expect(longLived.accessToken).toBe("long_tok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry failed non-idempotent token exchange requests", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        { error: { message: "Invalid code secret_leak", code: 100 } },
        400,
      ),
    );

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    await expect(provider.exchangeCodeForToken("bad_code")).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retrieves user identity and filters granted permissions", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ id: "meta_user_42", name: "Alex" }))
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            { permission: "ads_read", status: "granted" },
            { permission: "ads_management", status: "declined" },
          ],
        }),
      );

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    const identity = await provider.getUserIdentity("tok");
    const permissions = await provider.getGrantedPermissions("tok");

    expect(identity).toEqual({ externalUserId: "meta_user_42", displayName: "Alex" });
    expect(permissions).toEqual(["ads_read"]);
  });

  it("rejects malformed Meta responses and invalid schemas", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("not-json", { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ unexpected: true }, 200));

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    await expect(provider.getUserIdentity("tok")).rejects.toMatchObject({
      statusCode: 502,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    });
    await expect(provider.getUserIdentity("tok")).rejects.toMatchObject({
      statusCode: 502,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    });
  });

  it("maps timeout errors to 504 without leaking internals", async () => {
    const timeoutError = new Error("The operation timed out");
    timeoutError.name = "TimeoutError";
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValueOnce(timeoutError);

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    await expect(provider.getUserIdentity("tok")).rejects.toMatchObject({
      statusCode: 504,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    });
  });

  it("maps Meta API errors to sanitized AppError instances without raw provider messages", () => {
    const expired = mapMetaErrorToAppError(400, {
      error: { message: "Token EAAB_SECRET expired", code: 190 },
    });
    expect(expired.statusCode).toBe(401);
    expect(expired.code).toBe(ERROR_CODES.UNAUTHORIZED);
    expect(expired.message).not.toContain("EAAB_SECRET");

    const forbidden = mapMetaErrorToAppError(400, {
      error: { message: "Permission denied for app_secret", code: 200 },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(forbidden.message).not.toContain("app_secret");

    const serverErr = mapMetaErrorToAppError(500, {
      error: { message: "Internal stack trace" },
    });
    expect(serverErr.statusCode).toBe(502);
    expect(serverErr.message).not.toContain("stack trace");
  });
});
