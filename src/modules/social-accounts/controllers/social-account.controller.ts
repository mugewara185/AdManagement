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
  listSocialAccountsQuerySchema,
  registerSocialAccountSchema,
} from "@/modules/social-accounts/schemas/social-account.schema";
import {
  SocialAccountService,
  socialAccountService,
} from "@/modules/social-accounts/services/social-account.service";

export class SocialAccountController {
  constructor(
    private readonly service: SocialAccountService = socialAccountService,
    private readonly contextResolver: OrganizationContextResolver = defaultOrganizationContextResolver,
  ) {}

  async listAvailable(request: Request, connectionId: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const result = await this.service.listAvailableMetaAccounts(context, connectionId);
      return ok(result, "Available Meta ad accounts retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async list(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const filter = validateSearchParams(request, listSocialAccountsQuerySchema);
      const result = await this.service.listAccounts(context, filter);
      return ok(result, "Social accounts retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async register(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const input = await validateRequestBody(request, registerSocialAccountSchema);
      const account = await this.service.registerMetaAccount(context, input);
      return ok(account, "Social account registered", { status: 201 });
    } catch (error) {
      return fail(error);
    }
  }

  async getById(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const account = await this.service.getAccountById(context, id);
      return ok(account, "Social account retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async verify(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const account = await this.service.verifyAccount(context, id);
      return ok(account, "Social account verified");
    } catch (error) {
      return fail(error);
    }
  }

  async archive(request: Request, id: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const account = await this.service.archiveAccount(context, id);
      return ok(account, "Social account archived");
    } catch (error) {
      return fail(error);
    }
  }
}

export const socialAccountController = new SocialAccountController();
