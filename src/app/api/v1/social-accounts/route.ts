import { socialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return socialAccountController.list(request);
}
