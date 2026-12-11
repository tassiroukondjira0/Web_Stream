import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { sendVerificationEmail, generateVerificationCode } from "@/lib/emailjs";
import { buildEmailVerificationUpdateData } from "@/lib/account-security";
import { consumeOtpWithClient, storeOtp } from "@/lib/otp";

/**
 * POST /api/auth/verify
 * Vérifie le code de vérification email de l'utilisateur.
 * Body: { email, code }
 */
export async function POST(request: Request) {
  try {

    const retryAfter = await rateLimit(request, "auth-verify", 10, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const body = await readRequestBodyLimited(request, 1024);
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
      return NextResponse.json({ error: "L'email et le code sont requis." }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return NextResponse.json({ error: "Aucun compte trouvé avec cette adresse email." }, { status: 404 });
    }

    // Si l'email est déjà vérifié
    if (user.emailVerified) {
      return NextResponse.json({ success: true, message: "Votre email est déjà vérifié." });
    }

    const verifiedAt = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const validation = await consumeOtpWithClient(tx, user.id, "EMAIL_VERIFICATION", code);
      if (validation !== "valid") return { verified: false };

      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: buildEmailVerificationUpdateData(verifiedAt),
        select: { emailVerified: true },
      });
      return {
        verified: true,
        emailVerifiedAt: updatedUser.emailVerified?.toISOString() ?? verifiedAt.toISOString(),
      };
    });
    if (!result.verified) {
      return NextResponse.json({ error: "Code invalide, expiré ou trop souvent tenté." }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: "Email vérifié avec succès !",
      emailVerifiedAt: result.emailVerifiedAt,
    });
  } catch (error) {
    console.error("Erreur vérification email :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * POST /api/auth/verify/resend
 * Renvoie un nouveau code de vérification.
 * Body: { email }
 */
export async function PUT(request: Request) {
  try {

    const retryAfter = await rateLimit(request, "auth-verify-resend", 3, 5 * 60_000);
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
    
    const { email } = input as Record<string, unknown>;
    
    if (typeof email !== "string") {
      return NextResponse.json({ error: "L'email est requis." }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return NextResponse.json({ error: "Aucun compte trouvé." }, { status: 404 });
    }

    if (user.emailVerified) {
      return NextResponse.json({ success: true, message: "Votre email est déjà vérifié." });
    }

    // Générer un nouveau code
    const newCode = generateVerificationCode();
    const codeExpiry = new Date(Date.now() + 10 * 60 * 1000);

    await storeOtp(user.id, "EMAIL_VERIFICATION", newCode, codeExpiry);

    // Envoyer le nouvel email
    await sendVerificationEmail(normalizedEmail, newCode);

    return NextResponse.json({
      success: true,
      message: "Un nouveau code de vérification a été envoyé.",
    });
  } catch (error) {
    console.error("Erreur renvoi code :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
