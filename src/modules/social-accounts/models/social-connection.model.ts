import { model, models, Schema, type Model, type Types } from "mongoose";
import {
  ENCRYPTION_ALGORITHM,
  type EncryptedSecret,
} from "@/modules/shared/crypto/encryption";
import {
  SOCIAL_CONNECTION_STATUSES,
  SOCIAL_PLATFORMS,
  type PlatformIdentity,
  type SocialConnectionCredentials,
  type SocialConnectionStatus,
  type SocialPlatform,
} from "@/modules/social-accounts/types/social-account.types";

export interface SocialConnectionDocument {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  platform: SocialPlatform;
  identity: PlatformIdentity;
  credentials?: SocialConnectionCredentials;
  scopes: string[];
  status: SocialConnectionStatus;
  tokenExpiresAt?: Date;
  dataAccessExpiresAt?: Date;
  lastVerifiedAt?: Date;
  lastErrorCode?: string;
  connectedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const encryptedSecretSubSchema = new Schema<EncryptedSecret>(
  {
    algorithm: {
      type: String,
      enum: [ENCRYPTION_ALGORITHM],
      required: true,
    },
    keyVersion: {
      type: String,
      required: true,
      trim: true,
    },
    iv: {
      type: String,
      required: true,
    },
    authTag: {
      type: String,
      required: true,
    },
    ciphertext: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const platformIdentitySubSchema = new Schema<PlatformIdentity>(
  {
    externalUserId: {
      type: String,
      required: true,
      trim: true,
    },
    displayName: {
      type: String,
      trim: true,
    },
  },
  { _id: false },
);

const credentialsSubSchema = new Schema<SocialConnectionCredentials>(
  {
    accessToken: {
      type: encryptedSecretSubSchema,
      required: true,
    },
    refreshToken: {
      type: encryptedSecretSubSchema,
    },
  },
  { _id: false },
);

const socialConnectionSchema = new Schema<SocialConnectionDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS,
      required: true,
    },
    identity: {
      type: platformIdentitySubSchema,
      required: true,
    },
    credentials: {
      type: credentialsSubSchema,
      select: false,
    },
    scopes: {
      type: [String],
      default: [],
      required: true,
    },
    status: {
      type: String,
      enum: SOCIAL_CONNECTION_STATUSES,
      default: "ACTIVE",
      required: true,
    },
    tokenExpiresAt: {
      type: Date,
    },
    dataAccessExpiresAt: {
      type: Date,
    },
    lastVerifiedAt: {
      type: Date,
    },
    lastErrorCode: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    connectedBy: {
      type: Schema.Types.ObjectId,
      required: true,
    },
  },
  {
    collection: "social_connections",
    timestamps: true,
    versionKey: false,
  },
);

socialConnectionSchema.index(
  { organizationId: 1, platform: 1, "identity.externalUserId": 1 },
  { unique: true },
);
socialConnectionSchema.index({ organizationId: 1, status: 1 });

export const SocialConnectionModel: Model<SocialConnectionDocument> =
  (models.SocialConnection as Model<SocialConnectionDocument> | undefined) ||
  model<SocialConnectionDocument>("SocialConnection", socialConnectionSchema);
