import { Types, type FilterQuery, type Model } from "mongoose";
import { BaseRepository } from "@/modules/shared/database/base.repository";
import { AppError } from "@/modules/shared/errors/app-error";
import {
  SocialAccountModel,
  type SocialAccountDocument,
} from "@/modules/social-accounts/models/social-account.model";
import {
  SocialConnectionRepository,
  socialConnectionRepository,
} from "@/modules/social-accounts/repositories/social-connection.repository";
import type {
  ListSocialAccountsFilter,
  PaginatedSocialAccountsResult,
  RegisterSocialAccountInput,
  SocialAccountEntity,
  SocialAccountStatus,
} from "@/modules/social-accounts/types/social-account.types";

function toAccountEntity(doc: SocialAccountDocument): SocialAccountEntity {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    connectionId: doc.connectionId.toString(),
    platform: doc.platform,
    externalAccountId: doc.externalAccountId,
    name: doc.name,
    ...(doc.currency !== undefined ? { currency: doc.currency } : {}),
    ...(doc.timezone !== undefined ? { timezone: doc.timezone } : {}),
    status: doc.status,
    ...(doc.lastVerifiedAt !== undefined ? { lastVerifiedAt: doc.lastVerifiedAt } : {}),
    ...(doc.lastErrorCode !== undefined ? { lastErrorCode: doc.lastErrorCode } : {}),
    registeredBy: doc.registeredBy.toString(),
    ...(doc.archivedAt !== undefined ? { archivedAt: doc.archivedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class SocialAccountRepository extends BaseRepository<SocialAccountDocument> {
  constructor(
    model: Model<SocialAccountDocument> = SocialAccountModel,
    private readonly connections: SocialConnectionRepository = socialConnectionRepository,
  ) {
    super(model);
  }

  /**
   * Registers a verified advertising account under an organization, or reactivates
   * an archived record for the same (organizationId, platform, externalAccountId)
   * while preserving its existing `_id`.
   */
  async registerOrReactivateForOrganization(
    organizationId: string,
    registeredBy: string,
    input: RegisterSocialAccountInput,
  ): Promise<SocialAccountEntity> {
    this.assertValidId(organizationId);
    this.assertValidId(registeredBy);
    this.assertValidId(input.connectionId);

    const connection = await this.connections.findByIdForOrganization(
      organizationId,
      input.connectionId,
    );

    if (!connection) {
      throw AppError.notFound("Social connection not found for organization", {
        connectionId: input.connectionId,
      });
    }

    if (connection.platform !== input.platform) {
      throw AppError.badRequest(
        "Social connection platform does not match account platform",
        {
          connectionId: input.connectionId,
          connectionPlatform: connection.platform,
          accountPlatform: input.platform,
        },
      );
    }

    const existing = await this.model
      .findOne({
        organizationId: new Types.ObjectId(organizationId),
        platform: input.platform,
        externalAccountId: input.externalAccountId,
      })
      .lean<SocialAccountDocument>()
      .exec();

    if (existing) {
      if (!existing.archivedAt) {
        throw AppError.conflict("Social account is already registered", {
          externalAccountId: input.externalAccountId,
        });
      }

      const reactivated = await this.model
        .findOneAndUpdate(
          {
            _id: existing._id,
            organizationId: new Types.ObjectId(organizationId),
          },
          {
            $set: {
              connectionId: new Types.ObjectId(input.connectionId),
              name: input.name,
              status: "ACTIVE",
              registeredBy: new Types.ObjectId(registeredBy),
              ...(input.currency !== undefined ? { currency: input.currency } : {}),
              ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
              ...(input.lastVerifiedAt !== undefined
                ? { lastVerifiedAt: input.lastVerifiedAt }
                : {}),
            },
            $unset: {
              archivedAt: 1,
              lastErrorCode: 1,
            },
          },
          {
            new: true,
            runValidators: true,
          },
        )
        .lean<SocialAccountDocument>()
        .exec();

      if (!reactivated) {
        throw AppError.notFound("Social account not found for reactivation", {
          id: existing._id.toString(),
        });
      }

      return toAccountEntity(reactivated);
    }

    const created = await this.create({
      organizationId: new Types.ObjectId(organizationId),
      connectionId: new Types.ObjectId(input.connectionId),
      platform: input.platform,
      externalAccountId: input.externalAccountId,
      name: input.name,
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      status: "ACTIVE",
      ...(input.lastVerifiedAt !== undefined
        ? { lastVerifiedAt: input.lastVerifiedAt }
        : {}),
      registeredBy: new Types.ObjectId(registeredBy),
    });

    return toAccountEntity(created);
  }

  async findByIdForOrganization(
    organizationId: string,
    id: string,
  ): Promise<SocialAccountEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const doc = await this.model
      .findOne({ _id: id, organizationId })
      .lean<SocialAccountDocument>()
      .exec();

    return doc ? toAccountEntity(doc) : null;
  }

  async findPaginatedForOrganization(
    organizationId: string,
    filter: ListSocialAccountsFilter,
  ): Promise<PaginatedSocialAccountsResult> {
    this.assertValidId(organizationId);

    const queryFilter: FilterQuery<SocialAccountDocument> = {
      organizationId: new Types.ObjectId(organizationId),
    };

    if (!filter.includeArchived) {
      queryFilter.archivedAt = { $exists: false };
    }

    if (filter.platform) {
      queryFilter.platform = filter.platform;
    }

    if (filter.status) {
      queryFilter.status = filter.status;
    }

    const skip = (filter.page - 1) * filter.limit;

    const [docs, total] = await Promise.all([
      this.find(queryFilter, {
        sort: { createdAt: -1 },
        skip,
        limit: filter.limit,
      }),
      this.model.countDocuments(queryFilter).exec(),
    ]);

    return {
      items: docs.map(toAccountEntity),
      pagination: {
        page: filter.page,
        limit: filter.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / filter.limit),
      },
    };
  }

  async updateStatusForOrganization(
    organizationId: string,
    id: string,
    status: SocialAccountStatus,
    options: { lastErrorCode?: string; lastVerifiedAt?: Date } = {},
  ): Promise<SocialAccountEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const setFields: Record<string, unknown> = { status };
    const unsetFields: Record<string, 1> = {};

    if (options.lastVerifiedAt !== undefined) {
      setFields.lastVerifiedAt = options.lastVerifiedAt;
    }

    if (options.lastErrorCode !== undefined) {
      setFields.lastErrorCode = options.lastErrorCode;
    } else {
      unsetFields.lastErrorCode = 1;
    }

    const updated = await this.model
      .findOneAndUpdate(
        { _id: id, organizationId },
        {
          $set: setFields,
          ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .lean<SocialAccountDocument>()
      .exec();

    return updated ? toAccountEntity(updated) : null;
  }

  async archiveForOrganization(
    organizationId: string,
    id: string,
    archivedAt: Date = new Date(),
  ): Promise<SocialAccountEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const archived = await this.model
      .findOneAndUpdate(
        {
          _id: id,
          organizationId,
          archivedAt: { $exists: false },
        },
        {
          $set: {
            status: "DISCONNECTED",
            archivedAt,
          },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .lean<SocialAccountDocument>()
      .exec();

    if (archived) {
      return toAccountEntity(archived);
    }

    return this.findByIdForOrganization(organizationId, id);
  }

  async disconnectByConnectionForOrganization(
    organizationId: string,
    connectionId: string,
    lastErrorCode = "CONNECTION_REVOKED",
  ): Promise<number> {
    this.assertValidId(organizationId);
    this.assertValidId(connectionId);

    const result = await this.model
      .updateMany(
        {
          organizationId: new Types.ObjectId(organizationId),
          connectionId: new Types.ObjectId(connectionId),
          archivedAt: { $exists: false },
        },
        {
          $set: {
            status: "DISCONNECTED",
            lastErrorCode,
          },
        },
      )
      .exec();

    return result.modifiedCount ?? 0;
  }
}

export const socialAccountRepository = new SocialAccountRepository();
