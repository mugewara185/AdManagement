import { z } from "zod";
import { ENCRYPTION_ALGORITHM } from "@/modules/shared/crypto/encryption";
import { isStrictObjectId } from "@/modules/shared/database/base.repository";
import {
  SOCIAL_ACCOUNT_STATUSES,
  SOCIAL_CONNECTION_STATUSES,
  SOCIAL_PLATFORMS,
} from "@/modules/social-accounts/types/social-account.types";

const objectIdStringSchema = z
  .string()
  .trim()
  .refine(isStrictObjectId, "Must be a valid 24-character hex ObjectId");

export const socialPlatformSchema = z.enum(SOCIAL_PLATFORMS);
export const socialConnectionStatusSchema = z.enum(SOCIAL_CONNECTION_STATUSES);
export const socialAccountStatusSchema = z.enum(SOCIAL_ACCOUNT_STATUSES);

export const encryptedSecretSchema = z
  .object({
    algorithm: z.literal(ENCRYPTION_ALGORITHM),
    keyVersion: z.string().trim().min(1),
    iv: z.string().min(1),
    authTag: z.string().min(1),
    ciphertext: z.string().min(1),
  })
  .strict();

export const relativeRedirectPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    (value) => value.startsWith("/") && !value.startsWith("//") && !value.includes("\\"),
    "redirectPath must be a relative internal path starting with '/'",
  );

export const initiateOAuthSchema = z
  .object({
    redirectPath: relativeRedirectPathSchema.optional(),
  })
  .strict();

export const registerSocialAccountSchema = z
  .object({
    connectionId: objectIdStringSchema,
    externalAccountId: z
      .string()
      .trim()
      .min(1, "externalAccountId is required")
      .max(100, "externalAccountId must be at most 100 characters"),
  })
  .strict();

export const listSocialAccountsQuerySchema = z
  .object({
    platform: socialPlatformSchema.optional(),
    status: socialAccountStatusSchema.optional(),
    includeArchived: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
