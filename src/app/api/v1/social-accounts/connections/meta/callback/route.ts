import { socialConnectionController } from "@/modules/social-accounts/controllers/social-connection.controller";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return socialConnectionController.handleMetaCallback(request);
}
