import { model, models, Schema, type Model, type Types } from "mongoose";

export interface DatabaseTest {
  _id: Types.ObjectId | string;
  name: string;
  description: string;
  runId: string;
  createdAt: Date;
  updatedAt: Date;
}

const databaseTestSchema = new Schema<DatabaseTest>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    runId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

export const DatabaseTestModel: Model<DatabaseTest> =
  (models.DatabaseTest as Model<DatabaseTest> | undefined) ??
  model<DatabaseTest>("DatabaseTest", databaseTestSchema);
