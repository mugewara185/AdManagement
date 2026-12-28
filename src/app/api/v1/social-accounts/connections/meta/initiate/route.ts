import { socialConnectionController } from "@/modules/social-accounts/controllers/social-connection.controller";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return socialConnectionController.initiateMeta(request);
}
