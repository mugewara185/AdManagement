import {
  getMetaConfigFromEnv,
  MetaClient,
} from "@/modules/social-accounts/providers/meta/meta.client";
import {
  mapMetaAdAccount,
  mapMetaGrantedPermissions,
  mapMetaTokenResponse,
  mapMetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.mapper";
import type {
  MetaAuthorizationUrlInput,
  MetaDiscoveredAdAccount,
  MetaListAdAccountsOptions,
  MetaOAuthProvider,
  MetaTokenResult,
  MetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.types";

const META_OAUTH_DIALOG_ORIGIN = "https://www.facebook.com";

/**
 * Default scopes for AdManagement Meta integration (reading + future publishing).
 * Does not request `business_management` unless a specific endpoint requires it.
 * Note: App Review / permissions approval must be verified in Meta Developer Console.
 */
export const DEFAULT_META_OAUTH_SCOPES = ["ads_read", "ads_management"] as const;

const DEFAULT_AD_ACCOUNTS_PAGE_SIZE = 50;
const DEFAULT_AD_ACCOUNTS_MAX_PAGES = 10;

export class MetaProvider implements MetaOAuthProvider {
  constructor(private readonly client: MetaClient) {}

  buildAuthorizationUrl(input: MetaAuthorizationUrlInput): string {
    const scopes =
      input.scopes && input.scopes.length > 0
        ? input.scopes
        : [...DEFAULT_META_OAUTH_SCOPES];

    const url = new URL(
      `/${this.client.graphApiVersion}/dialog/oauth`,
      META_OAUTH_DIALOG_ORIGIN,
    );
    url.searchParams.set("client_id", this.client.appId);
    url.searchParams.set("redirect_uri", this.client.redirectUri);
    url.searchParams.set("state", input.state);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", scopes.join(","));

    return url.toString();
  }

  async exchangeCodeForToken(code: string): Promise<MetaTokenResult> {
    const dto = await this.client.exchangeCodeForShortLivedToken(code);
    return mapMetaTokenResponse(dto);
  }

  async exchangeForLongLivedToken(shortLivedToken: string): Promise<MetaTokenResult> {
    const dto = await this.client.exchangeForLongLivedToken(shortLivedToken);
    return mapMetaTokenResponse(dto);
  }

  async getUserIdentity(accessToken: string): Promise<MetaUserIdentity> {
    const dto = await this.client.getUserIdentity(accessToken);
    return mapMetaUserIdentity(dto);
  }

  async getGrantedPermissions(accessToken: string): Promise<string[]> {
    const dto = await this.client.getGrantedPermissions(accessToken);
    return mapMetaGrantedPermissions(dto);
  }

  async listAccessibleAdAccounts(
    accessToken: string,
    options: MetaListAdAccountsOptions = {},
  ): Promise<MetaDiscoveredAdAccount[]> {
    const pageSize = options.pageSize ?? DEFAULT_AD_ACCOUNTS_PAGE_SIZE;
    const maxPages = options.maxPages ?? DEFAULT_AD_ACCOUNTS_MAX_PAGES;
    const results: MetaDiscoveredAdAccount[] = [];
    const seenCursors = new Set<string>();
    let after: string | undefined;

    for (let page = 0; page < maxPages; page += 1) {
      const dto = await this.client.getAdAccountsPage(accessToken, {
        limit: pageSize,
        ...(after ? { after } : {}),
      });

      for (const account of dto.data) {
        results.push(mapMetaAdAccount(account));
      }

      const hasNext = Boolean(dto.paging?.next);
      const nextCursor = dto.paging?.cursors?.after;
      if (!hasNext || !nextCursor || seenCursors.has(nextCursor)) {
        break;
      }

      seenCursors.add(nextCursor);
      after = nextCursor;
    }

    return results;
  }

  async getAdAccount(
    accessToken: string,
    externalAccountId: string,
  ): Promise<MetaDiscoveredAdAccount> {
    const dto = await this.client.getAdAccount(accessToken, externalAccountId);
    return mapMetaAdAccount(dto);
  }
}

export function createMetaProviderFromEnv(): MetaProvider {
  const config = getMetaConfigFromEnv();
  return new MetaProvider(new MetaClient(config));
}
