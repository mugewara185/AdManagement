import { z } from "zod";
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_STATUSES,
} from "@/modules/campaigns/types/campaign.types";

/**
 * Budget amount is an integer in minor currency units (e.g. paise for INR:
 * ₹1,000.00 = 100000 paise).
 */
export const campaignBudgetSchema = z
  .object({
    amount: z
      .number()
      .int("Budget amount must be an integer in minor currency units (e.g. paise)")
      .positive("Budget amount must be greater than zero"),
    currency: z
      .string()
      .trim()
      .regex(
        /^[A-Z]{3}$/,
        "Currency must be a 3-letter uppercase ISO 4217 code (e.g. INR)",
      ),
  })
  .strict();

export const createCampaignSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Campaign name is required")
      .max(200, "Campaign name must be at most 200 characters"),
    description: z
      .string()
      .trim()
      .max(2000, "Description must be at most 2000 characters")
      .optional(),
    objective: z.enum(CAMPAIGN_OBJECTIVES, {
      errorMap: () => ({
        message: `Objective must be one of: ${CAMPAIGN_OBJECTIVES.join(", ")}`,
      }),
    }),
    budget: campaignBudgetSchema,
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate.getTime() >= data.startDate.getTime();
      }
      return true;
    },
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    },
  );

export const updateCampaignSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Campaign name cannot be empty")
      .max(200, "Campaign name must be at most 200 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, "Description must be at most 2000 characters")
      .optional(),
    objective: z
      .enum(CAMPAIGN_OBJECTIVES, {
        errorMap: () => ({
          message: `Objective must be one of: ${CAMPAIGN_OBJECTIVES.join(", ")}`,
        }),
      })
      .optional(),
    budget: campaignBudgetSchema.optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one editable field must be provided",
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate.getTime() >= data.startDate.getTime();
      }
      return true;
    },
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    },
  );

export const listCampaignsQuerySchema = z
  .object({
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    objective: z.enum(CAMPAIGN_OBJECTIVES).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    includeArchived: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
