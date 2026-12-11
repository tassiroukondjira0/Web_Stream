import { prisma } from "@/lib/prisma";

/**
 * Nettoie les codes de vérification et de réinitialisation expirés de la base de données.
 * Appelé uniquement par la tâche planifiée de maintenance.
 */
export async function cleanupExpiredCodes() {
  const now = new Date();
  const consumedBefore = new Date(now.getTime() - 30 * 24 * 60 * 60_000);

  const [expiredCodes, consumedCodes, rateLimitBuckets] = await prisma.$transaction([
    prisma.temporaryCode.deleteMany({ where: { expiresAt: { lt: now }, consumedAt: null } }),
    prisma.temporaryCode.deleteMany({ where: { consumedAt: { lt: consumedBefore } } }),
    prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }),
  ]);

  return {
    expiredCodes: expiredCodes.count,
    consumedCodes: consumedCodes.count,
    rateLimitBuckets: rateLimitBuckets.count,
  };
}
