import { describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import {
  getMetaConfigFromEnv,
  MetaClient,
} from "@/modules/social-accounts/providers/meta/meta.client";
import { mapMetaErrorToAppError } from "@/modules/social-accounts/providers/meta/meta.errors";
import { MetaProvider } from "@/modules/social-accounts/providers/meta/meta.provider";
import type { MetaConfig } from "@/modules/social-accounts/providers/meta/meta.types";

const testConfig: MetaConfig = {
  appId: "test_app_id",
  appSecret: "test_app_secret",
  loginConfigId: "test_login_config_id",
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

  it("fails clearly when META_LOGIN_CONFIG_ID is missing", () => {
    expect(() =>
      getMetaConfigFromEnv({
        META_APP_ID: testConfig.appId,
        META_APP_SECRET: testConfig.appSecret,
        META_GRAPH_API_VERSION: testConfig.graphApiVersion,
        META_OAUTH_REDIRECT_URI: testConfig.redirectUri,
      }),
    ).toThrowError(
      expect.objectContaining({
        statusCode: 503,
        details: { missingKeys: ["META_LOGIN_CONFIG_ID"] },
      }),
    );
  });

  it("constructs Facebook Login for Business authorization URL with config_id and no scope parameter", () => {
    const provider = new MetaProvider(new MetaClient(testConfig, vi.fn()));
    const url = new URL(provider.buildAuthorizationUrl({ state: "opaque_state_123" }));

    expect(url.origin).toBe("https://www.facebook.com");
    expect(url.pathname).toBe("/v22.0/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe("test_app_id");
    expect(url.searchParams.get("config_id")).toBe("test_login_config_id");
    expect(url.searchParams.get("redirect_uri")).toBe(testConfig.redirectUri);
    expect(url.searchParams.get("state")).toBe("opaque_state_123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("override_default_response_type")).toBe("true");
    expect(url.searchParams.has("scope")).toBe(false);
  });

  it("discovers accessible ad accounts across multiple paginated pages", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: "12345",
              name: "Account One",
              currency: "inr",
              timezone_name: "Asia/Kolkata",
              account_status: 1,
            },
          ],
          paging: {
            cursors: { after: "cursor_page_2" },
            next: "https://graph.facebook.com/v22.0/me/adaccounts?after=cursor_page_2",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: "act_67890",
              name: "Account Two",
              currency: "USD",
              timezone_name: "UTC",
              account_status: 2,
            },
          ],
          paging: { cursors: { after: "cursor_end" } },
        }),
      );

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));
    const accounts = await provider.listAccessibleAdAccounts("secret_tok", { pageSize: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(accounts).toEqual([
      {
        externalAccountId: "act_12345",
        name: "Account One",
        currency: "INR",
        timezone: "Asia/Kolkata",
        platformStatusCode: 1,
        accountStatus: "ACTIVE",
      },
      {
        externalAccountId: "act_67890",
        name: "Account Two",
        currency: "USD",
        timezone: "UTC",
        platformStatusCode: 2,
        accountStatus: "DISABLED",
      },
    ]);
  });

  it("returns empty array when no ad accounts are accessible", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ data: [] }));

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));
    const accounts = await provider.listAccessibleAdAccounts("secret_tok");

    expect(accounts).toEqual([]);
  });

  it("rejects malformed ad account pagination responses", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ data: [{ bad: true }] }));

    const provider = new MetaProvider(new MetaClient(testConfig, fetchMock));

    await expect(provider.listAccessibleAdAccounts("secret_tok")).rejects.toMatchObject({
      statusCode: 502,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    });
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

    const exchangeUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(exchangeUrl.searchParams.get("redirect_uri")).toBe(testConfig.redirectUri);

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
