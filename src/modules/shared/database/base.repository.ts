import type { FilterQuery, Model, SortOrder, UpdateQuery } from "mongoose";

export interface FindOptions {
  limit?: number;
  skip?: number;
  sort?: Record<string, SortOrder>;
}

export abstract class BaseRepository<T> {
  protected readonly model: Model<T>;

  constructor(model: Model<T>) {
    this.model = model;
  }

  async findById(id: string): Promise<T | null> {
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
    return created.toObject() as T;
  }

  async updateById(id: string, update: UpdateQuery<T>): Promise<T | null> {
    const updated = await this.model
      .findByIdAndUpdate(id, update, { new: true, runValidators: true })
      .lean<T>()
      .exec();

    return updated ?? null;
  }

  async deleteById(id: string): Promise<T | null> {
    const deleted = await this.model.findByIdAndDelete(id).lean<T>().exec();
    return deleted ?? null;
  }
}
