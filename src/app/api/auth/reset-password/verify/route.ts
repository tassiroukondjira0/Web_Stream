import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { cleanupExpiredCodes } from "@/lib/cleanup-codes";
import { isPasswordResetCodeValid } from "@/lib/password-reset-code";

export async function POST(request: Request) {
  try {
    await cleanupExpiredCodes();

    const retryAfter = rateLimit(request, "auth-reset-code-verify", 10, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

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

    const { email, code } = input as Record<string, unknown>;
    if (typeof email !== "string" || typeof code !== "string") {
      return NextResponse.json({ error: "L'adresse e-mail et le code sont requis." }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { resetCode: true, resetCodeExpiry: true },
    });

    if (!user || !isPasswordResetCodeValid(user.resetCode, user.resetCodeExpiry, code)) {
      return NextResponse.json({ error: "Code invalide ou expiré. Vérifiez le code reçu." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur de vérification du code de réinitialisation :", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}