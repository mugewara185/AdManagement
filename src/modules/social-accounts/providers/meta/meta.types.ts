export interface MetaConfig {
  appId: string;
  appSecret: string;
  loginConfigId: string;
  graphApiVersion: string;
  redirectUri: string;
  requestTimeoutMs?: number;
}

export interface MetaTokenResult {
  accessToken: string;
  tokenType?: string;
  expiresAt?: Date;
}

export interface MetaUserIdentity {
  externalUserId: string;
  displayName?: string;
}

export interface MetaAuthorizationUrlInput {
  state: string;
}

export interface MetaDiscoveredAdAccount {
  externalAccountId: string;
  name: string;
  currency?: string;
  timezone?: string;
  platformStatusCode?: number;
  accountStatus: "ACTIVE" | "DISABLED";
}

export interface MetaListAdAccountsOptions {
  pageSize?: number;
  maxPages?: number;
}

export interface MetaOAuthProvider {
  buildAuthorizationUrl(input: MetaAuthorizationUrlInput): string;
  exchangeCodeForToken(code: string): Promise<MetaTokenResult>;
  exchangeForLongLivedToken(shortLivedToken: string): Promise<MetaTokenResult>;
  getUserIdentity(accessToken: string): Promise<MetaUserIdentity>;
  getGrantedPermissions(accessToken: string): Promise<string[]>;
  listAccessibleAdAccounts(
    accessToken: string,
    options?: MetaListAdAccountsOptions,
  ): Promise<MetaDiscoveredAdAccount[]>;
  getAdAccount(
    accessToken: string,
    externalAccountId: string,
  ): Promise<MetaDiscoveredAdAccount>;
}
