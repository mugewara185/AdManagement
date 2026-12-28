import { Types, type Model } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { OAuthStateDocument } from "@/modules/social-accounts/models/oauth-state.model";
import type { SocialAccountDocument } from "@/modules/social-accounts/models/social-account.model";
import type { SocialConnectionDocument } from "@/modules/social-accounts/models/social-connection.model";
import { OAuthStateRepository } from "@/modules/social-accounts/repositories/oauth-state.repository";
import { SocialAccountRepository } from "@/modules/social-accounts/repositories/social-account.repository";
import { SocialConnectionRepository } from "@/modules/social-accounts/repositories/social-connection.repository";

function createQueryChain<T>() {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn<() => Promise<T | null>>(),
  };
}

describe("Social Account repositories", () => {
  const orgId = new Types.ObjectId().toString();
  const otherOrgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();
  const accountId = new Types.ObjectId().toString();
  const now = new Date("2026-06-01T00:00:00.000Z");

  const sampleEncrypted = {
    algorithm: "aes-256-gcm" as const,
    keyVersion: "v1",
    iv: Buffer.alloc(12, 1).toString("base64"),
    authTag: Buffer.alloc(16, 2).toString("base64"),
    ciphertext: Buffer.from("secret").toString("base64"),
  };

  const sampleConnectionDoc: SocialConnectionDocument = {
    _id: new Types.ObjectId(connectionId),
    organizationId: new Types.ObjectId(orgId),
    platform: "META",
    identity: { externalUserId: "meta-user-1", displayName: "AdPilot Tester" },
    credentials: { accessToken: sampleEncrypted },
    scopes: ["ads_read"],
    status: "ACTIVE",
    connectedBy: new Types.ObjectId(userId),
    createdAt: now,
    updatedAt: now,
  };

  const sampleAccountDoc: SocialAccountDocument = {
    _id: new Types.ObjectId(accountId),
    organizationId: new Types.ObjectId(orgId),
    connectionId: new Types.ObjectId(connectionId),
    platform: "META",
    externalAccountId: "act_123456",
    name: "Primary INR Account",
    currency: "INR",
    timezone: "Asia/Kolkata",
    status: "ACTIVE",
    registeredBy: new Types.ObjectId(userId),
    createdAt: now,
    updatedAt: now,
  };

  describe("SocialConnectionRepository", () => {
    it("excludes credentials from public entity reads and selects them only in the internal method", async () => {
      const chain = createQueryChain<SocialConnectionDocument>();
      chain.exec
        .mockResolvedValueOnce(sampleConnectionDoc)
        .mockResolvedValueOnce(sampleConnectionDoc);

      const rawModel = {
        findOne: vi.fn((_filter?: Record<string, unknown>) => chain),
      };
      const repo = new SocialConnectionRepository(
        rawModel as unknown as Model<SocialConnectionDocument>,
      );

      const safe = await repo.findByIdForOrganization(orgId, connectionId);
      expect(rawModel.findOne).toHaveBeenCalledWith({
        _id: connectionId,
        organizationId: orgId,
      });
      expect(chain.select).not.toHaveBeenCalled();
      expect("credentials" in (safe ?? {})).toBe(false);

      const withCreds = await repo.findWithCredentialsByIdForOrganization(
        orgId,
        connectionId,
      );
      expect(chain.select).toHaveBeenCalledWith("+credentials");
      expect(withCreds?.credentials?.accessToken).toEqual(sampleEncrypted);
    });
  });

  describe("SocialAccountRepository", () => {
    it("rejects registering an account with a connection owned by another organization", async () => {
      const rawModel = {
        findOne: vi.fn(),
        create: vi.fn(),
      };
      const connectionRepo = {
        findByIdForOrganization: vi.fn().mockResolvedValue(null),
      } as unknown as SocialConnectionRepository;

      const repo = new SocialAccountRepository(
        rawModel as unknown as Model<SocialAccountDocument>,
        connectionRepo,
      );

      await expect(
        repo.registerOrReactivateForOrganization(otherOrgId, userId, {
          connectionId,
          platform: "META",
          externalAccountId: "act_123456",
          name: "Unauthorized Account",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: ERROR_CODES.NOT_FOUND,
      });

      expect(rawModel.create).not.toHaveBeenCalled();
    });

    it("registers a new account when organization and platform match", async () => {
      const findChain = createQueryChain<SocialAccountDocument>();
      findChain.exec.mockResolvedValueOnce(null);

      const rawModel = {
        findOne: vi.fn(() => findChain),
        create: vi.fn().mockResolvedValueOnce({
          toObject: () => sampleAccountDoc,
        }),
      };
      const connectionRepo = {
        findByIdForOrganization: vi.fn().mockResolvedValue({
          _id: connectionId,
          organizationId: orgId,
          platform: "META",
        }),
      } as unknown as SocialConnectionRepository;

      const repo = new SocialAccountRepository(
        rawModel as unknown as Model<SocialAccountDocument>,
        connectionRepo,
      );

      const created = await repo.registerOrReactivateForOrganization(orgId, userId, {
        connectionId,
        platform: "META",
        externalAccountId: "act_123456",
        name: "Primary INR Account",
      });

      expect(created._id).toBe(accountId);
      expect(created.platform).toBe("META");
      expect(rawModel.create).toHaveBeenCalledTimes(1);
    });

    it("rejects registering an account when connection platform differs from account platform", async () => {
      const rawModel = {
        findOne: vi.fn(),
        findOneAndUpdate: vi.fn(),
        create: vi.fn(),
      };
      const connectionRepo = {
        findByIdForOrganization: vi.fn().mockResolvedValue({
          _id: connectionId,
          organizationId: orgId,
          platform: "GOOGLE_ADS",
        }),
      } as unknown as SocialConnectionRepository;

      const repo = new SocialAccountRepository(
        rawModel as unknown as Model<SocialAccountDocument>,
        connectionRepo,
      );

      await expect(
        repo.registerOrReactivateForOrganization(orgId, userId, {
          connectionId,
          platform: "META",
          externalAccountId: "act_123456",
          name: "Mismatched Account",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: ERROR_CODES.BAD_REQUEST,
      });

      expect(rawModel.findOne).not.toHaveBeenCalled();
      expect(rawModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(rawModel.create).not.toHaveBeenCalled();
    });

    it("throws 409 CONFLICT when registering a duplicate active account in the same organization", async () => {
      const chain = createQueryChain<SocialAccountDocument>();
      chain.exec.mockResolvedValueOnce(sampleAccountDoc);

      const rawModel = {
        findOne: vi.fn((_filter?: Record<string, unknown>) => chain),
        create: vi.fn(),
      };
      const connectionRepo = {
        findByIdForOrganization: vi.fn().mockResolvedValue({
          _id: connectionId,
          organizationId: orgId,
          platform: "META",
        }),
      } as unknown as SocialConnectionRepository;

      const repo = new SocialAccountRepository(
        rawModel as unknown as Model<SocialAccountDocument>,
        connectionRepo,
      );

      await expect(
        repo.registerOrReactivateForOrganization(orgId, userId, {
          connectionId,
          platform: "META",
          externalAccountId: "act_123456",
          name: "Primary INR Account",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: ERROR_CODES.CONFLICT,
      });
    });

    it("reactivates an archived account while preserving its existing document ID", async () => {
      const archivedDoc: SocialAccountDocument = {
        ...sampleAccountDoc,
        status: "DISCONNECTED",
        archivedAt: new Date("2026-06-02T00:00:00.000Z"),
      };
      const findChain = createQueryChain<SocialAccountDocument>();
      findChain.exec.mockResolvedValueOnce(archivedDoc);

      const updateChain = createQueryChain<SocialAccountDocument>();
      updateChain.exec.mockResolvedValueOnce(sampleAccountDoc);

      const rawModel = {
        findOne: vi.fn(() => findChain),
        findOneAndUpdate: vi.fn(() => updateChain),
        create: vi.fn(),
      };
      const connectionRepo = {
        findByIdForOrganization: vi.fn().mockResolvedValue({
          _id: connectionId,
          organizationId: orgId,
          platform: "META",
        }),
      } as unknown as SocialConnectionRepository;

      const repo = new SocialAccountRepository(
        rawModel as unknown as Model<SocialAccountDocument>,
        connectionRepo,
      );

      const reactivated = await repo.registerOrReactivateForOrganization(orgId, userId, {
        connectionId,
        platform: "META",
        externalAccountId: "act_123456",
        name: "Primary INR Account",
      });

      expect(reactivated._id).toBe(accountId);
      expect(reactivated.status).toBe("ACTIVE");
      expect(reactivated.archivedAt).toBeUndefined();
      expect(rawModel.create).not.toHaveBeenCalled();
    });
  });

  describe("OAuthStateRepository", () => {
    it("atomically consumes only non-expired state records matching hash and platform", async () => {
      const chain = createQueryChain<OAuthStateDocument>();
      chain.exec.mockResolvedValueOnce(null);

      const rawModel = {
        findOneAndDelete: vi.fn((_filter?: Record<string, unknown>) => chain),
      };
      const repo = new OAuthStateRepository(
        rawModel as unknown as Model<OAuthStateDocument>,
      );

      const result = await repo.consumeValidState("hash123", "META", now);

      expect(rawModel.findOneAndDelete).toHaveBeenCalledWith({
        stateHash: "hash123",
        platform: "META",
        expiresAt: { $gt: now },
      });
      expect(result).toBeNull();
    });
  });
});
