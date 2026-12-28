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
 * Isolated fallback used only in non-production environments until real
 * authentication & tenant resolution are configured. Never accepts header-based
 * identity in production.
 */
export const DEV_DEFAULT_ORGANIZATION_ID = "000000000000000000000001";
export const DEV_DEFAULT_USER_ID = "000000000000000000000002";

function unauthenticatedProductionError(): AppError {
  return new AppError({
    statusCode: 401,
    code: ERROR_CODES.UNAUTHORIZED,
    message: "Authenticated organization context resolver is not configured for production",
  });
}

export class UnconfiguredProductionOrganizationContextResolver
  implements OrganizationContextResolver
{
  async resolve(_request: Request): Promise<OrganizationContext> {
    throw unauthenticatedProductionError();
  }
}

export class DevOrganizationContextResolver implements OrganizationContextResolver {
  async resolve(request: Request): Promise<OrganizationContext> {
    if (process.env.NODE_ENV === "production") {
      throw unauthenticatedProductionError();
    }

    const orgHeader = request.headers.get("x-organization-id")?.trim();
    const userHeader = request.headers.get("x-user-id")?.trim();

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

export function createDefaultOrganizationContextResolver(): OrganizationContextResolver {
  if (process.env.NODE_ENV === "production") {
    return new UnconfiguredProductionOrganizationContextResolver();
  }

  return new DevOrganizationContextResolver();
}

export const defaultOrganizationContextResolver: OrganizationContextResolver =
  createDefaultOrganizationContextResolver();
