import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/modules/shared/crypto/encryption";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { OAuthStateRepository } from "@/modules/social-accounts/repositories/oauth-state.repository";
import { OAuthStateService } from "@/modules/social-accounts/services/oauth-state.service";

describe("OAuthStateService", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const now = new Date("2026-06-01T12:00:00.000Z");

  it("persists only the SHA-256 hash of generated random state", async () => {
    const createState = vi.fn().mockResolvedValue(undefined);
    const service = new OAuthStateService({
      createState,
      consumeValidState: vi.fn(),
    } as unknown as OAuthStateRepository);

    const issued = await service.createState({
      organizationId: orgId,
      userId,
      platform: "META",
      redirectPath: "/settings/social-accounts",
      ttlMs: 5 * 60 * 1000,
      now,
    });

    expect(issued.rawState.length).toBeGreaterThanOrEqual(32);
    expect(issued.expiresAt).toEqual(new Date(now.getTime() + 5 * 60 * 1000));

    const persistedArg = createState.mock.calls[0]?.[0];
    expect(persistedArg.stateHash).toBe(sha256Hex(issued.rawState));
    expect(persistedArg.stateHash).not.toBe(issued.rawState);
    expect(persistedArg.organizationId).toBe(orgId);
    expect(persistedArg.userId).toBe(userId);
    expect(persistedArg.platform).toBe("META");
    expect(persistedArg.redirectPath).toBe("/settings/social-accounts");
  });

  it("rejects unsafe redirect paths", async () => {
    const createState = vi.fn();
    const service = new OAuthStateService({
      createState,
      consumeValidState: vi.fn(),
    } as unknown as OAuthStateRepository);

    for (const redirectPath of [
      "https://evil.example/steal",
      "//evil.example/steal",
      "/settings\\evil",
      "settings/no-leading-slash",
    ]) {
      await expect(
        service.createState({
          organizationId: orgId,
          userId,
          platform: "META",
          redirectPath,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: ERROR_CODES.VALIDATION_ERROR,
      });
    }

    expect(createState).not.toHaveBeenCalled();
  });

  it("rejects missing, expired, and already-consumed (replayed) states", async () => {
    const consumeValidState = vi.fn().mockResolvedValue(null);
    const service = new OAuthStateService({
      createState: vi.fn(),
      consumeValidState,
    } as unknown as OAuthStateRepository);

    await expect(
      service.consumeState({ rawState: undefined, platform: "META", now }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });

    await expect(
      service.consumeState({ rawState: "expired_or_replayed", platform: "META", now }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });

    expect(consumeValidState).toHaveBeenCalledWith(
      sha256Hex("expired_or_replayed"),
      "META",
      now,
    );
  });
});
