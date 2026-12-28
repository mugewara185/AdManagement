import {
  defaultOrganizationContextResolver,
  type OrganizationContextResolver,
} from "@/modules/shared/context/organization-context";
import { fail, ok } from "@/modules/shared/http/response";
import {
  validateRequestBody,
  validateSearchParams,
} from "@/modules/shared/validation/validate";
import {
  createCampaignSchema,
  listCampaignsQuerySchema,
  updateCampaignSchema,
} from "@/modules/campaigns/schemas/campaign.schema";
import {
  CampaignService,
  campaignService,
} from "@/modules/campaigns/services/campaign.service";

export class CampaignController {
  constructor(
    private readonly service: CampaignService = campaignService,
    private readonly contextResolver: OrganizationContextResolver = defaultOrganizationContextResolver,
  ) {}

  async create(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const input = await validateRequestBody(request, createCampaignSchema);
      const campaign = await this.service.createCampaign(context, input);
      return ok(campaign, "Campaign created", { status: 201 });
    } catch (error) {
      return fail(error);
    }
  }

  async list(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const filter = validateSearchParams(request, listCampaignsQuerySchema);
      const result = await this.service.listCampaigns(context, filter);
      return ok(result, "Campaigns retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async getById(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const campaign = await this.service.getCampaignById(context, id);
      return ok(campaign, "Campaign retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async update(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const input = await validateRequestBody(request, updateCampaignSchema);
      const campaign = await this.service.updateCampaign(context, id, input);
      return ok(campaign, "Campaign updated");
    } catch (error) {
      return fail(error);
    }
  }

  async archive(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const campaign = await this.service.archiveCampaign(context, id);
      return ok(campaign, "Campaign archived");
    } catch (error) {
      return fail(error);
    }
  }

  async validate(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const result = await this.service.validateCampaign(context, id);
      return ok(result, "Campaign is valid");
    } catch (error) {
      return fail(error);
    }
  }
}

export const campaignController = new CampaignController();
