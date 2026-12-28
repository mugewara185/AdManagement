import mongoose, { type Mongoose } from "mongoose";
import { env } from "@/lib/env";
import { logger } from "@/modules/shared/logging/logger";

if (typeof window !== "undefined") {
  throw new Error("Database connection module cannot be imported in client-side code.");
}

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
  listenersRegistered: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var __adpilotMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__adpilotMongooseCache ?? {
  conn: null,
  promise: null,
  listenersRegistered: false,
};

globalThis.__adpilotMongooseCache = cached;

const READY_STATE = {
  DISCONNECTED: 0,
  CONNECTED: 1,
  CONNECTING: 2,
  DISCONNECTING: 3,
} as const;

function registerLifecycleListeners(): void {
  if (cached.listenersRegistered) {
    return;
  }

  cached.listenersRegistered = true;

  mongoose.connection.on("connected", () => {
    logger.info("MongoDB connected");
  });

  mongoose.connection.on("disconnected", () => {
    cached.conn = null;
    cached.promise = null;
    logger.warn("MongoDB disconnected");
  });

  mongoose.connection.on("error", (error: unknown) => {
    logger.error("MongoDB connection error", { error });
  });
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === READY_STATE.CONNECTED;
}

export function resetDatabaseCache(): void {
  cached.conn = null;
  cached.promise = null;
}

export async function connectToDatabase(): Promise<Mongoose> {
  registerLifecycleListeners();

  if (isDatabaseConnected()) {
    cached.conn = cached.conn ?? mongoose;
    return cached.conn;
  }

  // If a previously resolved promise exists but the connection dropped unexpectedly,
  // clear the stale cache so we do not return a disconnected instance.
  if (
    cached.promise &&
    mongoose.connection.readyState !== READY_STATE.CONNECTING
  ) {
    cached.conn = null;
    cached.promise = null;
  }

if (!cached.promise) {
  cached.promise = mongoose
    .connect(env.MONGODB_URI, {
      bufferCommands: false,
    })
    .then(async (instance) => {
      cached.conn = instance;

      const db = instance.connection.db;

      if (db) {
        logger.info("MongoDB connected successfully", {
          database: db.databaseName,
        });

        const collections = await db.listCollections().toArray();

        logger.info("MongoDB collections", {
          database: db.databaseName,
          collections: collections.map((collection) => collection.name),
        });
      }

      return instance;
    })
    .catch((error: unknown) => {
      cached.conn = null;
      cached.promise = null;

      logger.error("Failed to connect to MongoDB", { error });

      throw error;
    });
}

  cached.conn = await cached.promise;
  return cached.conn;
}
