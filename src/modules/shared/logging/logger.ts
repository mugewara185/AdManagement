export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|token|secret|authorization|cookie|credential|api[-_]?key|mongodb[-_]?uri/i;

const MONGO_URI_CREDENTIALS_PATTERN = /(mongodb(?:\+srv)?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi;
const URL_SECRET_QUERY_PATTERN =
  /([?&](?:access_token|refresh_token|client_secret|code)=)([^&#\s]+)/gi;

function maskCredentials(value: string): string {
  return value
    .replace(MONGO_URI_CREDENTIALS_PATTERN, "$1[REDACTED]:[REDACTED]@")
    .replace(URL_SECRET_QUERY_PATTERN, "$1[REDACTED]");
}

function sanitizeValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") {
    return maskCredentials(value);
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: maskCredentials(value.message),
    };
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else {
      sanitized[key] = sanitizeValue(entry, seen);
    }
  }
  return sanitized;
}

function emit(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const entry: LogEntry = {
    level,
    message: maskCredentials(message),
    timestamp: new Date().toISOString(),
    ...(context !== undefined
      ? { context: sanitizeValue(context) as Record<string, unknown> }
      : {}),
  };

  const payload = JSON.stringify(entry);

  switch (level) {
    case "debug":
      console.debug(payload);
      break;
    case "info":
      console.info(payload);
      break;
    case "warn":
      console.warn(payload);
      break;
    case "error":
      console.error(payload);
      break;
  }
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => emit("debug", message, context),
  info: (message: string, context?: Record<string, unknown>) => emit("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => emit("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => emit("error", message, context),
};
