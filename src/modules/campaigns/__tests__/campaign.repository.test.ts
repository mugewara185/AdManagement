import { Types, type Model } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import type { CampaignDocument } from "@/modules/campaigns/models/campaign.model";
import { CampaignRepository } from "@/modules/campaigns/repositories/campaign.repository";

function createMockCampaignModel() {
  const chain = {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn(),
  };

  const countChain = {
    exec: vi.fn(),
  };

  const model = {
    findOne: vi.fn(() => chain),
    find: vi.fn((_filter?: Record<string, unknown>) => chain),
    create: vi.fn(),
    findOneAndUpdate: vi.fn(() => chain),
    countDocuments: vi.fn(() => countChain),
  };

  return {
    model: model as unknown as Model<CampaignDocument>,
    rawModel: model,
    chain,
    countChain,
  };
}

describe("CampaignRepository", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const campaignId = new Types.ObjectId().toString();

  const sampleDoc: CampaignDocument = {
    _id: new Types.ObjectId(campaignId),
    organizationId: new Types.ObjectId(orgId),
    name: "Diwali Sale",
    objective: "SALES",
    budget: { amount: 100000, currency: "INR" },
    status: "DRAFT",
    createdBy: new Types.ObjectId(userId),
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  it("throws 400 BAD_REQUEST for invalid ObjectIds without querying MongoDB", async () => {
    const { model, rawModel } = createMockCampaignModel();
    const repo = new CampaignRepository(model);

    await expect(repo.findByIdForOrganization(orgId, "bad-id")).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });
    await expect(repo.findByIdForOrganization("bad-org", campaignId)).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });

    expect(rawModel.findOne).not.toHaveBeenCalled();
  });

  it("creates new campaigns in DRAFT status scoped to organizationId", async () => {
    const { model, rawModel } = createMockCampaignModel();
    rawModel.create.mockResolvedValueOnce({
      toObject: () => sampleDoc,
    });

    const repo = new CampaignRepository(model);
    const created = await repo.createForOrganization(orgId, userId, {
      name: "Diwali Sale",
      objective: "SALES",
      budget: { amount: 100000, currency: "INR" },
    });

    expect(rawModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Diwali Sale",
        status: "DRAFT",
      }),
    );
    expect(created._id).toBe(campaignId);
    expect(created.organizationId).toBe(orgId);
    expect(created.status).toBe("DRAFT");
  });

  it("scopes findByIdForOrganization by _id and organizationId", async () => {
    const { model, rawModel, chain } = createMockCampaignModel();
    chain.exec.mockResolvedValueOnce(sampleDoc);

    const repo = new CampaignRepository(model);
    const result = await repo.findByIdForOrganization(orgId, campaignId);

    expect(rawModel.findOne).toHaveBeenCalledWith({
      _id: campaignId,
      organizationId: orgId,
    });
    expect(result?._id).toBe(campaignId);
  });

  it("excludes ARCHIVED campaigns by default and supports pagination", async () => {
    const { model, rawModel, chain, countChain } = createMockCampaignModel();
    chain.exec.mockResolvedValueOnce([sampleDoc]);
    countChain.exec.mockResolvedValueOnce(25);

    const repo = new CampaignRepository(model);
    const result = await repo.findPaginatedForOrganization(orgId, {
      includeArchived: false,
      page: 2,
      limit: 10,
      objective: "SALES",
      search: "Diwali.*",
    });

    const filterArg = rawModel.find.mock.calls[0]?.[0];
    expect(filterArg?.status).toEqual({ $ne: "ARCHIVED" });
    expect(filterArg?.objective).toBe("SALES");
    expect(filterArg?.$or).toHaveLength(2);
    expect(chain.skip).toHaveBeenCalledWith(10);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });

  it("includes archived campaigns when includeArchived is true", async () => {
    const { model, rawModel, chain, countChain } = createMockCampaignModel();
    chain.exec.mockResolvedValueOnce([sampleDoc]);
    countChain.exec.mockResolvedValueOnce(1);

    const repo = new CampaignRepository(model);
    await repo.findPaginatedForOrganization(orgId, {
      includeArchived: true,
      page: 1,
      limit: 20,
    });

    const filterArg = rawModel.find.mock.calls[0]?.[0];
    expect(filterArg?.status).toBeUndefined();
  });

  it("archives only non-archived campaigns atomically", async () => {
    const { model, rawModel, chain } = createMockCampaignModel();
    const archivedAt = new Date("2026-06-02T00:00:00.000Z");
    chain.exec.mockResolvedValueOnce({
      ...sampleDoc,
      status: "ARCHIVED",
      archivedAt,
    });

    const repo = new CampaignRepository(model);
    const result = await repo.archiveByIdForOrganization(
      orgId,
      campaignId,
      userId,
      archivedAt,
    );

    expect(rawModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: campaignId,
        organizationId: orgId,
        status: { $ne: "ARCHIVED" },
      },
      expect.objectContaining({
        $set: expect.objectContaining({
          status: "ARCHIVED",
          archivedAt,
        }),
      }),
      { new: true, runValidators: true },
    );
    expect(result?.status).toBe("ARCHIVED");
  });
});
