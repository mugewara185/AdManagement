import { socialConnectionController } from "@/modules/social-accounts/controllers/social-connection.controller";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ connectionId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { connectionId } = await context.params;
  return socialConnectionController.disconnect(request, connectionId);
}
