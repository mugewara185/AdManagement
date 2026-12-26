import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("environment validation", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses valid server environment variables", async () => {
    vi.stubEnv("MONGODB_URI", "mongodb://127.0.0.1:27017/adpilot_test");
    vi.stubEnv("NODE_ENV", "test");

    const { parseEnv } = await import("@/lib/env");
    const parsed = parseEnv(process.env);

    expect(parsed).toEqual({
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/adpilot_test",
    });
  });

  it("throws when MONGODB_URI is missing or invalid", async () => {
    vi.stubEnv("MONGODB_URI", "mongodb://127.0.0.1:27017/adpilot_test");
    const { parseEnv } = await import("@/lib/env");

    expect(() => parseEnv({ NODE_ENV: "test" })).toThrow(/MONGODB_URI/);
    expect(() => parseEnv({ NODE_ENV: "test", MONGODB_URI: "http://invalid" })).toThrow(
      /mongodb:\/\//,
    );
  });
});
