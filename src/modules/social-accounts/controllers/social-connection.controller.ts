import { NextResponse } from "next/server";
import {
  defaultOrganizationContextResolver,
  type OrganizationContextResolver,
} from "@/modules/shared/context/organization-context";
import { AppError } from "@/modules/shared/errors/app-error";
import { fail, ok } from "@/modules/shared/http/response";
import { validateData } from "@/modules/shared/validation/validate";
import { initiateOAuthSchema } from "@/modules/social-accounts/schemas/social-account.schema";
import {
  SocialConnectionService,
  socialConnectionService,
} from "@/modules/social-accounts/services/social-connection.service";

async function parseOptionalInitiateBody(
  request: Request,
): Promise<{ redirectPath?: string }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength === "0") {
    return {};
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw AppError.badRequest("Invalid request body");
  }

  if (rawText.trim().length === 0) {
    return {};
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw AppError.badRequest("Invalid JSON payload");
  }

  return validateData(initiateOAuthSchema, parsedJson);
}

export class SocialConnectionController {
  constructor(
    private readonly service: SocialConnectionService = socialConnectionService,
    private readonly contextResolver: OrganizationContextResolver = defaultOrganizationContextResolver,
    private readonly appBaseUrlProvider: () => string | undefined = () =>
      process.env.APP_BASE_URL,
  ) {}

  async initiateMeta(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const input = await parseOptionalInitiateBody(request);
      const result = await this.service.initiateMetaOAuth(context, input);
      return ok(result, "Meta OAuth initiated");
    } catch (error) {
      return fail(error);
    }
  }

  async handleMetaCallback(request: Request) {
    try {
      const url = new URL(request.url);
      const code = url.searchParams.get("code") ?? undefined;
      const state = url.searchParams.get("state") ?? undefined;
      const errorParam = url.searchParams.get("error") ?? undefined;

      const result = await this.service.handleMetaOAuthCallback({
        ...(code !== undefined ? { code } : {}),
        ...(state !== undefined ? { state } : {}),
        ...(errorParam !== undefined ? { error: errorParam } : {}),
      });

      const appBaseUrl = this.appBaseUrlProvider()?.trim();
      if (result.redirectPath && appBaseUrl) {
        const redirectTarget = new URL(result.redirectPath, appBaseUrl);
        redirectTarget.searchParams.set("connectionId", result.connection._id);
        redirectTarget.searchParams.set("status", "connected");
        return NextResponse.redirect(redirectTarget.toString(), { status: 302 });
      }

      return ok(
        {
          connection: result.connection,
          status: "connected",
        },
        "Meta connection established",
      );
    } catch (error) {
      return fail(error);
    }
  }

  async list(request: Request) {
    try {
      const context = await this.contextResolver.resolve(request);
      const items = await this.service.listConnections(context);
      return ok({ items }, "Social connections retrieved");
    } catch (error) {
      return fail(error);
    }
  }

  async disconnect(request: Request, connectionId: string) {
    try {
      const context = await this.contextResolver.resolve(request);
      const connection = await this.service.disconnectConnection(context, connectionId);
      return ok(connection, "Social connection disconnected");
    } catch (error) {
      return fail(error);
    }
  }
}

export const socialConnectionController = new SocialConnectionController();
