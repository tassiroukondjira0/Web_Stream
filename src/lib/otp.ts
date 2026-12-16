import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { logSecurityEvent } from "@/lib/security-events";

export const OTP_MAX_ATTEMPTS = 5;
export const OTP_TTL_MS = 10 * 60_000;

export type OtpPurpose = "EMAIL_VERIFICATION" | "TWO_FACTOR" | "PASSWORD_RESET";
export type OtpValidationResult = "valid" | "invalid" | "expired" | "attempts-exceeded";

function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("OTP_SECRET doit être configuré avec au moins 32 octets aléatoires.");
  }
  return secret;
}

export function isOtpSecretConfigured(): boolean {
  const secret = process.env.OTP_SECRET;
  return Boolean(secret && Buffer.byteLength(secret) >= 32);
}

export function hashOtp(userId: string, purpose: OtpPurpose, code: string): string {
  return createHmac("sha256", getOtpSecret())
    .update(`${purpose}\0${userId}\0${code}`)
    .digest("hex");
}

export async function storeOtpWithClient(
  client: Prisma.TransactionClient,
  userId: string,
  purpose: OtpPurpose,
  code: string,
  expiresAt: Date = new Date(Date.now() + OTP_TTL_MS),
): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw new Error("Le code OTP doit contenir six chiffres.");
  const codeHash = hashOtp(userId, purpose, code);

  await client.temporaryCode.upsert({
    where: { userId_purpose: { userId, purpose } },
    update: { codeHash, expiresAt, failedAttempts: 0, consumedAt: null, createdAt: new Date() },
    create: { userId, purpose, codeHash, expiresAt },
  });
}

export function storeOtp(
  userId: string,
  purpose: OtpPurpose,
  code: string,
  expiresAt?: Date,
): Promise<void> {
  return storeOtpWithClient(prisma, userId, purpose, code, expiresAt);
}

async function validateOtp(
  client: Prisma.TransactionClient,
  userId: string,
  purpose: OtpPurpose,
  code: string,
  consume: boolean,
): Promise<OtpValidationResult> {
  if (!/^\d{6}$/.test(code)) return "invalid";
  const row = await client.temporaryCode.findUnique({
    where: { userId_purpose: { userId, purpose } },
  });
  if (!row) return "invalid";

  const now = new Date();
  if (row.consumedAt || row.expiresAt <= now) return "expired";
  if (row.failedAttempts >= OTP_MAX_ATTEMPTS) return "attempts-exceeded";

  const candidate = Buffer.from(hashOtp(userId, purpose, code), "hex");
  const stored = Buffer.from(row.codeHash, "hex");
  const matches = candidate.length === stored.length && timingSafeEqual(candidate, stored);

  if (!matches) {
    const updated = await client.temporaryCode.updateMany({
      where: {
        id: row.id,
        codeHash: row.codeHash,
        consumedAt: null,
        expiresAt: { gt: now },
        failedAttempts: { lt: OTP_MAX_ATTEMPTS },
      },
      data: { failedAttempts: { increment: 1 } },
    });
    if (updated.count === 1) logSecurityEvent("otp_validation_failed", userId, { purpose });
    return "invalid";
  }
  if (!consume) return "valid";

  const consumed = await client.temporaryCode.updateMany({
    where: {
      id: row.id,
      codeHash: row.codeHash,
      consumedAt: null,
      expiresAt: { gt: now },
      failedAttempts: { lt: OTP_MAX_ATTEMPTS },
    },
    data: { consumedAt: now },
  });

  return consumed.count === 1 ? "valid" : "invalid";
}

export function checkOtpWithClient(
  client: Prisma.TransactionClient,
  userId: string,
  purpose: OtpPurpose,
  code: string,
): Promise<OtpValidationResult> {
  return validateOtp(client, userId, purpose, code, false);
}

export function consumeOtpWithClient(
  client: Prisma.TransactionClient,
  userId: string,
  purpose: OtpPurpose,
  code: string,
): Promise<OtpValidationResult> {
  return validateOtp(client, userId, purpose, code, true);
}

export function checkOtp(
  userId: string,
  purpose: OtpPurpose,
  code: string,
): Promise<OtpValidationResult> {
  return checkOtpWithClient(prisma, userId, purpose, code);
}

export function consumeOtp(
  userId: string,
  purpose: OtpPurpose,
  code: string,
): Promise<OtpValidationResult> {
  return consumeOtpWithClient(prisma, userId, purpose, code);
}

export async function invalidateOtps(userId: string, purpose?: OtpPurpose): Promise<void> {
  await prisma.temporaryCode.updateMany({
    where: { userId, ...(purpose ? { purpose } : {}), consumedAt: null },
    data: { consumedAt: new Date() },
  });
}