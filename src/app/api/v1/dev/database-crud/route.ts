import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { DatabaseTestModel } from "@/modules/shared/database/database-test.model";
import { AppError } from "@/modules/shared/errors/app-error";
import { fail, ok, type ApiErrorResponse, type ApiSuccessResponse } from "@/modules/shared/http/response";
import { logger } from "@/modules/shared/logging/logger";

export const dynamic = "force-dynamic";

export interface DatabaseCrudOperationResults {
  connect: { ok: boolean };
  create: {
    ok: boolean;
    id: string;
    name: string;
    description: string;
    runId: string;
  };
  readAfterCreate: {
    ok: boolean;
    found: boolean;
    name: string;
  };
  update: {
    ok: boolean;
    name: string;
  };
  readAfterUpdate: {
    ok: boolean;
    found: boolean;
    verified: boolean;
    name: string;
  };
  delete: {
    ok: boolean;
    deleted: boolean;
  };
  verifyDeleted: {
    ok: boolean;
    exists: boolean;
  };
}

export interface DatabaseCrudSmokeTestData {
  runId: string;
  documentId: string;
  operations: DatabaseCrudOperationResults;
}

export async function POST(): Promise<
  NextResponse<ApiSuccessResponse<DatabaseCrudSmokeTestData> | ApiErrorResponse>
> {
  if (process.env.NODE_ENV !== "development") {
    return fail(AppError.notFound("Not found"));
  }

  const runId = randomUUID();
  const initialName = `smoke-test-${runId}`;
  const updatedName = `smoke-test-updated-${runId}`;
  const description = "Temporary MongoDB CRUD integration smoke test document";

  let createdId: string | null = null;
  let deletedInFlow = false;

  try {
    const { connectToDatabase } = await import("@/modules/shared/database/connection");
    await connectToDatabase();

    const created = await DatabaseTestModel.create({
      name: initialName,
      description,
      runId,
    });
    createdId = created._id.toString();

    const foundAfterCreate = await DatabaseTestModel.findById(createdId).lean().exec();
    if (!foundAfterCreate) {
      throw AppError.internal("Failed to read created test document");
    }

    const updated = await DatabaseTestModel.findByIdAndUpdate(
      createdId,
      { name: updatedName },
      { new: true, runValidators: true },
    )
      .lean()
      .exec();
    if (!updated) {
      throw AppError.internal("Failed to update test document");
    }

    const foundAfterUpdate = await DatabaseTestModel.findById(createdId).lean().exec();
    if (!foundAfterUpdate || foundAfterUpdate.name !== updatedName) {
      throw AppError.internal("Failed to verify updated test document");
    }

    const deleted = await DatabaseTestModel.findByIdAndDelete(createdId).lean().exec();
    if (!deleted) {
      throw AppError.internal("Failed to delete test document");
    }
    deletedInFlow = true;

    const afterDelete = await DatabaseTestModel.findById(createdId).lean().exec();
    if (afterDelete !== null) {
      throw AppError.internal("Test document still exists after deletion");
    }

    logger.info("MongoDB CRUD smoke test passed", {
      runId,
      documentId: createdId,
    });

    return ok<DatabaseCrudSmokeTestData>(
      {
        runId,
        documentId: createdId,
        operations: {
          connect: { ok: true },
          create: {
            ok: true,
            id: createdId,
            name: created.name,
            description: created.description,
            runId: created.runId,
          },
          readAfterCreate: {
            ok: true,
            found: true,
            name: foundAfterCreate.name,
          },
          update: {
            ok: true,
            name: updated.name,
          },
          readAfterUpdate: {
            ok: true,
            found: true,
            verified: true,
            name: foundAfterUpdate.name,
          },
          delete: {
            ok: true,
            deleted: true,
          },
          verifyDeleted: {
            ok: true,
            exists: false,
          },
        },
      },
      "MongoDB CRUD smoke test passed",
    );
  } catch (error) {
    return fail(error);
  } finally {
    if (createdId && !deletedInFlow) {
      try {
        await DatabaseTestModel.findByIdAndDelete(createdId).exec();
        logger.info("Cleaned up temporary DatabaseTest document after failure", {
          runId,
          documentId: createdId,
        });
      } catch (cleanupError) {
        logger.warn("Failed to clean up temporary DatabaseTest document", {
          runId,
          documentId: createdId,
          error: cleanupError,
        });
      }
    }
  }
}
