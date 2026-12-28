import { describe, expect, it } from "vitest";
import { DatabaseTestModel } from "@/modules/shared/database/database-test.model";

describe("DatabaseTestModel", () => {
  it("registers the model with name DatabaseTest", () => {
    expect(DatabaseTestModel.modelName).toBe("DatabaseTest");
  });

  it("defines required name, description, unique runId, and timestamps", () => {
    const { schema } = DatabaseTestModel;

    expect(schema.path("name")).toBeDefined();
    expect(schema.path("name").options.required).toBe(true);

    expect(schema.path("description")).toBeDefined();
    expect(schema.path("description").options.required).toBe(true);

    expect(schema.path("runId")).toBeDefined();
    expect(schema.path("runId").options.required).toBe(true);
    expect(schema.path("runId").options.unique).toBe(true);

    expect(schema.options.timestamps).toBe(true);
    expect(schema.path("createdAt")).toBeDefined();
    expect(schema.path("updatedAt")).toBeDefined();
  });
});
