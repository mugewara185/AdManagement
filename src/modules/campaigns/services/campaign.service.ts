import { Types } from "mongoose";
import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import { connectToDatabase } from "@/modules/shared/database/connection";
import { AppError } from "@/modules/shared/errors/app-error";
import type { ValidationIssue } from "@/modules/shared/validation/validate";
import {
  CampaignRepository,
  campaignRepository,
} from "@/modules/campaigns/repositories/campaign.repository";
import {
  CAMPAIGN_OBJECTIVES,
  type CampaignEntity,
  type CampaignValidationResult,
  type CreateCampaignInput,
  type ListCampaignsFilter,
  type PaginatedCampaignsResult,
  type UpdateCampaignInput,
} from "@/modules/campaigns/types/campaign.types";

export class CampaignService {
  constructor(
    private readonly repository: CampaignRepository = campaignRepository,
    private readonly ensureDbConnection: () => Promise<unknown> = connectToDatabase,
  ) {}

  async createCampaign(
    context: OrganizationContext,
    input: CreateCampaignInput,
  ): Promise<CampaignEntity> {
    await this.ensureDbConnection();

    return this.repository.createForOrganization(
      context.organizationId,
      context.userId,
      input,
    );
  }

  async listCampaigns(
    context: OrganizationContext,
    filter: ListCampaignsFilter,
  ): Promise<PaginatedCampaignsResult> {
    await this.ensureDbConnection();

    return this.repository.findPaginatedForOrganization(
      context.organizationId,
      filter,
    );
  }

  async getCampaignById(
    context: OrganizationContext,
    id: string,
  ): Promise<CampaignEntity> {
    await this.ensureDbConnection();

    const campaign = await this.repository.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!campaign) {
      throw AppError.notFound("Campaign not found", { id });
    }

    return campaign;
  }

  async updateCampaign(
    context: OrganizationContext,
    id: string,
    input: UpdateCampaignInput,
  ): Promise<CampaignEntity> {
    await this.ensureDbConnection();

    const existing = await this.repository.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!existing) {
      throw AppError.notFound("Campaign not found", { id });
    }

    if (existing.status === "ARCHIVED") {
      throw AppError.conflict("Archived campaigns cannot be updated", { id });
    }

    const effectiveStart = input.startDate ?? existing.startDate;
    const effectiveEnd = input.endDate ?? existing.endDate;

    if (
      effectiveStart &&
      effectiveEnd &&
      effectiveEnd.getTime() < effectiveStart.getTime()
    ) {
      throw AppError.validation("Validation failed", [
        {
          path: "endDate",
          message: "endDate must be on or after startDate",
        },
      ]);
    }

    const updated = await this.repository.updateByIdForOrganization(
      context.organizationId,
      id,
      {
        $set: {
          ...input,
          updatedBy: new Types.ObjectId(context.userId),
        },
      },
    );

    if (!updated) {
      throw AppError.notFound("Campaign not found", { id });
    }

    return updated;
  }

  async archiveCampaign(
    context: OrganizationContext,
    id: string,
  ): Promise<CampaignEntity> {
    await this.ensureDbConnection();

    const archived = await this.repository.archiveByIdForOrganization(
      context.organizationId,
      id,
      context.userId,
      new Date(),
    );

    if (archived) {
      return archived;
    }

    const existing = await this.repository.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!existing) {
      throw AppError.notFound("Campaign not found", { id });
    }

    // Safe to repeat: return the already-archived campaign with its original archivedAt.
    return existing;
  }

  async validateCampaign(
    context: OrganizationContext,
    id: string,
  ): Promise<CampaignValidationResult> {
    await this.ensureDbConnection();

    const campaign = await this.repository.findByIdForOrganization(
      context.organizationId,
      id,
    );

    if (!campaign) {
      throw AppError.notFound("Campaign not found", { id });
    }

    if (campaign.status === "ARCHIVED") {
      throw AppError.conflict("Archived campaigns cannot be validated", { id });
    }

    const issues: ValidationIssue[] = [];

    if (!campaign.name || campaign.name.trim().length === 0) {
      issues.push({
        path: "name",
        message: "Campaign name is required",
      });
    }

    if (!CAMPAIGN_OBJECTIVES.includes(campaign.objective)) {
      issues.push({
        path: "objective",
        message: `Objective must be one of: ${CAMPAIGN_OBJECTIVES.join(", ")}`,
      });
    }

    if (
      !campaign.budget ||
      !Number.isInteger(campaign.budget.amount) ||
      campaign.budget.amount <= 0
    ) {
      issues.push({
        path: "budget.amount",
        message: "Budget amount must be a positive integer in minor units",
      });
    }

    if (!campaign.budget?.currency || !/^[A-Z]{3}$/.test(campaign.budget.currency)) {
      issues.push({
        path: "budget.currency",
        message: "Currency must be a 3-letter uppercase ISO 4217 code",
      });
    }

    if (
      campaign.startDate &&
      campaign.endDate &&
      campaign.endDate.getTime() < campaign.startDate.getTime()
    ) {
      issues.push({
        path: "endDate",
        message: "endDate must be on or after startDate",
      });
    }

    if (issues.length > 0) {
      throw AppError.validation("Campaign validation failed", issues);
    }

    return {
      valid: true,
      campaignId: campaign._id,
      status: campaign.status,
      checkedAt: new Date().toISOString(),
    };
  }
}

export const campaignService = new CampaignService();
