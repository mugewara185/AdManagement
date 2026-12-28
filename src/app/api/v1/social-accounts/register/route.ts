import { socialAccountController } from "@/modules/social-accounts/controllers/social-account.controller";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return socialAccountController.register(request);
}
