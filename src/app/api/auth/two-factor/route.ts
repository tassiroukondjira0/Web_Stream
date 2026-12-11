import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest, verifyPassword } from "@/lib/auth";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { consumeOtp, storeOtp } from "@/lib/otp";
import { generateVerificationCode, sendSecurityNotificationEmail, sendVerificationEmail } from "@/lib/emailjs";
import { logSecurityEvent } from "@/lib/security-events";

/**
 * PUT /api/auth/two-factor
 * Active ou désactive l'authentification à deux facteurs (2FA) pour l'utilisateur connecté.
 * Body: { enabled: boolean, currentPassword: string, twoFactorCode?: string }
 */
export async function PUT(request: Request) {
  try {
    const retryAfter = await rateLimit(request, "auth-two-factor", 10, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }
    const accountRetryAfter = await rateLimit(request, `auth-two-factor-user:${user.id}`, 10, 5 * 60_000);
    if (accountRetryAfter) return tooManyRequests(accountRetryAfter);

    const body = await readRequestBodyLimited(request, 512);
    if (!body) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    if (!input || typeof input !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }
    const { enabled, currentPassword, twoFactorCode } = input as Record<string, unknown>;
    if (typeof enabled !== "boolean") {
      return NextResponse.json({ error: "Le champ 'enabled' est requis et doit être un booléen." }, { status: 400 });
    }
    if (typeof currentPassword !== "string" || !currentPassword) {
      return NextResponse.json({ error: "Le mot de passe actuel est requis." }, { status: 401 });
    }

    const account = await prisma.user.findUnique({
      where: { id: user.id },
      select: { email: true, passwordHash: true, twoFactorEnabled: true },
    });
    if (!account?.passwordHash || !(await verifyPassword(currentPassword, account.passwordHash))) {
      return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 401 });
    }

    if (account.twoFactorEnabled === enabled) {
      return NextResponse.json({ success: true, twoFactorEnabled: enabled });
    }

    if (account.twoFactorEnabled && !enabled) {
      if (typeof twoFactorCode !== "string") {
        const code = generateVerificationCode();
        await storeOtp(user.id, "TWO_FACTOR", code);
        try {
          await sendVerificationEmail(account.email, code);
        } catch {
          return NextResponse.json({ error: "Impossible d'envoyer le code de confirmation." }, { status: 503 });
        }
        return NextResponse.json({
          success: true,
          requiresTwoFactorCode: true,
          message: "Un code de confirmation a été envoyé à votre adresse e-mail.",
        });
      }

      if ((await consumeOtp(user.id, "TWO_FACTOR", twoFactorCode)) !== "valid") {
        return NextResponse.json({ error: "Code de confirmation invalide, expiré ou trop souvent tenté." }, { status: 401 });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: user.id, sessionVersion: user.sessionVersion ?? 0, twoFactorEnabled: account.twoFactorEnabled },
        data: { twoFactorEnabled: enabled, sessionVersion: { increment: 1 } },
      });
      if (result.count !== 1) return false;

      await tx.temporaryCode.updateMany({
        where: { userId: user.id, purpose: "TWO_FACTOR", consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Modification de la sécurité du compte",
          message: enabled ? "L'authentification à deux facteurs a été activée." : "L'authentification à deux facteurs a été désactivée.",
          type: "SECURITY",
        },
      });
      return true;
    });
    if (!updated) return NextResponse.json({ error: "La session a changé. Reconnectez-vous et réessayez." }, { status: 409 });

    const event = enabled ? "two_factor_enabled" : "two_factor_disabled";
    logSecurityEvent(event, user.id);
    await sendSecurityNotificationEmail(account.email, enabled
      ? "L'authentification à deux facteurs a été activée sur votre compte."
      : "L'authentification à deux facteurs a été désactivée sur votre compte.");

    return NextResponse.json({
      success: true,
      message: `${enabled ? "Activation" : "Désactivation"} effectuée. Reconnectez-vous pour rétablir l'accès sécurisé.`,
      twoFactorEnabled: enabled,
    });
  } catch (error) {
    console.error("Erreur bascule 2FA :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
