import { model, models, Schema, type Model, type Types } from "mongoose";
import {
  SOCIAL_PLATFORMS,
  type SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

export interface OAuthStateDocument {
  _id: Types.ObjectId;
  stateHash: string;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  platform: SocialPlatform;
  redirectPath?: string;
  expiresAt: Date;
  createdAt: Date;
}

const oauthStateSchema = new Schema<OAuthStateDocument>(
  {
    stateHash: {
      type: String,
      required: true,
      trim: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS,
      required: true,
    },
    redirectPath: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: "oauth_states",
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

oauthStateSchema.index({ stateHash: 1 }, { unique: true });
oauthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OAuthStateModel: Model<OAuthStateDocument> =
  (models.OAuthState as Model<OAuthStateDocument> | undefined) ||
  model<OAuthStateDocument>("OAuthState", oauthStateSchema);
