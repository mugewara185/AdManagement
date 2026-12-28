import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { metaErrorEnvelopeSchema } from "@/modules/social-accounts/providers/meta/meta.schemas";

/**
 * Maps Meta Graph / OAuth API errors to sanitized AppError instances.
 * Never includes raw provider error messages, tokens, codes, or app secrets.
 */
export function mapMetaErrorToAppError(status: number, body: unknown): AppError {
  const parsed = metaErrorEnvelopeSchema.safeParse(body);
  const metaCode = parsed.success ? parsed.data.error.code : undefined;

  // Meta error code 190 = invalid/expired access token
  if (metaCode === 190 || status === 401) {
    return new AppError({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHORIZED,
      message: "Meta authorization is invalid or has expired",
      details: metaCode !== undefined ? { provider: "META", providerCode: metaCode } : undefined,
    });
  }

  // Meta error codes 10 / 200-299 = permission errors
  if (
    status === 403 ||
    metaCode === 10 ||
    (metaCode !== undefined && metaCode >= 200 && metaCode < 300)
  ) {
    return new AppError({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
      message: "Meta permissions are insufficient for this operation",
      details: metaCode !== undefined ? { provider: "META", providerCode: metaCode } : undefined,
    });
  }

  if (status >= 400 && status < 500) {
    return new AppError({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
      message: "Meta request was rejected",
      details: metaCode !== undefined ? { provider: "META", providerCode: metaCode } : undefined,
    });
  }

  return new AppError({
    statusCode: 502,
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    message: "Meta service returned an unexpected error",
  });
}

export function createMetaTimeoutError(): AppError {
  return new AppError({
    statusCode: 504,
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    message: "Meta service request timed out",
  });
}

export function createMetaMalformedResponseError(): AppError {
  return new AppError({
    statusCode: 502,
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    message: "Meta service returned an invalid response",
  });
}

export function createMetaConfigError(missingKeys: string[]): AppError {
  return new AppError({
    statusCode: 503,
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    message: "Meta integration is not configured",
    details: { missingKeys },
  });
}
