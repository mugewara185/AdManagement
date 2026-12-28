import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decodeEncryptionKey,
  decryptSecret,
  encryptSecret,
  getEncryptionKeyRingFromEnv,
  sha256Hex,
  type EncryptionKeyRing,
} from "@/modules/shared/crypto/encryption";

function createTestKeyRing(version = "v1"): EncryptionKeyRing {
  return {
    activeKeyVersion: version,
    keys: {
      [version]: randomBytes(32),
    },
  };
}

describe("crypto/encryption", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("performs AES-256-GCM encrypt/decrypt round trip", () => {
    const keyRing = createTestKeyRing("v1");
    const plaintext = "EAABsbCS1iHgBO_sample_meta_token";

    const encrypted = encryptSecret(plaintext, keyRing);

    expect(encrypted.algorithm).toBe("aes-256-gcm");
    expect(encrypted.keyVersion).toBe("v1");
    expect(encrypted.ciphertext).not.toContain(plaintext);
    expect(Buffer.from(encrypted.iv, "base64").length).toBe(12);
    expect(Buffer.from(encrypted.authTag, "base64").length).toBe(16);

    expect(decryptSecret(encrypted, keyRing)).toBe(plaintext);
  });

  it("uses a unique random 12-byte IV for repeated encryption of the same plaintext", () => {
    const keyRing = createTestKeyRing("v1");
    const first = encryptSecret("same-secret", keyRing);
    const second = encryptSecret("same-secret", keyRing);

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("rejects tampered ciphertext", () => {
    const keyRing = createTestKeyRing("v1");
    const encrypted = encryptSecret("sensitive-token", keyRing);
    const tampered = Buffer.from(encrypted.ciphertext, "base64");
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;

    expect(() =>
      decryptSecret(
        { ...encrypted, ciphertext: tampered.toString("base64") },
        keyRing,
      ),
    ).toThrow();
  });

  it("rejects tampered authentication tag", () => {
    const keyRing = createTestKeyRing("v1");
    const encrypted = encryptSecret("sensitive-token", keyRing);
    const tampered = Buffer.from(encrypted.authTag, "base64");
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;

    expect(() =>
      decryptSecret({ ...encrypted, authTag: tampered.toString("base64") }, keyRing),
    ).toThrow();
  });

  it("rejects missing encryption key (fail closed)", () => {
    expect(() => decodeEncryptionKey(undefined)).toThrow(/required/i);
    expect(() => decodeEncryptionKey("   ")).toThrow(/required/i);
    expect(() => getEncryptionKeyRingFromEnv({})).toThrow(/required/i);
  });

  it("rejects invalid base64 or wrong-length encryption keys", () => {
    expect(() => decodeEncryptionKey("not!valid!base64")).toThrow(/base64/i);
    expect(() => decodeEncryptionKey(randomBytes(16).toString("base64"))).toThrow(
      /32 bytes/i,
    );
    expect(() => decodeEncryptionKey(randomBytes(64).toString("base64"))).toThrow(
      /32 bytes/i,
    );
  });

  it("rejects unknown key versions on decryption", () => {
    const v1Ring = createTestKeyRing("v1");
    const v2Ring = createTestKeyRing("v2");
    const encrypted = encryptSecret("token-under-v1", v1Ring);

    expect(() => decryptSecret(encrypted, v2Ring)).toThrow(/Unknown encryption key version: v1/);
  });

  it("hashes values deterministically with SHA-256 hex", () => {
    const hash1 = sha256Hex("opaque-state-value");
    const hash2 = sha256Hex("opaque-state-value");
    const hash3 = sha256Hex("different-state-value");

    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });
});
