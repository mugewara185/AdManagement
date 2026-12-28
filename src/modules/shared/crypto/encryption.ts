import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

if (typeof window !== "undefined") {
  throw new Error("Cryptographic module cannot be imported in client-side code.");
}

export const ENCRYPTION_ALGORITHM = "aes-256-gcm" as const;
const REQUIRED_KEY_BYTES = 32;
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const DEFAULT_KEY_VERSION = "v1";

export interface EncryptedSecret {
  algorithm: typeof ENCRYPTION_ALGORITHM;
  keyVersion: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface EncryptionKeyRing {
  activeKeyVersion: string;
  keys: Record<string, Buffer>;
}

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function decodeEncryptionKey(rawKey: string | undefined): Buffer {
  if (!rawKey || rawKey.trim().length === 0) {
    throw new Error("TOKEN_ENCRYPTION_KEY is required");
  }

  const normalized = rawKey.trim();
  if (!BASE64_PATTERN.test(normalized)) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be valid base64");
  }

  const key = Buffer.from(normalized, "base64");
  if (key.length !== REQUIRED_KEY_BYTES) {
    throw new Error(
      `TOKEN_ENCRYPTION_KEY must decode to exactly ${REQUIRED_KEY_BYTES} bytes`,
    );
  }

  return key;
}

export function getEncryptionKeyRingFromEnv(
  source: Record<string, string | undefined> = process.env,
): EncryptionKeyRing {
  const rawKeysJson = source.TOKEN_ENCRYPTION_KEYS?.trim();
  const configuredVersion = source.TOKEN_ENCRYPTION_KEY_VERSION?.trim();

  if (rawKeysJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawKeysJson);
    } catch {
      throw new Error("TOKEN_ENCRYPTION_KEYS must be valid JSON");
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("TOKEN_ENCRYPTION_KEYS must be a JSON object mapping versions to base64 keys");
    }

    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length === 0) {
      throw new Error("TOKEN_ENCRYPTION_KEYS must contain at least one key");
    }

    const keys: Record<string, Buffer> = {};
    for (const [version, value] of entries) {
      const normalizedVersion = version.trim();
      if (!normalizedVersion) {
        throw new Error("TOKEN_ENCRYPTION_KEYS contains an empty key version");
      }
      if (typeof value !== "string") {
        throw new Error(
          `Encryption key for version ${normalizedVersion} must be a base64 string`,
        );
      }
      keys[normalizedVersion] = decodeEncryptionKey(value);
    }

    if (!configuredVersion) {
      throw new Error(
        "TOKEN_ENCRYPTION_KEY_VERSION is required when TOKEN_ENCRYPTION_KEYS is set",
      );
    }

    if (!keys[configuredVersion]) {
      throw new Error(
        `Active encryption key version '${configuredVersion}' is missing from TOKEN_ENCRYPTION_KEYS`,
      );
    }

    return {
      activeKeyVersion: configuredVersion,
      keys,
    };
  }

  const activeKeyVersion = configuredVersion || DEFAULT_KEY_VERSION;
  const key = decodeEncryptionKey(source.TOKEN_ENCRYPTION_KEY);

  return {
    activeKeyVersion,
    keys: {
      [activeKeyVersion]: key,
    },
  };
}

function resolveKeyForVersion(keyRing: EncryptionKeyRing, keyVersion: string): Buffer {
  const key = keyRing.keys[keyVersion];
  if (!key) {
    throw new Error(`Unknown encryption key version: ${keyVersion}`);
  }
  if (key.length !== REQUIRED_KEY_BYTES) {
    throw new Error(
      `Encryption key for version ${keyVersion} must be exactly ${REQUIRED_KEY_BYTES} bytes`,
    );
  }
  return key;
}

export function encryptSecret(
  plaintext: string,
  keyRing?: EncryptionKeyRing,
): EncryptedSecret {
  const ring = keyRing ?? getEncryptionKeyRingFromEnv();
  const keyVersion = ring.activeKeyVersion;
  const key = resolveKeyForVersion(ring, keyVersion);
  const iv = randomBytes(IV_LENGTH_BYTES);

  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    algorithm: ENCRYPTION_ALGORITHM,
    keyVersion,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

export function decryptSecret(
  secret: EncryptedSecret,
  keyRing?: EncryptionKeyRing,
): string {
  if (secret.algorithm !== ENCRYPTION_ALGORITHM) {
    throw new Error(`Unsupported encryption algorithm: ${String(secret.algorithm)}`);
  }

  const ring = keyRing ?? getEncryptionKeyRingFromEnv();
  const key = resolveKeyForVersion(ring, secret.keyVersion);

  const iv = Buffer.from(secret.iv, "base64");
  const authTag = Buffer.from(secret.authTag, "base64");
  const ciphertext = Buffer.from(secret.ciphertext, "base64");

  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error(`Invalid IV length: expected ${IV_LENGTH_BYTES} bytes`);
  }
  if (authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error(`Invalid authTag length: expected ${AUTH_TAG_LENGTH_BYTES} bytes`);
  }

  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
