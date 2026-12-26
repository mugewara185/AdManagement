import {
  Types,
  type FilterQuery,
  type Model,
  type SortOrder,
  type UpdateQuery,
} from "mongoose";
import { AppError } from "@/modules/shared/errors/app-error";

export interface FindOptions {
  limit?: number;
  skip?: number;
  sort?: Record<string, SortOrder>;
}

export function isStrictObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id) && new Types.ObjectId(id).toString() === id;
}

export abstract class BaseRepository<T> {
  protected readonly model: Model<T>;

  constructor(model: Model<T>) {
    this.model = model;
  }

  protected assertValidId(id: string): void {
    if (!isStrictObjectId(id)) {
      throw AppError.badRequest("Invalid resource ID", { id });
    }
  }

  async findById(id: string): Promise<T | null> {
    this.assertValidId(id);
    const doc = await this.model.findById(id).lean<T>().exec();
    return doc ?? null;
  }

  async find(filter: FilterQuery<T> = {}, options: FindOptions = {}): Promise<T[]> {
    let query = this.model.find(filter);

    if (options.sort) {
      query = query.sort(options.sort);
    }

    if (typeof options.skip === "number") {
      query = query.skip(options.skip);
    }

    if (typeof options.limit === "number") {
      query = query.limit(options.limit);
    }

    return query.lean<T[]>().exec();
  }

  async create(data: Partial<T>): Promise<T> {
    const created = await this.model.create(data);
    return created.toObject<T>();
  }

  async updateById(id: string, update: UpdateQuery<T>): Promise<T | null> {
    this.assertValidId(id);
    const updated = await this.model
      .findByIdAndUpdate(id, update, { new: true, runValidators: true })
      .lean<T>()
      .exec();

    return updated ?? null;
  }

  async deleteById(id: string): Promise<T | null> {
    this.assertValidId(id);
    const deleted = await this.model.findByIdAndDelete(id).lean<T>().exec();
    return deleted ?? null;
  }
}
