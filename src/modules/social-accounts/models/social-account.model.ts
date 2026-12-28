import { model, models, Schema, type Model, type Types } from "mongoose";
import {
  SOCIAL_ACCOUNT_STATUSES,
  SOCIAL_PLATFORMS,
  type SocialAccountStatus,
  type SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

export interface SocialAccountDocument {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  connectionId: Types.ObjectId;
  platform: SocialPlatform;
  externalAccountId: string;
  name: string;
  currency?: string;
  timezone?: string;
  status: SocialAccountStatus;
  lastVerifiedAt?: Date;
  lastErrorCode?: string;
  registeredBy: Types.ObjectId;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const socialAccountSchema = new Schema<SocialAccountDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: "SocialConnection",
      required: true,
    },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS,
      required: true,
    },
    externalAccountId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
    timezone: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: SOCIAL_ACCOUNT_STATUSES,
      default: "ACTIVE",
      required: true,
    },
    lastVerifiedAt: {
      type: Date,
    },
    lastErrorCode: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    registeredBy: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    archivedAt: {
      type: Date,
    },
  },
  {
    collection: "social_accounts",
    timestamps: true,
    versionKey: false,
  },
);

socialAccountSchema.index(
  { organizationId: 1, platform: 1, externalAccountId: 1 },
  { unique: true },
);
socialAccountSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
socialAccountSchema.index({ connectionId: 1 });

export const SocialAccountModel: Model<SocialAccountDocument> =
  (models.SocialAccount as Model<SocialAccountDocument> | undefined) ||
  model<SocialAccountDocument>("SocialAccount", socialAccountSchema);
