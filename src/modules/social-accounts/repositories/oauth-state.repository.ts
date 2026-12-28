import { Types, type Model } from "mongoose";
import { BaseRepository } from "@/modules/shared/database/base.repository";
import {
  OAuthStateModel,
  type OAuthStateDocument,
} from "@/modules/social-accounts/models/oauth-state.model";
import type {
  CreateOAuthStateInput,
  OAuthStateEntity,
  SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

function toOAuthStateEntity(doc: OAuthStateDocument): OAuthStateEntity {
  return {
    _id: doc._id.toString(),
    stateHash: doc.stateHash,
    organizationId: doc.organizationId.toString(),
    userId: doc.userId.toString(),
    platform: doc.platform,
    ...(doc.redirectPath !== undefined ? { redirectPath: doc.redirectPath } : {}),
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
  };
}

export class OAuthStateRepository extends BaseRepository<OAuthStateDocument> {
  constructor(model: Model<OAuthStateDocument> = OAuthStateModel) {
    super(model);
  }

  async createState(input: CreateOAuthStateInput): Promise<OAuthStateEntity> {
    this.assertValidId(input.organizationId);
    this.assertValidId(input.userId);

    const created = await this.create({
      stateHash: input.stateHash,
      organizationId: new Types.ObjectId(input.organizationId),
      userId: new Types.ObjectId(input.userId),
      platform: input.platform,
      ...(input.redirectPath !== undefined
        ? { redirectPath: input.redirectPath }
        : {}),
      expiresAt: input.expiresAt,
    });

    return toOAuthStateEntity(created);
  }

  /**
   * Atomically consumes a non-expired OAuth state record (single-use).
   * Explicitly enforces `expiresAt > now` rather than relying solely on MongoDB TTL timing.
   */
  async consumeValidState(
    stateHash: string,
    platform: SocialPlatform,
    now: Date = new Date(),
  ): Promise<OAuthStateEntity | null> {
    const doc = await this.model
      .findOneAndDelete({
        stateHash,
        platform,
        expiresAt: { $gt: now },
      })
      .lean<OAuthStateDocument>()
      .exec();

    return doc ? toOAuthStateEntity(doc) : null;
  }
}

export const oauthStateRepository = new OAuthStateRepository();
