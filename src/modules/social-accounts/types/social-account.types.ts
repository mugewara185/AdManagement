import type { EncryptedSecret } from "@/modules/shared/crypto/encryption";

export const SOCIAL_PLATFORMS = ["META"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_CONNECTION_STATUSES = [
  "ACTIVE",
  "EXPIRED",
  "REVOKED",
  "ERROR",
] as const;
export type SocialConnectionStatus = (typeof SOCIAL_CONNECTION_STATUSES)[number];

export const SOCIAL_ACCOUNT_STATUSES = [
  "ACTIVE",
  "DISCONNECTED",
  "PERMISSION_LOST",
  "DISABLED",
] as const;
export type SocialAccountStatus = (typeof SOCIAL_ACCOUNT_STATUSES)[number];

export interface PlatformIdentity {
  externalUserId: string;
  displayName?: string;
}

export interface SocialConnectionCredentials {
  accessToken: EncryptedSecret;
  refreshToken?: EncryptedSecret;
}

/** Public / API-safe representation. Never includes credentials. */
export interface SocialConnectionEntity {
  _id: string;
  organizationId: string;
  platform: SocialPlatform;
  identity: PlatformIdentity;
  scopes: string[];
  status: SocialConnectionStatus;
  tokenExpiresAt?: Date;
  dataAccessExpiresAt?: Date;
  lastVerifiedAt?: Date;
  lastErrorCode?: string;
  connectedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Internal server-only representation returned exclusively by credential repository methods. */
export interface SocialConnectionWithCredentials extends SocialConnectionEntity {
  credentials?: SocialConnectionCredentials;
}

export interface UpsertSocialConnectionInput {
  platform: SocialPlatform;
  identity: PlatformIdentity;
  credentials: SocialConnectionCredentials;
  scopes: string[];
  tokenExpiresAt?: Date;
  dataAccessExpiresAt?: Date;
  lastVerifiedAt?: Date;
}

export interface SocialAccountEntity {
  _id: string;
  organizationId: string;
  connectionId: string;
  platform: SocialPlatform;
  externalAccountId: string;
  name: string;
  currency?: string;
  timezone?: string;
  status: SocialAccountStatus;
  lastVerifiedAt?: Date;
  lastErrorCode?: string;
  registeredBy: string;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Input passed from trusted server-side verification (never raw client-supplied
 * metadata). `name`, `currency`, and `timezone` must come from the platform API.
 */
export interface RegisterSocialAccountInput {
  connectionId: string;
  platform: SocialPlatform;
  externalAccountId: string;
  name: string;
  currency?: string;
  timezone?: string;
  lastVerifiedAt?: Date;
}

export interface ListSocialAccountsFilter {
  platform?: SocialPlatform;
  status?: SocialAccountStatus;
  includeArchived: boolean;
  page: number;
  limit: number;
}

export interface PaginatedSocialAccountsResult {
  items: SocialAccountEntity[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OAuthStateEntity {
  _id: string;
  stateHash: string;
  organizationId: string;
  userId: string;
  platform: SocialPlatform;
  redirectPath?: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface CreateOAuthStateInput {
  stateHash: string;
  organizationId: string;
  userId: string;
  platform: SocialPlatform;
  redirectPath?: string;
  expiresAt: Date;
}
