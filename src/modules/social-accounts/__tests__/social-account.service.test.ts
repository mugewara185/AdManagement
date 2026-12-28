import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));

import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { MetaOAuthProvider } from "@/modules/social-accounts/providers/meta/meta.types";
import type { SocialAccountRepository } from "@/modules/social-accounts/repositories/social-account.repository";
import type { SocialConnectionService } from "@/modules/social-accounts/services/social-connection.service";
import { SocialAccountService } from "@/modules/social-accounts/services/social-account.service";
import type {
  SocialAccountEntity,
  SocialConnectionEntity,
} from "@/modules/social-accounts/types/social-account.types";

describe("SocialAccountService", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();
  const accountId = new Types.ObjectId().toString();
  const context: OrganizationContext = { organizationId: orgId, userId };
  const now = new Date("2026-06-01T00:00:00.000Z");

  const activeConnection: SocialConnectionEntity = {
    _id: connectionId,
    organizationId: orgId,
    platform: "META",
    identity: { externalUserId: "meta_1" },
    scopes: ["ads_read", "ads_management"],
    status: "ACTIVE",
    connectedBy: userId,
    createdAt: now,
    updatedAt: now,
  };

  const sampleAccount: SocialAccountEntity = {
    _id: accountId,
    organizationId: orgId,
    connectionId,
    platform: "META",
    externalAccountId: "act_12345",
    name: "Trusted Meta Name",
    currency: "INR",
    timezone: "Asia/Kolkata",
    status: "ACTIVE",
    registeredBy: userId,
    createdAt: now,
    updatedAt: now,
  };

  function createService(overrides?: {
    accounts?: Partial<SocialAccountRepository>;
    connections?: Partial<SocialConnectionService>;
    provider?: Partial<MetaOAuthProvider>;
  }) {
    const accounts = {
      findPaginatedForOrganization: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
      }),
      registerOrReactivateForOrganization: vi.fn().mockResolvedValue(sampleAccount),
      findByIdForOrganization: vi.fn().mockResolvedValue(sampleAccount),
      updateStatusForOrganization: vi.fn().mockImplementation(async (_o, _i, status, opts) => ({
        ...sampleAccount,
        status,
        ...(opts?.lastErrorCode ? { lastErrorCode: opts.lastErrorCode } : {}),
      })),
      archiveForOrganization: vi.fn().mockResolvedValue({
        ...sampleAccount,
        status: "DISCONNECTED",
        archivedAt: now,
      }),
      ...overrides?.accounts,
    } as unknown as SocialAccountRepository;

    const connections = {
      getUsableAccessTokenForOrganization: vi.fn().mockResolvedValue({
        connection: activeConnection,
        accessToken: "decrypted_internal_token",
      }),
      markConnectionExpired: vi.fn().mockResolvedValue({
        ...activeConnection,
        status: "EXPIRED",
      }),
      ...overrides?.connections,
    } as unknown as SocialConnectionService;

    const provider = {
      listAccessibleAdAccounts: vi.fn().mockResolvedValue([
        {
          externalAccountId: "act_12345",
          name: "Trusted Meta Name",
          currency: "INR",
          timezone: "Asia/Kolkata",
          accountStatus: "ACTIVE",
        },
      ]),
      getAdAccount: vi.fn().mockResolvedValue({
        externalAccountId: "act_12345",
        name: "Trusted Meta Name",
        currency: "INR",
        timezone: "Asia/Kolkata",
        accountStatus: "ACTIVE",
      }),
      ...overrides?.provider,
    } as unknown as MetaOAuthProvider;

    return {
      service: new SocialAccountService(
        accounts,
        connections,
        () => provider,
        vi.fn().mockResolvedValue(undefined),
      ),
      accounts,
      connections,
      provider,
    };
  }

  it("discovers available Meta accounts without persisting or leaking tokens", async () => {
    const { service, accounts } = createService({
      accounts: {
        findPaginatedForOrganization: vi.fn().mockResolvedValue({
          items: [sampleAccount],
          pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
        }),
      },
    });

    const result = await service.listAvailableMetaAccounts(context, connectionId);

    expect(result.connectionId).toBe(connectionId);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.alreadyRegistered).toBe(true);
    expect(JSON.stringify(result)).not.toContain("decrypted_internal_token");
    expect(accounts.registerOrReactivateForOrganization).not.toHaveBeenCalled();
  });

  it("registers an account using trusted Meta metadata and normalized ID", async () => {
    const { service, accounts, provider } = createService();

    const registered = await service.registerMetaAccount(context, {
      connectionId,
      externalAccountId: "12345",
    });

    expect(provider.getAdAccount).toHaveBeenCalledWith(
      "decrypted_internal_token",
      "act_12345",
    );
    expect(accounts.registerOrReactivateForOrganization).toHaveBeenCalledWith(
      orgId,
      userId,
      expect.objectContaining({
        connectionId,
        platform: "META",
        externalAccountId: "act_12345",
        name: "Trusted Meta Name",
        currency: "INR",
        timezone: "Asia/Kolkata",
      }),
    );
    expect(registered._id).toBe(accountId);
  });

  it("maps Meta 403 permission errors during verification to PERMISSION_LOST", async () => {
    const { service, accounts } = createService({
      provider: {
        getAdAccount: vi.fn().mockRejectedValue(
          new AppError({
            statusCode: 403,
            code: ERROR_CODES.FORBIDDEN,
            message: "Meta permissions are insufficient",
          }),
        ),
      },
    });

    const verified = await service.verifyAccount(context, accountId);

    expect(verified.status).toBe("PERMISSION_LOST");
    expect(accounts.updateStatusForOrganization).toHaveBeenCalledWith(
      orgId,
      accountId,
      "PERMISSION_LOST",
      { lastErrorCode: "PERMISSION_DENIED" },
    );
  });

  it("marks connection EXPIRED and account DISCONNECTED on Meta 401 during verification", async () => {
    const { service, connections, accounts } = createService({
      provider: {
        getAdAccount: vi.fn().mockRejectedValue(
          new AppError({
            statusCode: 401,
            code: ERROR_CODES.UNAUTHORIZED,
            message: "Meta authorization expired",
          }),
        ),
      },
    });

    const verified = await service.verifyAccount(context, accountId);

    expect(connections.markConnectionExpired).toHaveBeenCalledWith(
      context,
      connectionId,
      "TOKEN_EXPIRED",
    );
    expect(verified.status).toBe("DISCONNECTED");
    expect(accounts.updateStatusForOrganization).toHaveBeenCalledWith(
      orgId,
      accountId,
      "DISCONNECTED",
      { lastErrorCode: "TOKEN_EXPIRED" },
    );
  });

  it("rethrows transient Meta 502 errors without silently converting to DISCONNECTED", async () => {
    const { service, accounts } = createService({
      provider: {
        getAdAccount: vi.fn().mockRejectedValue(
          new AppError({
            statusCode: 502,
            code: ERROR_CODES.INTERNAL_SERVER_ERROR,
            message: "Meta service error",
          }),
        ),
      },
    });

    await expect(service.verifyAccount(context, accountId)).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(accounts.updateStatusForOrganization).not.toHaveBeenCalled();
  });

  it("archives an existing account and rejects missing/other-org accounts", async () => {
    const { service } = createService({
      accounts: {
        archiveForOrganization: vi
          .fn()
          .mockResolvedValueOnce({ ...sampleAccount, status: "DISCONNECTED", archivedAt: now })
          .mockResolvedValueOnce(null),
      },
    });

    const archived = await service.archiveAccount(context, accountId);
    expect(archived.status).toBe("DISCONNECTED");
    expect(archived.archivedAt).toEqual(now);

    await expect(service.archiveAccount(context, accountId)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  });
});
