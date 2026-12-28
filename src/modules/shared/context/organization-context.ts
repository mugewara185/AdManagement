import { isStrictObjectId } from "@/modules/shared/database/base.repository";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";

export interface OrganizationContext {
  organizationId: string;
  userId: string;
}

export interface OrganizationContextResolver {
  resolve(request: Request): Promise<OrganizationContext>;
}

/**
 * TEMPORARY DEVELOPMENT CONTEXT:
 * Isolated fallback used only until real authentication & tenant resolution
 * are implemented. Reads optional `x-organization-id` and `x-user-id` headers
 * in non-production environments and falls back to deterministic dev IDs.
 * In production, missing authenticated context is rejected.
 */
const DEV_DEFAULT_ORGANIZATION_ID = "000000000000000000000001";
const DEV_DEFAULT_USER_ID = "000000000000000000000002";

export class DevOrganizationContextResolver implements OrganizationContextResolver {
  async resolve(request: Request): Promise<OrganizationContext> {
    const orgHeader = request.headers.get("x-organization-id")?.trim();
    const userHeader = request.headers.get("x-user-id")?.trim();

    if (process.env.NODE_ENV === "production" && (!orgHeader || !userHeader)) {
      throw new AppError({
        statusCode: 401,
        code: ERROR_CODES.UNAUTHORIZED,
        message: "Authenticated organization context is required",
      });
    }

    const organizationId = orgHeader || DEV_DEFAULT_ORGANIZATION_ID;
    const userId = userHeader || DEV_DEFAULT_USER_ID;

    if (!isStrictObjectId(organizationId)) {
      throw AppError.badRequest("Invalid x-organization-id header", {
        organizationId,
      });
    }

    if (!isStrictObjectId(userId)) {
      throw AppError.badRequest("Invalid x-user-id header", {
        userId,
      });
    }

    return {
      organizationId,
      userId,
    };
  }
}

export const defaultOrganizationContextResolver: OrganizationContextResolver =
  new DevOrganizationContextResolver();
