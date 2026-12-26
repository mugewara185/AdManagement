import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  const connection = {
    readyState: 0,
    on(event: string, listener: (...args: unknown[]) => void) {
      const current = listeners.get(event) ?? [];
      current.push(listener);
      listeners.set(event, current);
      return connection;
    },
    emit(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) {
        listener(...args);
      }
      return true;
    },
    removeAllListeners() {
      listeners.clear();
      return connection;
    },
  };

  return {
    connection,
    connect: vi.fn(),
  };
});

vi.mock("mongoose", () => ({
  default: {
    connection: mockState.connection,
    connect: mockState.connect,
  },
}));

vi.mock("@/lib/env", () => ({
  env: {
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/adpilot_test",
  },
}));

describe("MongoDB connection lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.connection.removeAllListeners();
    mockState.connection.readyState = 0;
    delete globalThis.__adpilotMongooseCache;
    vi.resetModules();
  });

  afterEach(() => {
    delete globalThis.__adpilotMongooseCache;
  });

  it("connects once and reuses the cached connection while connected", async () => {
    mockState.connect.mockImplementationOnce(async () => {
      mockState.connection.readyState = 1;
      return { connection: mockState.connection };
    });

    const { connectToDatabase, isDatabaseConnected } = await import(
      "@/modules/shared/database/connection"
    );

    expect(isDatabaseConnected()).toBe(false);

    const first = await connectToDatabase();
    const second = await connectToDatabase();

    expect(first).toBe(second);
    expect(isDatabaseConnected()).toBe(true);
    expect(mockState.connect).toHaveBeenCalledTimes(1);
  });

  it("shares an in-flight connection promise for concurrent callers", async () => {
    let resolveConnect: ((value: unknown) => void) | undefined;
    mockState.connect.mockImplementationOnce(() => {
      mockState.connection.readyState = 2;
      return new Promise((resolve) => {
        resolveConnect = resolve;
      });
    });

    const { connectToDatabase } = await import("@/modules/shared/database/connection");

    const p1 = connectToDatabase();
    const p2 = connectToDatabase();

    expect(mockState.connect).toHaveBeenCalledTimes(1);

    mockState.connection.readyState = 1;
    resolveConnect?.({ connection: mockState.connection });

    const [c1, c2] = await Promise.all([p1, p2]);
    expect(c1).toBe(c2);
  });

  it("recovers from a stale resolved promise after unexpected disconnection", async () => {
    const firstInstance = { id: "first" };
    const secondInstance = { id: "second" };

    mockState.connect
      .mockImplementationOnce(async () => {
        mockState.connection.readyState = 1;
        return firstInstance;
      })
      .mockImplementationOnce(async () => {
        mockState.connection.readyState = 1;
        return secondInstance;
      });

    const { connectToDatabase } = await import("@/modules/shared/database/connection");

    const first = await connectToDatabase();
    expect(first).toBe(firstInstance);

    // Simulate unexpected drop without clearing promise manually
    mockState.connection.readyState = 0;

    const second = await connectToDatabase();
    expect(second).toBe(secondInstance);
    expect(mockState.connect).toHaveBeenCalledTimes(2);
  });

  it("clears cache on disconnected event", async () => {
    mockState.connect
      .mockImplementationOnce(async () => {
        mockState.connection.readyState = 1;
        return { id: "first" };
      })
      .mockImplementationOnce(async () => {
        mockState.connection.readyState = 1;
        return { id: "second" };
      });

    const { connectToDatabase } = await import("@/modules/shared/database/connection");

    await connectToDatabase();
    mockState.connection.readyState = 0;
    mockState.connection.emit("disconnected");

    const reconnected = await connectToDatabase();
    expect(reconnected).toEqual({ id: "second" });
    expect(mockState.connect).toHaveBeenCalledTimes(2);
  });

  it("allows retrying after a failed connection attempt", async () => {
    mockState.connect
      .mockRejectedValueOnce(new Error("connection refused"))
      .mockImplementationOnce(async () => {
        mockState.connection.readyState = 1;
        return { id: "recovered" };
      });

    const { connectToDatabase } = await import("@/modules/shared/database/connection");

    await expect(connectToDatabase()).rejects.toThrow("connection refused");

    const recovered = await connectToDatabase();
    expect(recovered).toEqual({ id: "recovered" });
    expect(mockState.connect).toHaveBeenCalledTimes(2);
  });
});
