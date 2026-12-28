import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import {
  encryptSecret,
  getEncryptionKeyRingFromEnv,
  type EncryptionKeyRing,
} from "@/modules/shared/crypto/encryption";
import { connectToDatabase } from "@/modules/shared/database/connection";
import { AppError } from "@/modules/shared/errors/app-error";
import {
  createMetaProviderFromEnv,
} from "@/modules/social-accounts/providers/meta/meta.provider";
import type { MetaOAuthProvider } from "@/modules/social-accounts/providers/meta/meta.types";
import {
  SocialAccountRepository,
  socialAccountRepository,
} from "@/modules/social-accounts/repositories/social-account.repository";
import {
  SocialConnectionRepository,
  socialConnectionRepository,
} from "@/modules/social-accounts/repositories/social-connection.repository";
import {
  OAuthStateService,
  oauthStateService,
} from "@/modules/social-accounts/services/oauth-state.service";
import type {
  SocialConnectionEntity,
  SocialConnectionStatus,
  SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

export interface InitiateMetaOAuthResult {
  authorizationUrl: string;
  expiresAt: Date;
}

export interface HandleMetaCallbackParams {
  code?: string;
  state?: string;
  error?: string;
}

export interface HandleMetaCallbackResult {
  connection: SocialConnectionEntity;
  redirectPath?: string;
}

export class SocialConnectionService {
  constructor(
    private readonly connections: SocialConnectionRepository = socialConnectionRepository,
    private readonly accounts: SocialAccountRepository = socialAccountRepository,
    private readonly stateService: OAuthStateService = oauthStateService,
    private readonly metaProviderFactory: () => MetaOAuthProvider = createMetaProviderFromEnv,
    private readonly keyRingFactory: () => EncryptionKeyRing = getEncryptionKeyRingFromEnv,
    private readonly ensureDbConnection: () => Promise<unknown> = connectToDatabase,
  ) {}

  async initiateMetaOAuth(
    context: OrganizationContext,
    input: { redirectPath?: string } = {},
  ): Promise<InitiateMetaOAuthResult> {
    await this.ensureDbConnection();

    // Fail clearly if Meta configuration is incomplete before creating OAuth state.
    const provider = this.metaProviderFactory();

    const { rawState, expiresAt } = await this.stateService.createState({
      organizationId: context.organizationId,
      userId: context.userId,
      platform: "META",
      ...(input.redirectPath !== undefined ? { redirectPath: input.redirectPath } : {}),
    });

    const authorizationUrl = provider.buildAuthorizationUrl({ state: rawState });

    return {
      authorizationUrl,
      expiresAt,
    };
  }

  /**
   * Completes Meta OAuth using only the persisted single-use OAuthState record.
   * Never accepts client-supplied organizationId or userId.
   */
  async handleMetaOAuthCallback(
    params: HandleMetaCallbackParams,
  ): Promise<HandleMetaCallbackResult> {
    await this.ensureDbConnection();

    if (params.error) {
      // Consume state if supplied so cancelled flows cannot replay it.
      if (params.state) {
        await this.stateService
          .consumeState({ rawState: params.state, platform: "META" })
          .catch(() => undefined);
      }
      throw AppError.badRequest("Meta authorization was denied or cancelled");
    }

    const code = params.code?.trim();
    if (!code) {
      throw AppError.badRequest("Missing authorization code");
    }

    const stateRecord = await this.stateService.consumeState({
      rawState: params.state,
      platform: "META",
    });

    const provider = this.metaProviderFactory();
    const keyRing = this.keyRingFactory();

    const shortLived = await provider.exchangeCodeForToken(code);
    const longLived = await provider.exchangeForLongLivedToken(shortLived.accessToken);

    const [identity, scopes] = await Promise.all([
      provider.getUserIdentity(longLived.accessToken),
      provider.getGrantedPermissions(longLived.accessToken),
    ]);

    const encryptedAccessToken = encryptSecret(longLived.accessToken, keyRing);

    const connection = await this.connections.upsertForOrganization(
      stateRecord.organizationId,
      stateRecord.userId,
      {
        platform: "META",
        identity,
        credentials: {
          accessToken: encryptedAccessToken,
        },
        scopes,
        ...(longLived.expiresAt !== undefined
          ? { tokenExpiresAt: longLived.expiresAt }
          : {}),
        lastVerifiedAt: new Date(),
      },
    );

    return {
      connection,
      ...(stateRecord.redirectPath !== undefined
        ? { redirectPath: stateRecord.redirectPath }
        : {}),
    };
  }

  async listConnections(
    context: OrganizationContext,
    filter: { platform?: SocialPlatform; status?: SocialConnectionStatus } = {},
  ): Promise<SocialConnectionEntity[]> {
    await this.ensureDbConnection();

    return this.connections.findAllForOrganization(context.organizationId, filter);
  }

  async markConnectionExpired(
    context: OrganizationContext,
    connectionId: string,
    lastErrorCode = "TOKEN_EXPIRED",
  ): Promise<SocialConnectionEntity> {
    await this.ensureDbConnection();

    const updated = await this.connections.updateStatusForOrganization(
      context.organizationId,
      connectionId,
      "EXPIRED",
      lastErrorCode,
    );

    if (!updated) {
      throw AppError.notFound("Social connection not found", { connectionId });
    }

    return updated;
  }

  async disconnectConnection(
    context: OrganizationContext,
    connectionId: string,
  ): Promise<SocialConnectionEntity> {
    await this.ensureDbConnection();

    const revoked = await this.connections.revokeForOrganization(
      context.organizationId,
      connectionId,
    );

    if (!revoked) {
      throw AppError.notFound("Social connection not found", { connectionId });
    }

    await this.accounts.disconnectByConnectionForOrganization(
      context.organizationId,
      connectionId,
      "CONNECTION_REVOKED",
    );

    return revoked;
  }
}

export const socialConnectionService = new SocialConnectionService();
