import { socialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ connectionId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { connectionId } = await context.params;
  return socialAccountController.listAvailable(request, connectionId);
}
