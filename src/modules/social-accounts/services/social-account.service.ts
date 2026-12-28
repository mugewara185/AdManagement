import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import { connectToDatabase } from "@/modules/shared/database/connection";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { normalizeMetaAccountId } from "@/modules/social-accounts/providers/meta/meta.mapper";
import { createMetaProviderFromEnv } from "@/modules/social-accounts/providers/meta/meta.provider";
import type {
  MetaDiscoveredAdAccount,
  MetaOAuthProvider,
} from "@/modules/social-accounts/providers/meta/meta.types";
import {
  SocialAccountRepository,
  socialAccountRepository,
} from "@/modules/social-accounts/repositories/social-account.repository";
import {
  SocialConnectionService,
  socialConnectionService,
} from "@/modules/social-accounts/services/social-connection.service";
import type {
  ListSocialAccountsFilter,
  PaginatedSocialAccountsResult,
  SocialAccountEntity,
} from "@/modules/social-accounts/types/social-account.types";

export interface AvailableMetaAdAccount extends MetaDiscoveredAdAccount {
  alreadyRegistered: boolean;
}

export interface ListAvailableAccountsResult {
  connectionId: string;
  items: AvailableMetaAdAccount[];
}

export class SocialAccountService {
  constructor(
    private readonly accounts: SocialAccountRepository = socialAccountRepository,
    private readonly connections: SocialConnectionService = socialConnectionService,
    private readonly metaProviderFactory: () => MetaOAuthProvider = createMetaProviderFromEnv,
    private readonly ensureDbConnection: () => Promise<unknown> = connectToDatabase,
  ) {}

  async listAvailableMetaAccounts(
    context: OrganizationContext,
    connectionId: string,
  ): Promise<ListAvailableAccountsResult> {
    await this.ensureDbConnection();

    const { connection, accessToken } =
      await this.connections.getUsableAccessTokenForOrganization(
        context.organizationId,
        connectionId,
      );

    if (connection.platform !== "META") {
      throw AppError.badRequest("Connection platform is not META", {
        connectionId,
        platform: connection.platform,
      });
    }

    const provider = this.metaProviderFactory();

    let discovered: MetaDiscoveredAdAccount[];
    try {
      discovered = await provider.listAccessibleAdAccounts(accessToken);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        await this.connections
          .markConnectionExpired(context, connectionId, "TOKEN_EXPIRED")
          .catch(() => undefined);
      }
      throw error;
    }

    const existing = await this.accounts.findPaginatedForOrganization(
      context.organizationId,
      {
        platform: "META",
        includeArchived: false,
        page: 1,
        limit: 100,
      },
    );
    const registeredIds = new Set(existing.items.map((item) => item.externalAccountId));

    return {
      connectionId,
      items: discovered.map((account) => ({
        ...account,
        alreadyRegistered: registeredIds.has(account.externalAccountId),
      })),
    };
  }

  async registerMetaAccount(
    context: OrganizationContext,
    input: { connectionId: string; externalAccountId: string },
  ): Promise<SocialAccountEntity> {
    await this.ensureDbConnection();

    const normalizedAccountId = normalizeMetaAccountId(input.externalAccountId);

    const { connection, accessToken } =
      await this.connections.getUsableAccessTokenForOrganization(
        context.organizationId,
        input.connectionId,
      );

    if (connection.platform !== "META") {
      throw AppError.badRequest("Connection platform is not META", {
        connectionId: input.connectionId,
        platform: connection.platform,
      });
    }

    const provider = this.metaProviderFactory();

    let verified: MetaDiscoveredAdAccount;
    try {
      verified = await provider.getAdAccount(accessToken, normalizedAccountId);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        await this.connections
          .markConnectionExpired(context, input.connectionId, "TOKEN_EXPIRED")
          .catch(() => undefined);
      }
      throw error;
    }

    const now = new Date();
    const account = await this.accounts.registerOrReactivateForOrganization(
      context.organizationId,
      context.userId,
      {
        connectionId: input.connectionId,
        platform: "META",
        externalAccountId: verified.externalAccountId,
        name: verified.name,
        ...(verified.currency !== undefined ? { currency: verified.currency } : {}),
        ...(verified.timezone !== undefined ? { timezone: verified.timezone } : {}),
        lastVerifiedAt: now,
      },
    );

    if (verified.accountStatus === "DISABLED") {
      const disabled = await this.accounts.updateStatusForOrganization(
        context.organizationId,
        account._id,
        "DISABLED",
        {
          lastErrorCode: "PLATFORM_ACCOUNT_DISABLED",
          lastVerifiedAt: now,
        },
      );
      if (disabled) {
        return disabled;
      }
    }

    return account;
  }

  async listAccounts(
    context: OrganizationContext,
    filter: ListSocialAccountsFilter,
  ): Promise<PaginatedSocialAccountsResult> {
    await this.ensureDbConnection();
    return this.accounts.findPaginatedForOrganization(context.organizationId, filter);
  }

  async getAccountById(
    context: OrganizationContext,
    id: string,
  ): Promise<SocialAccountEntity> {
    await this.ensureDbConnection();

    const account = await this.accounts.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!account) {
      throw AppError.notFound("Social account not found", { id });
    }

    return account;
  }

  async verifyAccount(
    context: OrganizationContext,
    id: string,
  ): Promise<SocialAccountEntity> {
    await this.ensureDbConnection();

    const account = await this.accounts.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!account) {
      throw AppError.notFound("Social account not found", { id });
    }

    let accessToken: string;
    try {
      const usable = await this.connections.getUsableAccessTokenForOrganization(
        context.organizationId,
        account.connectionId,
      );
      accessToken = usable.accessToken;
    } catch (error) {
      if (error instanceof AppError) {
        const errorCode =
          error.statusCode === 401
            ? "TOKEN_EXPIRED"
            : error.statusCode === 404
              ? "CONNECTION_NOT_FOUND"
              : "CONNECTION_REVOKED";

        const updated = await this.accounts.updateStatusForOrganization(
          context.organizationId,
          id,
          "DISCONNECTED",
          { lastErrorCode: errorCode },
        );
        if (updated) {
          return updated;
        }
      }
      throw error;
    }

    const provider = this.metaProviderFactory();

    try {
      const verified = await provider.getAdAccount(
        accessToken,
        account.externalAccountId,
      );
      const nextStatus = verified.accountStatus;
      const updated = await this.accounts.updateStatusForOrganization(
        context.organizationId,
        id,
        nextStatus,
        {
          lastVerifiedAt: new Date(),
          ...(nextStatus === "DISABLED"
            ? { lastErrorCode: "PLATFORM_ACCOUNT_DISABLED" }
            : {}),
        },
      );
      return updated ?? account;
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        await this.connections
          .markConnectionExpired(context, account.connectionId, "TOKEN_EXPIRED")
          .catch(() => undefined);

        const updated = await this.accounts.updateStatusForOrganization(
          context.organizationId,
          id,
          "DISCONNECTED",
          { lastErrorCode: "TOKEN_EXPIRED" },
        );
        return updated ?? account;
      }

      if (error instanceof AppError && error.code === ERROR_CODES.FORBIDDEN) {
        const updated = await this.accounts.updateStatusForOrganization(
          context.organizationId,
          id,
          "PERMISSION_LOST",
          { lastErrorCode: "PERMISSION_DENIED" },
        );
        return updated ?? account;
      }

      // Do not silently turn transient/server errors into DISCONNECTED.
      throw error;
    }
  }

  async archiveAccount(
    context: OrganizationContext,
    id: string,
  ): Promise<SocialAccountEntity> {
    await this.ensureDbConnection();

    const archived = await this.accounts.archiveForOrganization(
      context.organizationId,
      id,
    );

    if (!archived) {
      throw AppError.notFound("Social account not found", { id });
    }

    return archived;
  }
}

export const socialAccountService = new SocialAccountService();
