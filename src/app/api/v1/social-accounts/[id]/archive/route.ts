import { socialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return socialAccountController.archive(request, id);
}
