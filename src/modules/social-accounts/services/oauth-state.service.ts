import { randomBytes } from "node:crypto";
import { sha256Hex } from "@/modules/shared/crypto/encryption";
import { AppError } from "@/modules/shared/errors/app-error";
import { validateData } from "@/modules/shared/validation/validate";
import {
  OAuthStateRepository,
  oauthStateRepository,
} from "@/modules/social-accounts/repositories/oauth-state.repository";
import { relativeRedirectPathSchema } from "@/modules/social-accounts/schemas/social-account.schema";
import type {
  OAuthStateEntity,
  SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

const DEFAULT_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const STATE_RANDOM_BYTES = 32;

export interface CreateOAuthStateParams {
  organizationId: string;
  userId: string;
  platform: SocialPlatform;
  redirectPath?: string;
  ttlMs?: number;
  now?: Date;
}

export interface IssuedOAuthState {
  rawState: string;
  expiresAt: Date;
}

export class OAuthStateService {
  constructor(
    private readonly repository: OAuthStateRepository = oauthStateRepository,
  ) {}

  /**
   * Generates a CSPRNG state value, persists only its SHA-256 hash,
   * and returns the raw value exclusively for the OAuth authorization redirect.
   * Never logs raw state or state hashes.
   */
  async createState(params: CreateOAuthStateParams): Promise<IssuedOAuthState> {
    const redirectPath =
      params.redirectPath !== undefined
        ? validateData(relativeRedirectPathSchema, params.redirectPath)
        : undefined;

    const ttlMs = params.ttlMs ?? DEFAULT_STATE_TTL_MS;
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
      throw AppError.badRequest("OAuth state TTL must be positive");
    }

    const now = params.now ?? new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);
    const rawState = randomBytes(STATE_RANDOM_BYTES).toString("base64url");
    const stateHash = sha256Hex(rawState);

    await this.repository.createState({
      stateHash,
      organizationId: params.organizationId,
      userId: params.userId,
      platform: params.platform,
      ...(redirectPath !== undefined ? { redirectPath } : {}),
      expiresAt,
    });

    return {
      rawState,
      expiresAt,
    };
  }

  /**
   * Atomically consumes a valid, non-expired, single-use OAuth state record.
   * Rejects blank, missing, expired, wrong-platform, or replayed states.
   */
  async consumeState(params: {
    rawState: string | undefined;
    platform: SocialPlatform;
    now?: Date;
  }): Promise<OAuthStateEntity> {
    const normalized = params.rawState?.trim();
    if (!normalized) {
      throw AppError.badRequest("Missing OAuth state");
    }

    const stateHash = sha256Hex(normalized);
    const consumed = await this.repository.consumeValidState(
      stateHash,
      params.platform,
      params.now ?? new Date(),
    );

    if (!consumed) {
      throw AppError.badRequest("Invalid or expired OAuth state");
    }

    return consumed;
  }
}

export const oauthStateService = new OAuthStateService();
