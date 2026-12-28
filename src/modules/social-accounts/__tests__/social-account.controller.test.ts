import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));

import type { OrganizationContextResolver } from "@/modules/shared/context/organization-context";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import { SocialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";
import type { SocialAccountService } from "@/modules/social-accounts/services/social-account.service";
import type { SocialAccountEntity } from "@/modules/social-accounts/types/social-account.types";

describe("SocialAccountController", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();
  const accountId = new Types.ObjectId().toString();

  const contextResolver: OrganizationContextResolver = {
    resolve: vi.fn().mockResolvedValue({ organizationId: orgId, userId }),
  };

  const sampleAccount: SocialAccountEntity = {
    _id: accountId,
    organizationId: orgId,
    connectionId,
    platform: "META",
    externalAccountId: "act_12345",
    name: "Trusted Account",
    currency: "INR",
    timezone: "Asia/Kolkata",
    status: "ACTIVE",
    registeredBy: userId,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  function createController() {
    const service = {
      listAvailableMetaAccounts: vi.fn().mockResolvedValue({
        connectionId,
        items: [
          {
            externalAccountId: "act_12345",
            name: "Trusted Account",
            accountStatus: "ACTIVE",
            alreadyRegistered: false,
          },
        ],
      }),
      listAccounts: vi.fn().mockResolvedValue({
        items: [sampleAccount],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
      registerMetaAccount: vi.fn().mockResolvedValue(sampleAccount),
      getAccountById: vi.fn().mockResolvedValue(sampleAccount),
      verifyAccount: vi.fn().mockResolvedValue(sampleAccount),
      archiveAccount: vi.fn().mockResolvedValue({
        ...sampleAccount,
        status: "DISCONNECTED",
        archivedAt: new Date("2026-06-02T00:00:00.000Z"),
      }),
    } as unknown as SocialAccountService;

    return {
      controller: new SocialAccountController(service, contextResolver),
      service,
    };
  }

  it("rejects untrusted client-supplied metadata during registration", async () => {
    const { controller, service } = createController();
    const request = new Request("http://localhost/api/v1/social-accounts/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        connectionId,
        externalAccountId: "act_12345",
        name: "Spoofed Name",
        currency: "USD",
      }),
    });

    const response = await controller.register(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(service.registerMetaAccount).not.toHaveBeenCalled();
  });

  it("registers a valid account with 201 Created and supports list/get/verify/archive", async () => {
    const { controller } = createController();

    const availRes = await controller.listAvailable(
      new Request(
        `http://localhost/api/v1/social-accounts/connections/${connectionId}/available-accounts`,
      ),
      connectionId,
    );
    expect(availRes.status).toBe(200);

    const regRes = await controller.register(
      new Request("http://localhost/api/v1/social-accounts/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, externalAccountId: "act_12345" }),
      }),
    );
    expect(regRes.status).toBe(201);

    const listRes = await controller.list(
      new Request("http://localhost/api/v1/social-accounts?limit=20"),
    );
    expect(listRes.status).toBe(200);

    const getRes = await controller.getById(
      new Request(`http://localhost/api/v1/social-accounts/${accountId}`),
      accountId,
    );
    expect(getRes.status).toBe(200);

    const verifyRes = await controller.verify(
      new Request(`http://localhost/api/v1/social-accounts/${accountId}/verify`, {
        method: "POST",
      }),
      accountId,
    );
    expect(verifyRes.status).toBe(200);

    const archiveRes = await controller.archive(
      new Request(`http://localhost/api/v1/social-accounts/${accountId}/archive`, {
        method: "POST",
      }),
      accountId,
    );
    expect(archiveRes.status).toBe(200);
  });
});
