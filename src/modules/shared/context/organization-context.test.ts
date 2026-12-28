import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import {
  createDefaultOrganizationContextResolver,
  DEV_DEFAULT_ORGANIZATION_ID,
  DEV_DEFAULT_USER_ID,
  DevOrganizationContextResolver,
  UnconfiguredProductionOrganizationContextResolver,
} from "@/modules/shared/context/organization-context";

describe("OrganizationContextResolver", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("falls back to deterministic dev IDs in non-production when headers are omitted", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const resolver = new DevOrganizationContextResolver();
    const request = new Request("http://localhost/api/v1/campaigns");

    const context = await resolver.resolve(request);

    expect(context).toEqual({
      organizationId: DEV_DEFAULT_ORGANIZATION_ID,
      userId: DEV_DEFAULT_USER_ID,
    });
  });

  it("uses valid custom headers in non-production development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const customOrgId = new Types.ObjectId().toString();
    const customUserId = new Types.ObjectId().toString();
    const resolver = new DevOrganizationContextResolver();
    const request = new Request("http://localhost/api/v1/campaigns", {
      headers: {
        "x-organization-id": customOrgId,
        "x-user-id": customUserId,
      },
    });

    const context = await resolver.resolve(request);

    expect(context).toEqual({
      organizationId: customOrgId,
      userId: customUserId,
    });
  });

  it("rejects invalid organization or user ObjectIds in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const resolver = new DevOrganizationContextResolver();

    await expect(
      resolver.resolve(
        new Request("http://localhost/api/v1/campaigns", {
          headers: { "x-organization-id": "invalid-org-id" },
        }),
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });

    await expect(
      resolver.resolve(
        new Request("http://localhost/api/v1/campaigns", {
          headers: { "x-user-id": "invalid-user-id" },
        }),
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
    });
  });

  it("rejects header-only identity in production (fail closed)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const customOrgId = new Types.ObjectId().toString();
    const customUserId = new Types.ObjectId().toString();
    const request = new Request("https://adpilot.example/api/v1/campaigns", {
      headers: {
        "x-organization-id": customOrgId,
        "x-user-id": customUserId,
      },
    });

    const devResolver = new DevOrganizationContextResolver();
    await expect(devResolver.resolve(request)).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
    });

    const defaultResolver = createDefaultOrganizationContextResolver();
    await expect(defaultResolver.resolve(request)).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
    });
  });

  it("fails closed in production when no authenticated resolver is configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const request = new Request("https://adpilot.example/api/v1/campaigns");

    const prodResolver = new UnconfiguredProductionOrganizationContextResolver();
    await expect(prodResolver.resolve(request)).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
    });

    const defaultResolver = createDefaultOrganizationContextResolver();
    expect(defaultResolver).toBeInstanceOf(
      UnconfiguredProductionOrganizationContextResolver,
    );
    await expect(defaultResolver.resolve(request)).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
    });
  });
});
