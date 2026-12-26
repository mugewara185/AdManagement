import mongoose, { type Mongoose } from "mongoose";
import { env } from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error("Database connection module cannot be imported in client-side code.");
}

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __adpilotMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__adpilotMongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.__adpilotMongooseCache = cached;

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function connectToDatabase(): Promise<Mongoose> {
  if (cached.conn && isDatabaseConnected()) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(env.MONGODB_URI, {
        bufferCommands: false,
      })
      .catch((error: unknown) => {
        cached.promise = null;
        throw error;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}
