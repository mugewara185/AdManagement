import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));
import type { OrganizationContext } from "@/modules/shared/context/organization-context";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { CampaignRepository } from "@/modules/campaigns/repositories/campaign.repository";
import { CampaignService } from "@/modules/campaigns/services/campaign.service";
import type { CampaignEntity } from "@/modules/campaigns/types/campaign.types";

describe("CampaignService", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const campaignId = new Types.ObjectId().toString();
  const context: OrganizationContext = { organizationId: orgId, userId };

  const baseCampaign: CampaignEntity = {
    _id: campaignId,
    organizationId: orgId,
    name: "Monsoon Promo",
    objective: "TRAFFIC",
    budget: { amount: 100000, currency: "INR" },
    startDate: new Date("2026-07-01T00:00:00.000Z"),
    endDate: new Date("2026-07-31T00:00:00.000Z"),
    status: "DRAFT",
    createdBy: userId,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  function createService(overrides: Partial<CampaignRepository> = {}) {
    const repo = {
      createForOrganization: vi.fn(),
      findByIdForOrganization: vi.fn(),
      findPaginatedForOrganization: vi.fn(),
      updateByIdForOrganization: vi.fn(),
      archiveByIdForOrganization: vi.fn(),
      ...overrides,
    } as unknown as CampaignRepository;

    const ensureDb = vi.fn().mockResolvedValue(undefined);
    return { service: new CampaignService(repo, ensureDb), repo, ensureDb };
  }

  it("throws 404 NOT_FOUND when campaign is missing or belongs to another organization", async () => {
    const { service } = createService({
      findByIdForOrganization: vi.fn().mockResolvedValue(null),
    });

    await expect(service.getCampaignById(context, campaignId)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  });

  it("rejects updates to archived campaigns with 409 CONFLICT", async () => {
    const { service, repo } = createService({
      findByIdForOrganization: vi.fn().mockResolvedValue({
        ...baseCampaign,
        status: "ARCHIVED",
        archivedAt: new Date("2026-06-10T00:00:00.000Z"),
      }),
    });

    await expect(
      service.updateCampaign(context, campaignId, { name: "New Name" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    });

    expect(repo.updateByIdForOrganization).not.toHaveBeenCalled();
  });

  it("rejects PATCH when updated endDate precedes existing startDate or updated startDate follows existing endDate", async () => {
    const { service, repo } = createService({
      findByIdForOrganization: vi.fn().mockResolvedValue(baseCampaign),
    });

    await expect(
      service.updateCampaign(context, campaignId, {
        endDate: new Date("2026-06-15T00:00:00.000Z"),
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });

    await expect(
      service.updateCampaign(context, campaignId, {
        startDate: new Date("2026-08-05T00:00:00.000Z"),
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });

    expect(repo.updateByIdForOrganization).not.toHaveBeenCalled();
  });

  it("rejects cross-organization reads, updates, and archives", async () => {
    const otherOrgId = new Types.ObjectId().toString();
    const otherContext: OrganizationContext = {
      organizationId: otherOrgId,
      userId,
    };

    const { service, repo } = createService({
      findByIdForOrganization: vi.fn().mockImplementation(async (org, id) => {
        if (org === orgId && id === campaignId) {
          return baseCampaign;
        }
        return null;
      }),
      archiveByIdForOrganization: vi.fn().mockResolvedValue(null),
    });

    await expect(
      service.getCampaignById(otherContext, campaignId),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });

    await expect(
      service.updateCampaign(otherContext, campaignId, { name: "Hijack" }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });

    await expect(
      service.archiveCampaign(otherContext, campaignId),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });

    expect(repo.updateByIdForOrganization).not.toHaveBeenCalled();
  });

  it("makes archive safe to repeat and preserves original archivedAt", async () => {
    const originalArchivedAt = new Date("2026-06-05T12:00:00.000Z");
    const alreadyArchived: CampaignEntity = {
      ...baseCampaign,
      status: "ARCHIVED",
      archivedAt: originalArchivedAt,
    };

    const { service } = createService({
      archiveByIdForOrganization: vi.fn().mockResolvedValue(null),
      findByIdForOrganization: vi.fn().mockResolvedValue(alreadyArchived),
    });

    const result = await service.archiveCampaign(context, campaignId);

    expect(result.status).toBe("ARCHIVED");
    expect(result.archivedAt).toEqual(originalArchivedAt);
  });

  it("validates a valid campaign and rejects invalid or archived campaigns", async () => {
    const { service } = createService({
      findByIdForOrganization: vi
        .fn()
        .mockResolvedValueOnce(baseCampaign)
        .mockResolvedValueOnce({ ...baseCampaign, status: "ARCHIVED" }),
    });

    const validResult = await service.validateCampaign(context, campaignId);
    expect(validResult.valid).toBe(true);
    expect(validResult.campaignId).toBe(campaignId);

    await expect(service.validateCampaign(context, campaignId)).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    });
  });
});
