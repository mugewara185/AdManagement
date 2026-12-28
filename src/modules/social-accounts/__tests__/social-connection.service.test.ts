import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));

import {
  decryptSecret,
  encryptSecret,
  type EncryptionKeyRing,
} from "@/modules/shared/crypto/encryption";
import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { MetaOAuthProvider } from "@/modules/social-accounts/providers/meta/meta.types";
import type { SocialAccountRepository } from "@/modules/social-accounts/repositories/social-account.repository";
import type { SocialConnectionRepository } from "@/modules/social-accounts/repositories/social-connection.repository";
import type { OAuthStateService } from "@/modules/social-accounts/services/oauth-state.service";
import { SocialConnectionService } from "@/modules/social-accounts/services/social-connection.service";
import type { SocialConnectionEntity } from "@/modules/social-accounts/types/social-account.types";

describe("SocialConnectionService", () => {
  const orgId = new Types.ObjectId().toString();
  const otherOrgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();
  const context: OrganizationContext = { organizationId: orgId, userId };
  const keyRing: EncryptionKeyRing = {
    activeKeyVersion: "v1",
    keys: { v1: randomBytes(32) },
  };

  const safeConnection: SocialConnectionEntity = {
    _id: connectionId,
    organizationId: orgId,
    platform: "META",
    identity: { externalUserId: "meta_1", displayName: "AdPilot User" },
    scopes: ["ads_read"],
    status: "ACTIVE",
    connectedBy: userId,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  function createService(overrides?: {
    connections?: Partial<SocialConnectionRepository>;
    accounts?: Partial<SocialAccountRepository>;
    stateService?: Partial<OAuthStateService>;
    provider?: Partial<MetaOAuthProvider>;
  }) {
    const connections = {
      upsertForOrganization: vi.fn().mockResolvedValue(safeConnection),
      findAllForOrganization: vi.fn().mockResolvedValue([safeConnection]),
      updateStatusForOrganization: vi.fn().mockResolvedValue({
        ...safeConnection,
        status: "EXPIRED",
      }),
      revokeForOrganization: vi.fn().mockResolvedValue({
        ...safeConnection,
        status: "REVOKED",
      }),
      ...overrides?.connections,
    } as unknown as SocialConnectionRepository;

    const accounts = {
      disconnectByConnectionForOrganization: vi.fn().mockResolvedValue(2),
      ...overrides?.accounts,
    } as unknown as SocialAccountRepository;

    const stateService = {
      createState: vi.fn().mockResolvedValue({
        rawState: "raw_state_abc",
        expiresAt: new Date("2026-06-01T00:10:00.000Z"),
      }),
      consumeState: vi.fn().mockResolvedValue({
        _id: new Types.ObjectId().toString(),
        stateHash: "hash",
        organizationId: orgId,
        userId,
        platform: "META",
        redirectPath: "/settings/accounts",
        expiresAt: new Date("2026-06-01T00:10:00.000Z"),
        createdAt: new Date("2026-06-01T00:00:00.000Z"),
      }),
      ...overrides?.stateService,
    } as unknown as OAuthStateService;

    const provider = {
      buildAuthorizationUrl: vi
        .fn()
        .mockReturnValue("https://www.facebook.com/v22.0/dialog/oauth?state=raw_state_abc"),
      exchangeCodeForToken: vi.fn().mockResolvedValue({
        accessToken: "short_lived_secret",
      }),
      exchangeForLongLivedToken: vi.fn().mockResolvedValue({
        accessToken: "long_lived_secret",
        expiresAt: new Date("2026-07-31T00:00:00.000Z"),
      }),
      getUserIdentity: vi.fn().mockResolvedValue({
        externalUserId: "meta_1",
        displayName: "AdPilot User",
      }),
      getGrantedPermissions: vi.fn().mockResolvedValue(["ads_read"]),
      ...overrides?.provider,
    } as unknown as MetaOAuthProvider;

    const service = new SocialConnectionService(
      connections,
      accounts,
      stateService,
      () => provider,
      () => keyRing,
      vi.fn().mockResolvedValue(undefined),
    );

    return { service, connections, accounts, stateService, provider };
  }

  it("initiates Meta OAuth and returns authorization URL without exposing raw secrets", async () => {
    const { service, stateService, provider } = createService();

    const result = await service.initiateMetaOAuth(context, {
      redirectPath: "/settings/accounts",
    });

    expect(stateService.createState).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: orgId,
        userId,
        platform: "META",
        redirectPath: "/settings/accounts",
      }),
    );
    expect(provider.buildAuthorizationUrl).toHaveBeenCalledWith({
      state: "raw_state_abc",
    });
    expect(result.authorizationUrl).toContain("https://www.facebook.com/");
  });

  it("completes callback using persisted state, encrypts token, and never returns credentials", async () => {
    const { service, connections } = createService();

    const result = await service.handleMetaOAuthCallback({
      code: "valid_code",
      state: "raw_state_abc",
    });

    const upsertCall = (connections.upsertForOrganization as ReturnType<typeof vi.fn>).mock
      .calls[0];
    expect(upsertCall?.[0]).toBe(orgId);
    expect(upsertCall?.[1]).toBe(userId);
    const persistedEncrypted = upsertCall?.[2].credentials.accessToken;
    expect(persistedEncrypted.algorithm).toBe("aes-256-gcm");
    expect(persistedEncrypted.ciphertext).not.toContain("long_lived_secret");
    expect(decryptSecret(persistedEncrypted, keyRing)).toBe("long_lived_secret");

    expect("credentials" in result.connection).toBe(false);
    expect(result.redirectPath).toBe("/settings/accounts");
  });

  it("consumes state and fails cleanly when Meta returns an authorization error", async () => {
    const { service, stateService, provider } = createService();

    await expect(
      service.handleMetaOAuthCallback({
        error: "access_denied",
        state: "raw_state_abc",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });

    expect(stateService.consumeState).toHaveBeenCalled();
    expect(provider.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it("revokes connection and disconnects linked SocialAccounts inside the same organization", async () => {
    const { service, connections, accounts } = createService();

    const revoked = await service.disconnectConnection(context, connectionId);

    expect(revoked.status).toBe("REVOKED");
    expect(connections.revokeForOrganization).toHaveBeenCalledWith(orgId, connectionId);
    expect(accounts.disconnectByConnectionForOrganization).toHaveBeenCalledWith(
      orgId,
      connectionId,
      "CONNECTION_REVOKED",
    );
  });

  it("enforces organization isolation on disconnect", async () => {
    const { service, accounts } = createService({
      connections: {
        revokeForOrganization: vi.fn().mockResolvedValue(null),
      },
    });

    await expect(
      service.disconnectConnection({ organizationId: otherOrgId, userId }, connectionId),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });

    expect(accounts.disconnectByConnectionForOrganization).not.toHaveBeenCalled();
  });

  it("decrypts usable access token for active connection and rejects expired/revoked connections", async () => {
    const encrypted = encryptSecret("live_internal_token", keyRing);
    const findWithCredentials = vi
      .fn()
      .mockResolvedValueOnce({
        ...safeConnection,
        credentials: { accessToken: encrypted },
      })
      .mockResolvedValueOnce({
        ...safeConnection,
        status: "EXPIRED",
        credentials: { accessToken: encrypted },
      })
      .mockResolvedValueOnce({
        ...safeConnection,
        status: "REVOKED",
      });

    const { service } = createService({
      connections: {
        findWithCredentialsByIdForOrganization: findWithCredentials,
      },
    });

    const usable = await service.getUsableAccessTokenForOrganization(orgId, connectionId);
    expect(usable.accessToken).toBe("live_internal_token");
    expect("credentials" in usable.connection).toBe(false);

    await expect(
      service.getUsableAccessTokenForOrganization(orgId, connectionId),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
    });

    await expect(
      service.getUsableAccessTokenForOrganization(orgId, connectionId),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    });
  });

  it("marks connection ERROR with safe code if linked account disconnection fails after revocation", async () => {
    const { service, connections } = createService({
      accounts: {
        disconnectByConnectionForOrganization: vi
          .fn()
          .mockRejectedValue(new Error("db write failure")),
      },
    });

    await expect(service.disconnectConnection(context, connectionId)).rejects.toMatchObject({
      statusCode: 500,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    });

    expect(connections.updateStatusForOrganization).toHaveBeenCalledWith(
      orgId,
      connectionId,
      "ERROR",
      "ACCOUNT_DISCONNECT_FAILED",
    );
  });
});
