import {
  getMetaConfigFromEnv,
  MetaClient,
} from "@/modules/social-accounts/providers/meta/meta.client";
import {
  mapMetaGrantedPermissions,
  mapMetaTokenResponse,
  mapMetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.mapper";
import type {
  MetaAuthorizationUrlInput,
  MetaOAuthProvider,
  MetaTokenResult,
  MetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.types";

const META_OAUTH_DIALOG_ORIGIN = "https://www.facebook.com";

/**
 * Default least-privilege scope list for Phase 2B.1 connection verification.
 * Must be verified against current Meta Marketing API docs before live rollout.
 */
export const DEFAULT_META_OAUTH_SCOPES = ["ads_read"] as const;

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
}

export function createMetaProviderFromEnv(): MetaProvider {
  const config = getMetaConfigFromEnv();
  return new MetaProvider(new MetaClient(config));
}
