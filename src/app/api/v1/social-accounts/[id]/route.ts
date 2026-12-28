import { socialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return socialAccountController.getById(request, id);
}
