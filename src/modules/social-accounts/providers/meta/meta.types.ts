export interface MetaConfig {
  appId: string;
  appSecret: string;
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
  scopes?: string[];
}

export interface MetaOAuthProvider {
  buildAuthorizationUrl(input: MetaAuthorizationUrlInput): string;
  exchangeCodeForToken(code: string): Promise<MetaTokenResult>;
  exchangeForLongLivedToken(shortLivedToken: string): Promise<MetaTokenResult>;
  getUserIdentity(accessToken: string): Promise<MetaUserIdentity>;
  getGrantedPermissions(accessToken: string): Promise<string[]>;
}
