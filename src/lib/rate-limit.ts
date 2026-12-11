import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { prisma } from "@/lib/prisma";

const TRUSTED_IP_HEADERS = new Set(["x-real-ip", "cf-connecting-ip", "true-client-ip"]);

function clientAddress(request: Request): string {
  const configuredHeader = (process.env.RATE_LIMIT_CLIENT_IP_HEADER || "x-real-ip").trim().toLowerCase();
  const trustedHeader = TRUSTED_IP_HEADERS.has(configuredHeader) ? configuredHeader : "x-real-ip";
  const trustedAddress = request.headers.get(trustedHeader)?.trim();
  if (trustedAddress && isIP(trustedAddress)) return trustedAddress;
  // Ne jamais basculer sur X-Forwarded-For : le client peut en contrôler des
  // éléments. Une IP absente partage le compartiment « unknown » (fail closed).
  return "unknown";
}

/** Limiteur à fenêtre fixe, atomique et partagé entre toutes les instances PostgreSQL. */
export async function rateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
): Promise<number | null> {
  const fallbackRetryAfter = Math.max(1, Math.ceil(windowMs / 1000));
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
    return fallbackRetryAfter;
  }

  const key = createHash("sha256")
    .update(`${scope}\0${clientAddress(request)}`)
    .digest("hex");

  try {
    const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
      INSERT INTO "rate_limit_buckets" ("key", "count", "resetAt")
      VALUES (${key}, 1, CURRENT_TIMESTAMP + (${windowMs} * INTERVAL '1 millisecond'))
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "rate_limit_buckets"."resetAt" <= CURRENT_TIMESTAMP THEN 1
          ELSE "rate_limit_buckets"."count" + 1
        END,
        "resetAt" = CASE
          WHEN "rate_limit_buckets"."resetAt" <= CURRENT_TIMESTAMP
            THEN CURRENT_TIMESTAMP + (${windowMs} * INTERVAL '1 millisecond')
          ELSE "rate_limit_buckets"."resetAt"
        END
      RETURNING "count", "resetAt"
    `;

    const bucket = rows[0];
    if (!bucket) return fallbackRetryAfter;
    if (bucket.count > limit) {
      return Math.max(1, Math.ceil((bucket.resetAt.getTime() - Date.now()) / 1000));
    }
    return null;
  } catch {
    // Fail closed : si PostgreSQL ne répond pas, les opérations protégées
    // restent temporairement indisponibles plutôt que de perdre les quotas.
    return fallbackRetryAfter;
  }
}

export function tooManyRequests(retryAfterSeconds: number): Response {
  return Response.json(
    { error: "Trop de requêtes. Réessayez plus tard." },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}
