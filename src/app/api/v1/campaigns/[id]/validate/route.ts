import { campaignController } from "@/modules/campaigns/controllers/campaign.controller";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return campaignController.validate(request, id);
}
