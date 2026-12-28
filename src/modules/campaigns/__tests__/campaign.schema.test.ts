import { describe, expect, it } from "vitest";
import {
  createCampaignSchema,
  listCampaignsQuerySchema,
  updateCampaignSchema,
} from "@/modules/campaigns/schemas/campaign.schema";

describe("Campaign Zod schemas", () => {
  describe("createCampaignSchema", () => {
    it("accepts a valid INR POC campaign payload with minor units (100000 paise = ₹1,000.00)", () => {
      const parsed = createCampaignSchema.parse({
        name: "  Summer Launch  ",
        description: "Brand awareness campaign",
        objective: "AWARENESS",
        budget: {
          amount: 100000,
          currency: "INR",
        },
        startDate: "2026-06-01T00:00:00.000Z",
        endDate: "2026-06-30T23:59:59.000Z",
      });

      expect(parsed.name).toBe("Summer Launch");
      expect(parsed.objective).toBe("AWARENESS");
      expect(parsed.budget).toEqual({ amount: 100000, currency: "INR" });
      expect(parsed.startDate).toBeInstanceOf(Date);
      expect(parsed.endDate).toBeInstanceOf(Date);
    });

    it("rejects empty campaign name", () => {
      const result = createCampaignSchema.safeParse({
        name: "   ",
        objective: "TRAFFIC",
        budget: { amount: 50000, currency: "INR" },
      });

      expect(result.success).toBe(false);
    });

    it("rejects unsupported objective", () => {
      const result = createCampaignSchema.safeParse({
        name: "Test",
        objective: "CONVERSIONS",
        budget: { amount: 50000, currency: "INR" },
      });

      expect(result.success).toBe(false);
    });

    it("rejects non-positive or non-integer budget amounts", () => {
      for (const amount of [0, -100, 100.5]) {
        const result = createCampaignSchema.safeParse({
          name: "Test",
          objective: "SALES",
          budget: { amount, currency: "INR" },
        });
        expect(result.success).toBe(false);
      }
    });

    it("rejects invalid ISO 4217 currency format", () => {
      for (const currency of ["inr", "IN", "INRX", "123", ""]) {
        const result = createCampaignSchema.safeParse({
          name: "Test",
          objective: "LEADS",
          budget: { amount: 10000, currency },
        });
        expect(result.success).toBe(false);
      }
    });

    it("rejects endDate earlier than startDate", () => {
      const result = createCampaignSchema.safeParse({
        name: "Date Check",
        objective: "ENGAGEMENT",
        budget: { amount: 100000, currency: "INR" },
        startDate: "2026-06-10T00:00:00.000Z",
        endDate: "2026-06-05T00:00:00.000Z",
      });

      expect(result.success).toBe(false);
    });
  });

  describe("updateCampaignSchema", () => {
    it("accepts partial editable fields", () => {
      const parsed = updateCampaignSchema.parse({
        name: "Updated Name",
        budget: { amount: 250000, currency: "INR" },
      });

      expect(parsed.name).toBe("Updated Name");
      expect(parsed.budget).toEqual({ amount: 250000, currency: "INR" });
    });

    it("rejects empty update payloads", () => {
      const result = updateCampaignSchema.safeParse({});
      expect(result.success).toBe(false);
    });

    it("rejects immutable or protected fields", () => {
      for (const payload of [
        { status: "ACTIVE" },
        { organizationId: "000000000000000000000001" },
        { createdBy: "000000000000000000000002" },
        { archivedAt: "2026-06-01T00:00:00.000Z" },
        { createdAt: "2026-06-01T00:00:00.000Z" },
      ]) {
        const result = updateCampaignSchema.safeParse(payload);
        expect(result.success).toBe(false);
      }
    });
  });

  describe("listCampaignsQuerySchema", () => {
    it("applies default pagination and excludes archived campaigns by default", () => {
      const parsed = listCampaignsQuerySchema.parse({});

      expect(parsed).toEqual({
        includeArchived: false,
        page: 1,
        limit: 20,
      });
    });

    it("enforces bounded pagination limits", () => {
      expect(listCampaignsQuerySchema.safeParse({ page: "0" }).success).toBe(false);
      expect(listCampaignsQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
      expect(listCampaignsQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
      expect(listCampaignsQuerySchema.safeParse({ limit: "100" }).success).toBe(true);
    });
  });
});
