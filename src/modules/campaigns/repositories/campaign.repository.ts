import { Types, type FilterQuery, type Model, type UpdateQuery } from "mongoose";
import { BaseRepository } from "@/modules/shared/database/base.repository";
import {
  CampaignModel,
  type CampaignDocument,
} from "@/modules/campaigns/models/campaign.model";
import type {
  CampaignEntity,
  CreateCampaignInput,
  ListCampaignsFilter,
  PaginatedCampaignsResult,
} from "@/modules/campaigns/types/campaign.types";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toCampaignEntity(doc: CampaignDocument): CampaignEntity {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    name: doc.name,
    ...(doc.description !== undefined ? { description: doc.description } : {}),
    objective: doc.objective,
    budget: {
      amount: doc.budget.amount,
      currency: doc.budget.currency,
    },
    ...(doc.startDate !== undefined ? { startDate: doc.startDate } : {}),
    ...(doc.endDate !== undefined ? { endDate: doc.endDate } : {}),
    status: doc.status,
    createdBy: doc.createdBy.toString(),
    ...(doc.updatedBy !== undefined ? { updatedBy: doc.updatedBy.toString() } : {}),
    ...(doc.archivedAt !== undefined ? { archivedAt: doc.archivedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class CampaignRepository extends BaseRepository<CampaignDocument> {
  constructor(model: Model<CampaignDocument> = CampaignModel) {
    super(model);
  }

  async createForOrganization(
    organizationId: string,
    createdBy: string,
    input: CreateCampaignInput,
  ): Promise<CampaignEntity> {
    this.assertValidId(organizationId);
    this.assertValidId(createdBy);

    const created = await this.create({
      organizationId: new Types.ObjectId(organizationId),
      createdBy: new Types.ObjectId(createdBy),
      name: input.name,
      ...(input.description !== undefined ? { description: input.description } : {}),
      objective: input.objective,
      budget: input.budget,
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
      status: "DRAFT",
    });

    return toCampaignEntity(created);
  }

  async findByIdForOrganization(
    organizationId: string,
    id: string,
  ): Promise<CampaignEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const doc = await this.model
      .findOne({ _id: id, organizationId })
      .lean<CampaignDocument>()
      .exec();

    return doc ? toCampaignEntity(doc) : null;
  }

  async findPaginatedForOrganization(
    organizationId: string,
    filter: ListCampaignsFilter,
  ): Promise<PaginatedCampaignsResult> {
    this.assertValidId(organizationId);

    const queryFilter: FilterQuery<CampaignDocument> = {
      organizationId: new Types.ObjectId(organizationId),
    };

    if (filter.status) {
      if (filter.status === "ARCHIVED" && !filter.includeArchived) {
        return {
          items: [],
          pagination: {
            page: filter.page,
            limit: filter.limit,
            total: 0,
            totalPages: 0,
          },
        };
      }
      queryFilter.status = filter.status;
    } else if (!filter.includeArchived) {
      queryFilter.status = { $ne: "ARCHIVED" };
    }

    if (filter.objective) {
      queryFilter.objective = filter.objective;
    }

    if (filter.search) {
      const pattern = new RegExp(escapeRegex(filter.search), "i");
      queryFilter.$or = [{ name: pattern }, { description: pattern }];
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
      items: docs.map(toCampaignEntity),
      pagination: {
        page: filter.page,
        limit: filter.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / filter.limit),
      },
    };
  }

  async updateByIdForOrganization(
    organizationId: string,
    id: string,
    update: UpdateQuery<CampaignDocument>,
  ): Promise<CampaignEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);

    const updated = await this.model
      .findOneAndUpdate({ _id: id, organizationId }, update, {
        new: true,
        runValidators: true,
      })
      .lean<CampaignDocument>()
      .exec();

    return updated ? toCampaignEntity(updated) : null;
  }

  async archiveByIdForOrganization(
    organizationId: string,
    id: string,
    updatedBy: string,
    archivedAt: Date,
  ): Promise<CampaignEntity | null> {
    this.assertValidId(organizationId);
    this.assertValidId(id);
    this.assertValidId(updatedBy);

    const archived = await this.model
      .findOneAndUpdate(
        {
          _id: id,
          organizationId,
          status: { $ne: "ARCHIVED" },
        },
        {
          $set: {
            status: "ARCHIVED",
            archivedAt,
            updatedBy: new Types.ObjectId(updatedBy),
          },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .lean<CampaignDocument>()
      .exec();

    return archived ? toCampaignEntity(archived) : null;
  }
}

export const campaignRepository = new CampaignRepository();
