import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { checkOtp } from "@/lib/otp";

export async function POST(request: Request) {
  try {

    const retryAfter = await rateLimit(request, "auth-reset-code-verify", 10, 5 * 60_000);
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
    const emailRetryAfter = await rateLimit(request, `auth-reset-email:${normalizedEmail}`, 5, 15 * 60_000);
    if (emailRetryAfter) return tooManyRequests(emailRetryAfter);
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (!user || (await checkOtp(user.id, "PASSWORD_RESET", code)) !== "valid") {
      return NextResponse.json({ error: "Code invalide ou expiré. Vérifiez le code reçu." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur de vérification du code de réinitialisation :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}