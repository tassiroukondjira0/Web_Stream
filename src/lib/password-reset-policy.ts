import { hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkOtpWithClient, consumeOtpWithClient } from "@/lib/otp";

export const PASSWORD_HISTORY_LIMIT = 5;

export async function isPasswordReused(password: string, passwordHashes: readonly string[]): Promise<boolean> {
  for (const passwordHash of passwordHashes) {
    if (await verifyPassword(password, passwordHash)) return true;
  }

  return false;
}

type PasswordUpdateOptions =
  | { mode: "change"; currentPassword: string }
  | { mode: "reset"; resetCode: string };

export type PasswordUpdateResult =
  | "updated"
  | "password-reused"
  | "user-not-found"
  | "no-password"
  | "current-password-invalid"
  | "reset-code-invalid"
  | "reset-code-expired";

export function updatePasswordWithHistory(
  userId: string,
  newPassword: string,
  options: PasswordUpdateOptions,
): Promise<PasswordUpdateResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user) return "user-not-found";

    if (options.mode === "change") {
      if (!user.passwordHash) return "no-password";
      if (!(await verifyPassword(options.currentPassword, user.passwordHash))) {
        return "current-password-invalid";
      }
    } else {
      const validation = await checkOtpWithClient(tx, userId, "PASSWORD_RESET", options.resetCode);
      if (validation === "expired" || validation === "attempts-exceeded") return "reset-code-expired";
      if (validation !== "valid") return "reset-code-invalid";
    }

    const history = await tx.passwordHistory.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PASSWORD_HISTORY_LIMIT,
      select: { passwordHash: true },
    });
    const passwordHashes = [
      ...(user.passwordHash ? [user.passwordHash] : []),
      ...history.map(({ passwordHash }) => passwordHash),
    ];
    if (await isPasswordReused(newPassword, passwordHashes)) return "password-reused";

    const passwordHash = await hashPassword(newPassword);
    if (options.mode === "reset") {
      const consumed = await consumeOtpWithClient(tx, userId, "PASSWORD_RESET", options.resetCode);
      if (consumed === "expired" || consumed === "attempts-exceeded") return "reset-code-expired";
      if (consumed !== "valid") return "reset-code-invalid";
    }
    if (user.passwordHash) {
      await tx.passwordHistory.create({
        data: { userId, passwordHash: user.passwordHash },
      });
    }

    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
      },
    });

    const expiredHistory = await tx.passwordHistory.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: PASSWORD_HISTORY_LIMIT,
      select: { id: true },
    });
    if (expiredHistory.length > 0) {
      await tx.passwordHistory.deleteMany({
        where: { id: { in: expiredHistory.map(({ id }) => id) } },
      });
    }

    return "updated";
  });
}