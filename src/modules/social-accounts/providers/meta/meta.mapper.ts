import type {
  MetaPermissionsResponseDto,
  MetaTokenResponseDto,
  MetaUserIdentityResponseDto,
} from "@/modules/social-accounts/providers/meta/meta.schemas";
import type {
  MetaTokenResult,
  MetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.types";

export function mapMetaTokenResponse(
  dto: MetaTokenResponseDto,
  now: Date = new Date(),
): MetaTokenResult {
  const expiresAt =
    typeof dto.expires_in === "number"
      ? new Date(now.getTime() + dto.expires_in * 1000)
      : undefined;

  return {
    accessToken: dto.access_token,
    ...(dto.token_type !== undefined ? { tokenType: dto.token_type } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}

export function mapMetaUserIdentity(
  dto: MetaUserIdentityResponseDto,
): MetaUserIdentity {
  return {
    externalUserId: dto.id,
    ...(dto.name !== undefined ? { displayName: dto.name } : {}),
  };
}

export function mapMetaGrantedPermissions(dto: MetaPermissionsResponseDto): string[] {
  return dto.data
    .filter((item) => item.status === "granted")
    .map((item) => item.permission);
}
