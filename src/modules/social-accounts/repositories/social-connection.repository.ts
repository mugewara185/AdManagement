import { Types, type FilterQuery, type Model } from "mongoose";
import { BaseRepository } from "@/modules/shared/database/base.repository";
import {
  SocialConnectionModel,
  type SocialConnectionDocument,
} from "@/modules/social-accounts/models/social-connection.model";
import type {
  SocialConnectionEntity,
  SocialConnectionStatus,
  SocialConnectionWithCredentials,
  SocialPlatform,
  UpsertSocialConnectionInput,
} from "@/modules/social-accounts/types/social-account.types";

function toConnectionEntity(doc: SocialConnectionDocument): SocialConnectionEntity {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    platform: doc.platform,
    identity: {
      externalUserId: doc.identity.externalUserId,
      ...(doc.identity.displayName !== undefined
        ? { displayName: doc.identity.displayName }
        : {}),
    },
    scopes: [...doc.scopes],
    status: doc.status,
    ...(doc.tokenExpiresAt !== undefined ? { tokenExpiresAt: doc.tokenExpiresAt } : {}),
    ...(doc.dataAccessExpiresAt !== undefined
      ? { dataAccessExpiresAt: doc.dataAccessExpiresAt }
      : {}),
    ...(doc.lastVerifiedAt !== undefined ? { lastVerifiedAt: doc.lastVerifiedAt } : {}),
    ...(doc.lastErrorCode !== undefined ? { lastErrorCode: doc.lastErrorCode } : {}),
    connectedBy: doc.connectedBy.toString(),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class SocialConnectionRepository extends BaseRepository<SocialConnectionDocument> {
  constructor(model: Model<SocialConnectionDocument> = SocialConnectionModel) {
    super(model);
  }

  async upsertForOrganization(
    organizationId: string,
    connectedBy: string,
    input: UpsertSocialConnectionInput,
  ): Promise<SocialConnectionEntity> {
    this.assertValidId(organizationId);
    this.assertValidId(connectedBy);

    const updated = await this.model
      .findOneAndUpdate(
        {
          organizationId: new Types.ObjectId(organizationId),
          platform: input.platform,
          "identity.externalUserId": input.identity.externalUserId,
        },
        {
          $set: {
            identity: input.identity,
            credentials: input.credentials,
            scopes: input.scopes,
            status: "ACTIVE",
            connectedBy: new Types.ObjectId(connectedBy),
            ...(input.tokenExpiresAt !== undefined
              ? { tokenExpiresAt: input.tokenExpiresAt }
              : {}),
            ...(input.dataAccessExpiresAt !== undefined
              ? { dataAccessExpiresAt: input.dataAccessExpiresAt }
              : {}),
            ...(input.lastVerifiedAt !== undefined
              ? { lastVerifiedAt: input.lastVerifiedAt }
              : {}),
          },
          $unset: {
            lastErrorCode: 1,
          },
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      )
      .lean<SocialConnectionDocument>()
      .exec();

    return toConnectionEntity(updated);
  }

  async findByIdForOrganization(
    organizationId: string,
    id: string,
  ): Promise<SocialConnectionEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const doc = await this.model
      .findOne({ _id: id, organizationId })
      .lean<SocialConnectionDocument>()
      .exec();

    return doc ? toConnectionEntity(doc) : null;
  }

  /**
   * Internal server-only method. Explicitly opts in to selecting encrypted credentials.
   * Never expose the returned `credentials` field in API responses or logs.
   */
  async findWithCredentialsByIdForOrganization(
    organizationId: string,
    id: string,
  ): Promise<SocialConnectionWithCredentials | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const doc = await this.model
      .findOne({ _id: id, organizationId })
      .select("+credentials")
      .lean<SocialConnectionDocument>()
      .exec();

    if (!doc) {
      return null;
    }

    return {
      ...toConnectionEntity(doc),
      ...(doc.credentials !== undefined ? { credentials: doc.credentials } : {}),
    };
  }

  async findAllForOrganization(
    organizationId: string,
    filter: { platform?: SocialPlatform; status?: SocialConnectionStatus } = {},
  ): Promise<SocialConnectionEntity[]> {
    this.assertValidId(organizationId);

    const queryFilter: FilterQuery<SocialConnectionDocument> = {
      organizationId: new Types.ObjectId(organizationId),
      ...(filter.platform ? { platform: filter.platform } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const docs = await this.find(queryFilter, { sort: { createdAt: -1 } });
    return docs.map(toConnectionEntity);
  }

  async updateStatusForOrganization(
    organizationId: string,
    id: string,
    status: SocialConnectionStatus,
    lastErrorCode?: string,
  ): Promise<SocialConnectionEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const update = lastErrorCode
      ? { $set: { status, lastErrorCode } }
      : { $set: { status }, $unset: { lastErrorCode: 1 } };

    const updated = await this.model
      .findOneAndUpdate({ _id: id, organizationId }, update, {
        new: true,
        runValidators: true,
      })
      .lean<SocialConnectionDocument>()
      .exec();

    return updated ? toConnectionEntity(updated) : null;
  }

  async revokeForOrganization(
    organizationId: string,
    id: string,
  ): Promise<SocialConnectionEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const updated = await this.model
      .findOneAndUpdate(
        { _id: id, organizationId },
        {
          $set: { status: "REVOKED" },
          $unset: { credentials: 1 },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .lean<SocialConnectionDocument>()
      .exec();

    return updated ? toConnectionEntity(updated) : null;
  }
}

export const socialConnectionRepository = new SocialConnectionRepository();
