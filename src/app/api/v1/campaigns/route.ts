import { campaignController } from "@/modules/campaigns/controllers/campaign.controller";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return campaignController.create(request);
}

export async function GET(request: Request) {
  return campaignController.list(request);
}
