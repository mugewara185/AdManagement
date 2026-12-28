export const CAMPAIGN_OBJECTIVES = [
  "AWARENESS",
  "TRAFFIC",
  "ENGAGEMENT",
  "LEADS",
  "SALES",
] as const;

export type CampaignObjective = (typeof CAMPAIGN_OBJECTIVES)[number];

export const CAMPAIGN_STATUSES = [
  "DRAFT",
  "READY",
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "ARCHIVED",
] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/**
 * Budget is stored in integer minor currency units (e.g. paise for INR).
 * Example: ₹1,000.00 INR is represented as `{ amount: 100000, currency: "INR" }`.
 */
export interface CampaignBudget {
  amount: number;
  currency: string;
}

export interface CampaignEntity {
  _id: string;
  organizationId: string;
  name: string;
  description?: string;
  objective: CampaignObjective;
  budget: CampaignBudget;
  startDate?: Date;
  endDate?: Date;
  status: CampaignStatus;
  createdBy: string;
  updatedBy?: string;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCampaignInput {
  name: string;
  description?: string;
  objective: CampaignObjective;
  budget: CampaignBudget;
  startDate?: Date;
  endDate?: Date;
}

export interface UpdateCampaignInput {
  name?: string;
  description?: string;
  objective?: CampaignObjective;
  budget?: CampaignBudget;
  startDate?: Date;
  endDate?: Date;
}

export interface ListCampaignsFilter {
  status?: CampaignStatus;
  objective?: CampaignObjective;
  search?: string;
  includeArchived: boolean;
  page: number;
  limit: number;
}

export interface PaginatedCampaignsResult {
  items: CampaignEntity[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CampaignValidationResult {
  valid: true;
  campaignId: string;
  status: CampaignStatus;
  checkedAt: string;
}
