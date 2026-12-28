import { AppError } from "@/modules/shared/errors/app-error";
import type {
  MetaAdAccountDto,
  MetaPermissionsResponseDto,
  MetaTokenResponseDto,
  MetaUserIdentityResponseDto,
} from "@/modules/social-accounts/providers/meta/meta.schemas";
import type {
  MetaDiscoveredAdAccount,
  MetaTokenResult,
  MetaUserIdentity,
} from "@/modules/social-accounts/providers/meta/meta.types";

const META_ACT_PREFIX_PATTERN = /^act_(\d+)$/;
const META_NUMERIC_ID_PATTERN = /^\d+$/;
const ISO_4217_PATTERN = /^[A-Z]{3}$/;

export function normalizeMetaAccountId(rawId: string): string {
  const trimmed = rawId.trim();
  if (META_ACT_PREFIX_PATTERN.test(trimmed)) {
    return trimmed;
  }
  if (META_NUMERIC_ID_PATTERN.test(trimmed)) {
    return `act_${trimmed}`;
  }
  throw AppError.badRequest("Invalid Meta ad account ID format", {
    externalAccountId: trimmed,
  });
}

function mapMetaAccountStatus(statusCode: number | undefined): "ACTIVE" | "DISABLED" {
  // Meta Graph API account_status: 1 = ACTIVE, 201 = ANY_ACTIVE.
  // Undefined defaults to ACTIVE for minimal responses without status.
  if (statusCode === undefined || statusCode === 1 || statusCode === 201) {
    return "ACTIVE";
  }
  return "DISABLED";
}

export function mapMetaAdAccount(dto: MetaAdAccountDto): MetaDiscoveredAdAccount {
  const normalizedCurrency = dto.currency?.trim().toUpperCase();

  return {
    externalAccountId: normalizeMetaAccountId(dto.id),
    name: dto.name.trim(),
    ...(normalizedCurrency && ISO_4217_PATTERN.test(normalizedCurrency)
      ? { currency: normalizedCurrency }
      : {}),
    ...(dto.timezone_name ? { timezone: dto.timezone_name } : {}),
    ...(dto.account_status !== undefined
      ? { platformStatusCode: dto.account_status }
      : {}),
    accountStatus: mapMetaAccountStatus(dto.account_status),
  };
}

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
