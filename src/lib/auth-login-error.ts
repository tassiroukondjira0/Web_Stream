const DATABASE_UNAVAILABLE_CODES = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P2024",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ECONNREFUSED",
  "ECONNRESET",
]);

export type AuthLoginFailure =
  | "DATABASE_UNAVAILABLE"
  | "DATABASE_ERROR"
  | "AUTH_CONFIGURATION_ERROR"
  | "EMAIL_UNAVAILABLE"
  | "INTERNAL_ERROR";

export function classifyAuthLoginFailure(
  error: unknown,
  context?: { emailDelivery?: boolean },
): AuthLoginFailure {
  if (context?.emailDelivery) return "EMAIL_UNAVAILABLE";

  const pending: unknown[] = [error];
  const visited = new Set<object>();
  let sawDatabaseError = false;

  while (pending.length > 0 && visited.size < 12) {
    const current = pending.shift();
    if (!current || typeof current !== "object" || visited.has(current)) continue;
    visited.add(current);

    const details = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
      errors?: unknown;
    };
    if (typeof details.code === "string") {
      if (DATABASE_UNAVAILABLE_CODES.has(details.code)) return "DATABASE_UNAVAILABLE";
      if (/^P\d{4}$/.test(details.code)) sawDatabaseError = true;
    }
    if (
      typeof details.message === "string" &&
      /(?:can't reach database server|database server.*(?:unavailable|timeout)|connection pool.*timeout)/i.test(details.message)
    ) {
      return "DATABASE_UNAVAILABLE";
    }
    if (
      typeof details.message === "string" &&
      /(?:NEXTAUTH_SECRET|OTP_SECRET)/i.test(details.message)
    ) {
      return "AUTH_CONFIGURATION_ERROR";
    }
    if (details.cause) pending.push(details.cause);
    if (Array.isArray(details.errors)) pending.push(...details.errors.slice(0, 10));
  }

  return sawDatabaseError ? "DATABASE_ERROR" : "INTERNAL_ERROR";
}

export function authLoginFailureStatus(failure: AuthLoginFailure): 500 | 503 {
  return failure === "DATABASE_UNAVAILABLE" ||
    failure === "AUTH_CONFIGURATION_ERROR" ||
    failure === "EMAIL_UNAVAILABLE"
    ? 503
    : 500;
}