import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));
import type { OrganizationContextResolver } from "@/modules/shared/context/organization-context";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { CampaignController } from "@/modules/campaigns/controllers/campaign.controller";
import type { CampaignService } from "@/modules/campaigns/services/campaign.service";
import type { CampaignEntity } from "@/modules/campaigns/types/campaign.types";

describe("CampaignController", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const campaignId = new Types.ObjectId().toString();

  const contextResolver: OrganizationContextResolver = {
    resolve: vi.fn().mockResolvedValue({ organizationId: orgId, userId }),
  };

  const sampleCampaign: CampaignEntity = {
    _id: campaignId,
    organizationId: orgId,
    name: "Festive Campaign",
    objective: "AWARENESS",
    budget: { amount: 100000, currency: "INR" },
    status: "DRAFT",
    createdBy: userId,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  function createController(overrides: Partial<CampaignService> = {}) {
    const service = {
      createCampaign: vi.fn(),
      listCampaigns: vi.fn(),
      getCampaignById: vi.fn(),
      updateCampaign: vi.fn(),
      archiveCampaign: vi.fn(),
      validateCampaign: vi.fn(),
      ...overrides,
    } as unknown as CampaignService;

    return {
      controller: new CampaignController(service, contextResolver),
      service,
    };
  }

  it("returns 201 Created on POST /api/v1/campaigns", async () => {
    const { controller } = createController({
      createCampaign: vi.fn().mockResolvedValue(sampleCampaign),
    });

    const request = new Request("http://localhost/api/v1/campaigns", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Festive Campaign",
        objective: "AWARENESS",
        budget: { amount: 100000, currency: "INR" },
      }),
    });

    const response = await controller.create(request);
    const json = await response.json();

    expect(response.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.data.status).toBe("DRAFT");
  });

  it("returns 400 VALIDATION_ERROR for invalid PATCH fields", async () => {
    const { controller, service } = createController();

    const request = new Request(`http://localhost/api/v1/campaigns/${campaignId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "ACTIVE" }),
    });

    const response = await controller.update(request, campaignId);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(service.updateCampaign).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR for invalid list pagination params", async () => {
    const { controller, service } = createController();

    const request = new Request("http://localhost/api/v1/campaigns?limit=500");
    const response = await controller.list(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(service.listCampaigns).not.toHaveBeenCalled();
  });

  it("returns 404 NOT_FOUND when service throws notFound", async () => {
    const { controller } = createController({
      getCampaignById: vi
        .fn()
        .mockRejectedValue(AppError.notFound("Campaign not found", { id: campaignId })),
    });

    const request = new Request(`http://localhost/api/v1/campaigns/${campaignId}`);
    const response = await controller.getById(request, campaignId);
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.error.code).toBe(ERROR_CODES.NOT_FOUND);
  });
});
