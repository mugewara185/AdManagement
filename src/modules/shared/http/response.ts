import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { logger } from "@/modules/shared/logging/logger";

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message: string;
}

export interface ApiErrorPayload {
  message: string;
  code: string;
  status: number;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorPayload;
}

export function ok<T>(
  data: T,
  message = "OK",
  init?: ResponseInit,
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json(
    {
      success: true,
      data,
      message,
    },
    {
      ...init,
      status: init?.status ?? 200,
    },
  );
}

function formatZodIssues(error: ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function fail(error: unknown): NextResponse<ApiErrorResponse> {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error("Operational server error", {
        code: error.code,
        status: error.statusCode,
        error,
      });
    }

    return NextResponse.json(
      {
        error: {
          message: error.message,
          code: error.code,
          status: error.statusCode,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          message: "Validation failed",
          code: ERROR_CODES.VALIDATION_ERROR,
          status: 400,
          details: formatZodIssues(error),
        },
      },
      { status: 400 },
    );
  }

  logger.error("Unhandled API error", { error });

  return NextResponse.json(
    {
      error: {
        message: "Internal server error",
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        status: 500,
      },
    },
    { status: 500 },
  );
}
