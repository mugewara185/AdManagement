import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: vi.fn(),
}));

import type { OrganizationContextResolver } from "@/modules/shared/context/organization-context";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";
import { SocialConnectionController } from "@/modules/social-accounts/controllers/social-connection.controller";
import type { SocialConnectionService } from "@/modules/social-accounts/services/social-connection.service";
import type { SocialConnectionEntity } from "@/modules/social-accounts/types/social-account.types";

describe("SocialConnectionController", () => {
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();

  const contextResolver: OrganizationContextResolver = {
    resolve: vi.fn().mockResolvedValue({ organizationId: orgId, userId }),
  };

  const sampleConnection: SocialConnectionEntity = {
    _id: connectionId,
    organizationId: orgId,
    platform: "META",
    identity: { externalUserId: "meta_1", displayName: "AdPilot User" },
    scopes: ["ads_read"],
    status: "ACTIVE",
    connectedBy: userId,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  };

  function createController(overrides: Partial<SocialConnectionService> = {}) {
    const service = {
      initiateMetaOAuth: vi.fn().mockResolvedValue({
        authorizationUrl: "https://www.facebook.com/v22.0/dialog/oauth?state=abc",
        expiresAt: new Date("2026-06-01T00:10:00.000Z"),
      }),
      handleMetaOAuthCallback: vi.fn().mockResolvedValue({
        connection: sampleConnection,
      }),
      listConnections: vi.fn().mockResolvedValue([sampleConnection]),
      disconnectConnection: vi.fn().mockResolvedValue({
        ...sampleConnection,
        status: "REVOKED",
      }),
      ...overrides,
    } as unknown as SocialConnectionService;

    return {
      controller: new SocialConnectionController(
        service,
        contextResolver,
        () => "http://localhost:3000",
      ),
      service,
    };
  }

  it("initiates Meta OAuth with optional redirectPath", async () => {
    const { controller } = createController();
    const request = new Request(
      "http://localhost/api/v1/social-accounts/connections/meta/initiate",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirectPath: "/settings/accounts" }),
      },
    );

    const response = await controller.initiateMeta(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.authorizationUrl).toContain("facebook.com");
  });

  it("ignores client-supplied organizationId/userId query params in OAuth callback", async () => {
    const { controller, service } = createController();
    const request = new Request(
      "http://localhost/api/v1/social-accounts/connections/meta/callback?code=c1&state=s1&organizationId=spoofed&userId=spoofed",
    );

    const response = await controller.handleMetaCallback(request);
    const json = await response.json();

    expect(service.handleMetaOAuthCallback).toHaveBeenCalledWith({
      code: "c1",
      state: "s1",
    });
    expect(response.status).toBe(200);
    expect(json.data.status).toBe("connected");
    expect("credentials" in json.data.connection).toBe(false);
  });

  it("redirects safely without tokens when redirectPath is present", async () => {
    const { controller } = createController({
      handleMetaOAuthCallback: vi.fn().mockResolvedValue({
        connection: sampleConnection,
        redirectPath: "/settings/accounts",
      }),
    });

    const request = new Request(
      "http://localhost/api/v1/social-accounts/connections/meta/callback?code=c1&state=s1",
    );

    const response = await controller.handleMetaCallback(request);
    const location = response.headers.get("location");

    expect(response.status).toBe(302);
    expect(location).toBe(
      `http://localhost:3000/settings/accounts?connectionId=${connectionId}&status=connected`,
    );
    expect(location).not.toContain("token");
  });

  it("returns 400 on invalid redirectPath during initiation", async () => {
    const { controller, service } = createController();
    const request = new Request(
      "http://localhost/api/v1/social-accounts/connections/meta/initiate",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirectPath: "https://evil.example" }),
      },
    );

    const response = await controller.initiateMeta(request);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(service.initiateMetaOAuth).not.toHaveBeenCalled();
  });

  it("lists and disconnects organization connections without exposing credentials", async () => {
    const { controller } = createController();

    const listRes = await controller.list(
      new Request("http://localhost/api/v1/social-accounts/connections"),
    );
    const listJson = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listJson.data.items).toHaveLength(1);
    expect("credentials" in listJson.data.items[0]).toBe(false);

    const disconnectRes = await controller.disconnect(
      new Request(
        `http://localhost/api/v1/social-accounts/connections/${connectionId}/disconnect`,
        { method: "POST" },
      ),
      connectionId,
    );
    const disconnectJson = await disconnectRes.json();
    expect(disconnectRes.status).toBe(200);
    expect(disconnectJson.data.status).toBe("REVOKED");
  });
});
