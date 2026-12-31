import type { z, ZodTypeAny } from "zod";
import {
  createMetaConfigError,
  createMetaMalformedResponseError,
  createMetaTimeoutError,
  mapMetaErrorToAppError,
} from "@/modules/social-accounts/providers/meta/meta.errors";
import {
  metaAdAccountSchema,
  metaAdAccountsPageSchema,
  metaPermissionsResponseSchema,
  metaTokenResponseSchema,
  metaUserIdentityResponseSchema,
  type MetaAdAccountDto,
  type MetaAdAccountsPageDto,
  type MetaPermissionsResponseDto,
  type MetaTokenResponseDto,
  type MetaUserIdentityResponseDto,
} from "@/modules/social-accounts/providers/meta/meta.schemas";
import { normalizeMetaAccountId } from "@/modules/social-accounts/providers/meta/meta.mapper";
import type { MetaConfig } from "@/modules/social-accounts/providers/meta/meta.types";

if (typeof window !== "undefined") {
  throw new Error("Meta client module cannot be imported in client-side code.");
}

const DEFAULT_TIMEOUT_MS = 10_000;
const GRAPH_API_ORIGIN = "https://graph.facebook.com";

export function getMetaConfigFromEnv(
  source: Record<string, string | undefined> = process.env,
): MetaConfig {
  const missingKeys: string[] = [];

  const appId = source.META_APP_ID?.trim();
  const appSecret = source.META_APP_SECRET?.trim();
  const loginConfigId = source.META_LOGIN_CONFIG_ID?.trim();
  const graphApiVersion = source.META_GRAPH_API_VERSION?.trim();
  const redirectUri = source.META_OAUTH_REDIRECT_URI?.trim();

  if (!appId) missingKeys.push("META_APP_ID");
  if (!appSecret) missingKeys.push("META_APP_SECRET");
  if (!loginConfigId) missingKeys.push("META_LOGIN_CONFIG_ID");
  if (!graphApiVersion) missingKeys.push("META_GRAPH_API_VERSION");
  if (!redirectUri) missingKeys.push("META_OAUTH_REDIRECT_URI");

  if (missingKeys.length > 0) {
    throw createMetaConfigError(missingKeys);
  }

  return {
    appId: appId!,
    appSecret: appSecret!,
    loginConfigId: loginConfigId!,
    graphApiVersion: graphApiVersion!,
    redirectUri: redirectUri!,
  };
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export class MetaClient {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly config: MetaConfig,
    fetchImpl: typeof fetch = fetch,
  ) {
    this.timeoutMs = config.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = fetchImpl;
  }

  get graphApiVersion(): string {
    return this.config.graphApiVersion;
  }

  get appId(): string {
    return this.config.appId;
  }

  get loginConfigId(): string {
    return this.config.loginConfigId;
  }

  get redirectUri(): string {
    return this.config.redirectUri;
  }

  private buildGraphUrl(path: string, params: Record<string, string>): URL {
    const url = new URL(`/${this.config.graphApiVersion}${path}`, GRAPH_API_ORIGIN);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return url;
  }

  private async requestJson<TSchema extends ZodTypeAny>(
    url: URL,
    schema: TSchema,
    init: RequestInit = {},
  ): Promise<z.infer<TSchema>> {
    let response: Response;

    try {
      const signal =
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(this.timeoutMs)
          : undefined;

      response = await this.fetchImpl(url.toString(), {
        ...init,
        ...(signal ? { signal } : {}),
        headers: {
          Accept: "application/json",
          ...(init.headers ?? {}),
        },
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw createMetaTimeoutError();
      }
      throw createMetaMalformedResponseError();
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      if (!response.ok) {
        throw mapMetaErrorToAppError(response.status, null);
      }
      throw createMetaMalformedResponseError();
    }

    if (!response.ok) {
      throw mapMetaErrorToAppError(response.status, body);
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw createMetaMalformedResponseError();
    }

    return parsed.data;
  }

  /**
   * Non-idempotent OAuth token exchange — intentionally never retried automatically.
   */
  async exchangeCodeForShortLivedToken(code: string): Promise<MetaTokenResponseDto> {
    const url = this.buildGraphUrl("/oauth/access_token", {
      client_id: this.config.appId,
      client_secret: this.config.appSecret,
      redirect_uri: this.config.redirectUri,
      code,
    });

    return this.requestJson(url, metaTokenResponseSchema, { method: "GET" });
  }

  /**
   * Non-idempotent OAuth token exchange — intentionally never retried automatically.
   */
  async exchangeForLongLivedToken(
    shortLivedToken: string,
  ): Promise<MetaTokenResponseDto> {
    const url = this.buildGraphUrl("/oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: this.config.appId,
      client_secret: this.config.appSecret,
      fb_exchange_token: shortLivedToken,
    });

    return this.requestJson(url, metaTokenResponseSchema, { method: "GET" });
  }

  async getUserIdentity(accessToken: string): Promise<MetaUserIdentityResponseDto> {
    const url = this.buildGraphUrl("/me", {
      fields: "id,name",
    });

    return this.requestJson(url, metaUserIdentityResponseSchema, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }

  async getGrantedPermissions(
    accessToken: string,
  ): Promise<MetaPermissionsResponseDto> {
    const url = this.buildGraphUrl("/me/permissions", {});

    return this.requestJson(url, metaPermissionsResponseSchema, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }

  async getAdAccountsPage(
    accessToken: string,
    options: { after?: string; limit?: number } = {},
  ): Promise<MetaAdAccountsPageDto> {
    const params: Record<string, string> = {
      fields: "id,name,currency,timezone_name,account_status",
      limit: String(options.limit ?? 50),
    };

    if (options.after) {
      params.after = options.after;
    }

    const url = this.buildGraphUrl("/me/adaccounts", params);

    return this.requestJson(url, metaAdAccountsPageSchema, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }

  async getAdAccount(
    accessToken: string,
    externalAccountId: string,
  ): Promise<MetaAdAccountDto> {
    const normalizedId = normalizeMetaAccountId(externalAccountId);
    const url = this.buildGraphUrl(`/${normalizedId}`, {
      fields: "id,name,currency,timezone_name,account_status",
    });

    return this.requestJson(url, metaAdAccountSchema, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }
}
