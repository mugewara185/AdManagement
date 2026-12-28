import {
  model,
  models,
  Schema,
  type Model,
  type Types,
} from "mongoose";
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_STATUSES,
  type CampaignBudget,
  type CampaignObjective,
  type CampaignStatus,
} from "@/modules/campaigns/types/campaign.types";

export interface CampaignDocument {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  description?: string;
  objective: CampaignObjective;
  budget: CampaignBudget;
  startDate?: Date;
  endDate?: Date;
  status: CampaignStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaignBudgetSchema = new Schema<CampaignBudget>(
  {
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Budget amount must be an integer in minor currency units",
      },
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
  },
  { _id: false },
);

const campaignSchema = new Schema<CampaignDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    objective: {
      type: String,
      enum: CAMPAIGN_OBJECTIVES,
      required: true,
    },
    budget: {
      type: campaignBudgetSchema,
      required: true,
    },
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
    },
    status: {
      type: String,
      enum: CAMPAIGN_STATUSES,
      default: "DRAFT",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
    },
    archivedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Organization-scoped listing & status filtering sorted by newest first.
campaignSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
// Organization-scoped objective filtering.
campaignSchema.index({ organizationId: 1, objective: 1, createdAt: -1 });

export const CampaignModel: Model<CampaignDocument> =
  (models.Campaign as Model<CampaignDocument> | undefined) ||
  model<CampaignDocument>("Campaign", campaignSchema);
