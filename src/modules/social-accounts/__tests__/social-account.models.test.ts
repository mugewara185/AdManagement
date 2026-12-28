import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { OAuthStateModel } from "@/modules/social-accounts/models/oauth-state.model";
import { SocialAccountModel } from "@/modules/social-accounts/models/social-account.model";
import { SocialConnectionModel } from "@/modules/social-accounts/models/social-connection.model";

describe("Social Account Mongoose models", () => {
  const orgId = new Types.ObjectId();
  const userId = new Types.ObjectId();
  const connectionId = new Types.ObjectId();

  it("enforces required fields, enums, and select: false on SocialConnection credentials", () => {
    const invalid = new SocialConnectionModel({
      organizationId: orgId,
      platform: "UNSUPPORTED_PLATFORM",
      status: "UNKNOWN_STATUS",
    });

    const err = invalid.validateSync();
    expect(err?.errors.platform).toBeDefined();
    expect(err?.errors.status).toBeDefined();
    expect(err?.errors.identity).toBeDefined();
    expect(err?.errors.connectedBy).toBeDefined();

    const credentialsPath = SocialConnectionModel.schema.path("credentials") as {
      options?: { select?: boolean };
    };
    expect(credentialsPath?.options?.select).toBe(false);

    const indexes = SocialConnectionModel.schema.indexes();
    expect(indexes).toContainEqual([
      { organizationId: 1, platform: 1, "identity.externalUserId": 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });

  it("enforces required fields, enums, and indexes on SocialAccount", () => {
    const invalid = new SocialAccountModel({
      organizationId: orgId,
      connectionId,
      platform: "INVALID",
      status: "INVALID",
      currency: "inr",
    });

    const err = invalid.validateSync();
    expect(err?.errors.platform).toBeDefined();
    expect(err?.errors.status).toBeDefined();
    expect(err?.errors.externalAccountId).toBeDefined();
    expect(err?.errors.name).toBeDefined();
    expect(err?.errors.registeredBy).toBeDefined();

    const indexes = SocialAccountModel.schema.indexes();
    expect(indexes).toContainEqual([
      { organizationId: 1, platform: 1, externalAccountId: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes).toContainEqual([
      { organizationId: 1, status: 1, createdAt: -1 },
      expect.any(Object),
    ]);
    expect(indexes).toContainEqual([{ connectionId: 1 }, expect.any(Object)]);
  });

  it("enforces unique stateHash and TTL expiresAt indexes on OAuthState", () => {
    const invalid = new OAuthStateModel({
      organizationId: orgId,
      userId,
      platform: "META",
    });

    const err = invalid.validateSync();
    expect(err?.errors.stateHash).toBeDefined();
    expect(err?.errors.expiresAt).toBeDefined();

    const indexes = OAuthStateModel.schema.indexes();
    expect(indexes).toContainEqual([
      { stateHash: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes).toContainEqual([
      { expiresAt: 1 },
      expect.objectContaining({ expireAfterSeconds: 0 }),
    ]);
  });
});
