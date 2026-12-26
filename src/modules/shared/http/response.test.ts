import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { fail, ok } from "@/modules/shared/http/response";

describe("HTTP response helpers", () => {
  it("returns a standardized success response from ok()", async () => {
    const response = ok({ id: "ad_1" }, "Ad created", { status: 201 });
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toEqual({
      success: true,
      data: { id: "ad_1" },
      message: "Ad created",
    });
  });

  it("formats AppError instances in fail()", async () => {
    const error = AppError.notFound("Ad not found", { id: "missing" });
    const response = fail(error);
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      error: {
        message: "Ad not found",
        code: ERROR_CODES.NOT_FOUND,
        status: 404,
        details: { id: "missing" },
      },
    });
  });

  it("formats ZodError instances as 400 VALIDATION_ERROR in fail()", async () => {
    const schema = z.object({ name: z.string().min(1) });
    const parsed = schema.safeParse({ name: "" });
    expect(parsed.success).toBe(false);

    const response = fail(parsed.error);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(body.error.status).toBe(400);
    expect(body.error.message).toBe("Validation failed");
    expect(Array.isArray(body.error.details)).toBe(true);
  });

  it("hides internal details for unknown errors in fail()", async () => {
    const response = fail(new Error("sensitive db stack"));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: {
        message: "Internal server error",
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        status: 500,
      },
    });
  });
});
