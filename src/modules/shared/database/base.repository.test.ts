import { Types, type Model } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { AppError, ERROR_CODES } from "@/modules/shared/errors/app-error";
import { BaseRepository, isStrictObjectId } from "@/modules/shared/database/base.repository";

interface TestEntity {
  _id: string;
  name: string;
}

class TestRepository extends BaseRepository<TestEntity> {}

function createMockModel() {
  const chain = {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn(),
  };

  const model = {
    findById: vi.fn(() => chain),
    find: vi.fn(() => chain),
    create: vi.fn(),
    findByIdAndUpdate: vi.fn(() => chain),
    findByIdAndDelete: vi.fn(() => chain),
  };

  return { model: model as unknown as Model<TestEntity>, rawModel: model, chain };
}

describe("BaseRepository", () => {
  const validId = new Types.ObjectId().toString();

  it("validates strict 24-hex ObjectIds", () => {
    expect(isStrictObjectId(validId)).toBe(true);
    expect(isStrictObjectId("not-an-id")).toBe(false);
    expect(isStrictObjectId("twelvebytes!")).toBe(false);
  });

  it("throws 400 AppError for invalid ObjectIds without querying MongoDB", async () => {
    const { model, rawModel } = createMockModel();
    const repo = new TestRepository(model);

    for (const call of [
      () => repo.findById("invalid-id"),
      () => repo.updateById("invalid-id", { name: "Updated" }),
      () => repo.deleteById("invalid-id"),
    ]) {
      await expect(call()).rejects.toMatchObject({
        statusCode: 400,
        code: ERROR_CODES.BAD_REQUEST,
      });
    }

    expect(rawModel.findById).not.toHaveBeenCalled();
    expect(rawModel.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(rawModel.findByIdAndDelete).not.toHaveBeenCalled();
  });

  it("returns lean document from findById", async () => {
    const { model, rawModel, chain } = createMockModel();
    const expected: TestEntity = { _id: validId, name: "Launch Ad" };
    chain.exec.mockResolvedValueOnce(expected);

    const repo = new TestRepository(model);
    const result = await repo.findById(validId);

    expect(rawModel.findById).toHaveBeenCalledWith(validId);
    expect(chain.lean).toHaveBeenCalledTimes(1);
    expect(result).toEqual(expected);
  });

  it("applies sort, skip, and limit in find()", async () => {
    const { model, rawModel, chain } = createMockModel();
    const rows: TestEntity[] = [{ _id: validId, name: "A" }];
    chain.exec.mockResolvedValueOnce(rows);

    const repo = new TestRepository(model);
    const result = await repo.find({ name: "A" }, { sort: { name: 1 }, skip: 5, limit: 10 });

    expect(rawModel.find).toHaveBeenCalledWith({ name: "A" });
    expect(chain.sort).toHaveBeenCalledWith({ name: 1 });
    expect(chain.skip).toHaveBeenCalledWith(5);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(chain.lean).toHaveBeenCalledTimes(1);
    expect(result).toEqual(rows);
  });

  it("returns plain object from create() via toObject()", async () => {
    const { model, rawModel } = createMockModel();
    const createdDoc: TestEntity = { _id: validId, name: "Created" };
    rawModel.create.mockResolvedValueOnce({
      toObject: () => createdDoc,
    });

    const repo = new TestRepository(model);
    const result = await repo.create({ name: "Created" });

    expect(rawModel.create).toHaveBeenCalledWith({ name: "Created" });
    expect(result).toEqual(createdDoc);
  });

  it("runs validators and returns updated lean doc from updateById()", async () => {
    const { model, rawModel, chain } = createMockModel();
    const updated: TestEntity = { _id: validId, name: "Updated" };
    chain.exec.mockResolvedValueOnce(updated);

    const repo = new TestRepository(model);
    const result = await repo.updateById(validId, { name: "Updated" });

    expect(rawModel.findByIdAndUpdate).toHaveBeenCalledWith(
      validId,
      { name: "Updated" },
      { new: true, runValidators: true },
    );
    expect(chain.lean).toHaveBeenCalledTimes(1);
    expect(result).toEqual(updated);
  });

  it("returns deleted lean doc from deleteById()", async () => {
    const { model, rawModel, chain } = createMockModel();
    const deleted: TestEntity = { _id: validId, name: "Deleted" };
    chain.exec.mockResolvedValueOnce(deleted);

    const repo = new TestRepository(model);
    const result = await repo.deleteById(validId);

    expect(rawModel.findByIdAndDelete).toHaveBeenCalledWith(validId);
    expect(chain.lean).toHaveBeenCalledTimes(1);
    expect(result).toEqual(deleted);
  });

  it("throws AppError instance on invalid id", async () => {
    const { model } = createMockModel();
    const repo = new TestRepository(model);

    await expect(repo.findById("twelvebytes!")).rejects.toBeInstanceOf(AppError);
  });
});
