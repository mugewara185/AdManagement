import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import {
  decryptSecret,
  encryptSecret,
  getEncryptionKeyRingFromEnv,
  type EncryptionKeyRing,
} from "@/modules/shared/crypto/encryption";
import { connectToDatabase } from "@/modules/shared/database/connection";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { logger } from "@/modules/shared/logging/logger";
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

  /**
   * Internal server-only helper to retrieve and decrypt a usable access token
   * for an organization-owned connection. Never expose the returned token to
   * controllers or clients.
   */
  async getUsableAccessTokenForOrganization(
    organizationId: string,
    connectionId: string,
  ): Promise<{ connection: SocialConnectionEntity; accessToken: string }> {
    await this.ensureDbConnection();

    const record = await this.connections.findWithCredentialsByIdForOrganization(
      organizationId,
      connectionId,
    );

    if (!record) {
      throw AppError.notFound("Social connection not found", { connectionId });
    }

    if (record.status === "EXPIRED") {
      throw new AppError({
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
        message: "Social connection token has expired; please reconnect",
        details: { connectionId },
      });
    }

    if (record.status !== "ACTIVE") {
      throw AppError.conflict(
        `Social connection is not active (status: ${record.status})`,
        { connectionId, status: record.status },
      );
    }

    if (record.tokenExpiresAt && record.tokenExpiresAt.getTime() <= Date.now()) {
      await this.connections.updateStatusForOrganization(
        organizationId,
        connectionId,
        "EXPIRED",
        "TOKEN_EXPIRED",
      );
      throw new AppError({
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
        message: "Social connection token has expired; please reconnect",
        details: { connectionId },
      });
    }

    const encryptedAccessToken = record.credentials?.accessToken;
    if (!encryptedAccessToken) {
      throw AppError.conflict("Social connection has no usable credentials", {
        connectionId,
      });
    }

    const accessToken = decryptSecret(encryptedAccessToken, this.keyRingFactory());
    const { credentials: _credentials, ...safeConnection } = record;

    return {
      connection: safeConnection,
      accessToken,
    };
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

    try {
      await this.accounts.disconnectByConnectionForOrganization(
        context.organizationId,
        connectionId,
        "CONNECTION_REVOKED",
      );
    } catch (error) {
      logger.error("Failed to disconnect linked social accounts after revocation", {
        organizationId: context.organizationId,
        connectionId,
        error,
      });

      // Keep credentials unset and mark connection ERROR so callers can safely retry
      // disconnectConnection() to finish propagating account disconnection.
      await this.connections
        .updateStatusForOrganization(
          context.organizationId,
          connectionId,
          "ERROR",
          "ACCOUNT_DISCONNECT_FAILED",
        )
        .catch(() => undefined);

      throw new AppError({
        statusCode: 500,
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message:
          "Connection credentials were revoked, but linked accounts could not be disconnected. Please retry disconnect.",
        details: { connectionId },
      });
    }

    return revoked;
  }
}

export const socialConnectionService = new SocialConnectionService();
