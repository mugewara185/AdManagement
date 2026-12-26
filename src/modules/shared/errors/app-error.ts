export const ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  DATABASE_ERROR: "DATABASE_ERROR",
  INTERNAL_SERVER_ERROR: "INTERNAL_SERVER_ERROR",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppErrorOptions {
  statusCode: number;
  code: ErrorCode | string;
  message: string;
  details?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode | string;
  public readonly details?: unknown;
  public readonly isOperational = true;

  constructor({ statusCode, code, message, details }: AppErrorOptions) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  static badRequest(message = "Bad request", details?: unknown): AppError {
    return new AppError({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
      message,
      details,
    });
  }

  static validation(message = "Validation failed", details?: unknown): AppError {
    return new AppError({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message,
      details,
    });
  }

  static notFound(message = "Resource not found", details?: unknown): AppError {
    return new AppError({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
      message,
      details,
    });
  }

  static conflict(message = "Resource conflict", details?: unknown): AppError {
    return new AppError({
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
      message,
      details,
    });
  }

  static internal(message = "Internal server error", details?: unknown): AppError {
    return new AppError({
      statusCode: 500,
      code: ERROR_CODES.INTERNAL_SERVER_ERROR,
      message,
      details,
    });
  }
}
