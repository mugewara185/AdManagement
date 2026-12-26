import { z, type ZodTypeAny } from "zod";
import { AppError } from "@/modules/shared/errors/app-error";

export interface ValidationIssue {
  path: string;
  message: string;
}

export function validateData<TSchema extends ZodTypeAny>(
  schema: TSchema,
  input: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(input);

  if (!result.success) {
    const details: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));

    throw AppError.validation("Validation failed", details);
  }

  return result.data;
}

export async function validateRequestBody<TSchema extends ZodTypeAny>(
  request: Request,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    throw AppError.badRequest("Invalid JSON payload");
  }

  return validateData(schema, body);
}

export function validateSearchParams<TSchema extends ZodTypeAny>(
  request: Request,
  schema: TSchema,
): z.infer<TSchema> {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  return validateData(schema, params);
}
