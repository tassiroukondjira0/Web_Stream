import { hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
      select: { passwordHash: true, resetCode: true, resetCodeExpiry: true },
    });
    if (!user) return "user-not-found";

    if (options.mode === "change") {
      if (!user.passwordHash) return "no-password";
      if (!(await verifyPassword(options.currentPassword, user.passwordHash))) {
        return "current-password-invalid";
      }
    } else {
      if (user.resetCode !== options.resetCode) return "reset-code-invalid";
      if (!user.resetCodeExpiry || user.resetCodeExpiry < new Date()) return "reset-code-expired";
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
    if (user.passwordHash) {
      await tx.passwordHistory.create({
        data: { userId, passwordHash: user.passwordHash },
      });
    }

    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        ...(options.mode === "reset" ? { resetCode: null, resetCodeExpiry: null } : {}),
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