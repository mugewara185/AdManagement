import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("Server environment module cannot be imported in client-side code.");
}

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required")
    .refine(
      (value) => value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
      "MONGODB_URI must start with mongodb:// or mongodb+srv://",
    ),
  TOKEN_ENCRYPTION_KEY: z.string().min(1).optional(),
  TOKEN_ENCRYPTION_KEYS: z.string().min(1).optional(),
  TOKEN_ENCRYPTION_KEY_VERSION: z.string().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Invalid environment variables: ${details}`);
  }

  return result.data;
}

export const env: Env = parseEnv(process.env);
