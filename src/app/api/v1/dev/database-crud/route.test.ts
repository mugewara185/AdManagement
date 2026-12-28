import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@/modules/shared/errors/app-error";

const mockConnectToDatabase = vi.hoisted(() => vi.fn());
const mockModel = vi.hoisted(() => ({
  create: vi.fn(),
  findById: vi.fn(),
  findByIdAndUpdate: vi.fn(),
  findByIdAndDelete: vi.fn(),
}));

vi.mock("@/modules/shared/database/connection", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/modules/shared/database/database-test.model", () => ({
  DatabaseTestModel: mockModel,
}));

import { POST } from "@/app/api/v1/dev/database-crud/route";

function createQueryChain<T>(resolvedValue: T) {
  return {
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(resolvedValue),
  };
}

describe("POST /api/v1/dev/database-crud", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 404 when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      error: {
        message: "Not found",
        code: ERROR_CODES.NOT_FOUND,
        status: 404,
      },
    });
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 404 when NODE_ENV is test", async () => {
    vi.stubEnv("NODE_ENV", "test");

    const response = await POST();
    expect(response.status).toBe(404);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("executes full CRUD sequence in development and returns structured results", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockConnectToDatabase.mockResolvedValueOnce({});

    let capturedRunId = "";
    const docId = "507f1f77bcf86cd799439011";

    mockModel.create.mockImplementationOnce(async (doc: { name: string; description: string; runId: string }) => {
      capturedRunId = doc.runId;
      return {
        _id: { toString: () => docId },
        name: doc.name,
        description: doc.description,
        runId: doc.runId,
      };
    });

    mockModel.findById
      .mockImplementationOnce(() =>
        createQueryChain({
          _id: docId,
          name: `smoke-test-${capturedRunId}`,
          description: "Temporary MongoDB CRUD integration smoke test document",
          runId: capturedRunId,
        }),
      )
      .mockImplementationOnce(() =>
        createQueryChain({
          _id: docId,
          name: `smoke-test-updated-${capturedRunId}`,
          description: "Temporary MongoDB CRUD integration smoke test document",
          runId: capturedRunId,
        }),
      )
      .mockImplementationOnce(() => createQueryChain(null));

    mockModel.findByIdAndUpdate.mockImplementationOnce(() =>
      createQueryChain({
        _id: docId,
        name: `smoke-test-updated-${capturedRunId}`,
        description: "Temporary MongoDB CRUD integration smoke test document",
        runId: capturedRunId,
      }),
    );

    mockModel.findByIdAndDelete.mockImplementationOnce(() =>
      createQueryChain({
        _id: docId,
        name: `smoke-test-updated-${capturedRunId}`,
      }),
    );

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(mockModel.create).toHaveBeenCalledTimes(1);
    expect(mockModel.findById).toHaveBeenCalledTimes(3);
    expect(mockModel.findByIdAndUpdate).toHaveBeenCalledWith(
      docId,
      { name: `smoke-test-updated-${capturedRunId}` },
      { new: true, runValidators: true },
    );
    expect(mockModel.findByIdAndDelete).toHaveBeenCalledTimes(1);
    expect(mockModel.findByIdAndDelete).toHaveBeenCalledWith(docId);

    expect(body.success).toBe(true);
    expect(body.message).toBe("MongoDB CRUD smoke test passed");
    expect(body.data.runId).toBe(capturedRunId);
    expect(body.data.documentId).toBe(docId);
    expect(body.data.operations).toEqual({
      connect: { ok: true },
      create: {
        ok: true,
        id: docId,
        name: `smoke-test-${capturedRunId}`,
        description: "Temporary MongoDB CRUD integration smoke test document",
        runId: capturedRunId,
      },
      readAfterCreate: {
        ok: true,
        found: true,
        name: `smoke-test-${capturedRunId}`,
      },
      update: {
        ok: true,
        name: `smoke-test-updated-${capturedRunId}`,
      },
      readAfterUpdate: {
        ok: true,
        found: true,
        verified: true,
        name: `smoke-test-updated-${capturedRunId}`,
      },
      delete: {
        ok: true,
        deleted: true,
      },
      verifyDeleted: {
        ok: true,
        exists: false,
      },
    });
  });

  it("cleans up the created document in finally when an intermediate operation fails and hides raw errors", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockConnectToDatabase.mockResolvedValueOnce({});

    const docId = "507f1f77bcf86cd799439012";

    mockModel.create.mockResolvedValueOnce({
      _id: { toString: () => docId },
      name: "smoke-test-123",
      description: "Temporary MongoDB CRUD integration smoke test document",
      runId: "123",
    });

    mockModel.findById.mockImplementationOnce(() =>
      createQueryChain({
        _id: docId,
        name: "smoke-test-123",
      }),
    );

    mockModel.findByIdAndUpdate.mockImplementationOnce(() => ({
      lean: vi.fn().mockReturnThis(),
      exec: vi.fn().mockRejectedValueOnce(new Error("mongodb+srv://user:secret@cluster.example.net/db failed")),
    }));

    const cleanupExec = vi.fn().mockResolvedValueOnce({ _id: docId });
    mockModel.findByIdAndDelete.mockImplementationOnce(() => ({
      exec: cleanupExec,
    }));

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: {
        message: "Internal server error",
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        status: 500,
      },
    });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(JSON.stringify(body)).not.toContain("mongodb+srv://");

    expect(mockModel.findByIdAndDelete).toHaveBeenCalledWith(docId);
    expect(cleanupExec).toHaveBeenCalledTimes(1);
  });

  it("returns 500 without exposing credentials when connectToDatabase fails", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockConnectToDatabase.mockRejectedValueOnce(
      new Error("Authentication failed for mongodb+srv://admin:supersecret@atlas.mongodb.net/app"),
    );

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: {
        message: "Internal server error",
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        status: 500,
      },
    });
    expect(mockModel.findByIdAndDelete).not.toHaveBeenCalled();
  });
});
