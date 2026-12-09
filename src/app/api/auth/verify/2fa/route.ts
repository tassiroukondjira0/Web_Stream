import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { signSessionToken, COOKIE_NAME, sessionCookieOptions } from "@/lib/auth";
import { generateVerificationCode } from "@/lib/emailjs";
import { sendVerificationEmail } from "@/lib/emailjs";

/**
 * POST /api/auth/verify/2fa
 * Valide le code 2FA à 6 chiffres et ouvre la session utilisateur.
 * Body: { email, code }
 *
 * Le code 2FA est réutilisé du mécanisme de vérification email existant
 * (même table User, même fonction d'envoi). Il est généré à la demande
 * lors de la connexion si le champ `twoFactorEnabled` est vrai.
 */
export async function POST(request: Request) {
  try {
    const retryAfter = rateLimit(request, "auth-verify-2fa", 10, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const body = await readRequestBodyLimited(request, 1024);
    if (!body) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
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

    if (!user.twoFactorEnabled) {
      return NextResponse.json({ error: "L'authentification à deux facteurs n'est pas activée sur ce compte." }, { status: 400 });
    }

    // Vérifier le code (même colonne verificationCode que le flux email)
    if (user.verificationCode !== code) {
      return NextResponse.json({ error: "Code 2FA incorrect." }, { status: 400 });
    }

    // Vérifier l'expiration
    if (!user.verificationCodeExpiry || user.verificationCodeExpiry < new Date()) {
      return NextResponse.json({ error: "Le code 2FA a expiré. Demandez un nouveau code." }, { status: 400 });
    }

    // Code valide : ouvrir la session et invalider le code pour usage unique
    const sessionUser = {
      id: user.id,
      email: user.email,
      name: user.name || "Utilisateur",
      country: user.country,
      phoneNumber: user.phoneNumber,
      role: user.role,
      emailVerified: user.emailVerified ? true : false,
    };

    const sessionToken = await signSessionToken(sessionUser);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        verificationCode: null,
        verificationCodeExpiry: null,
      },
    });

    const res = NextResponse.json({
      success: true,
      user: sessionUser,
      token: sessionToken,
      message: "Connexion 2FA réussie.",
    });
    res.cookies.set(COOKIE_NAME, sessionToken, sessionCookieOptions());
    return res;
  } catch (error) {
    console.error("Erreur vérification 2FA :", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * POST /api/auth/verify/2fa/resend
 * Renvoyer un nouveau code 2FA par email.
 * Body: { email }
 */
export async function PUT(request: Request) {
  try {
    const retryAfter = rateLimit(request, "auth-verify-2fa-resend", 3, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const body = await readRequestBodyLimited(request, 512);
    if (!body) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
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

    if (!user.twoFactorEnabled) {
      return NextResponse.json({ error: "L'authentification à deux facteurs n'est pas activée sur ce compte." }, { status: 400 });
    }

    // Générer un nouveau code 2FA
    const newCode = generateVerificationCode();
    const codeExpiry = new Date(Date.now() + 10 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        verificationCode: newCode,
        verificationCodeExpiry: codeExpiry,
      },
    });

    // Envoyer le nouvel email
    try {
      await sendVerificationEmail(normalizedEmail, newCode);
    } catch (emailErr) {
      console.error("Erreur envoi email 2FA:", emailErr);
      return NextResponse.json({ error: "Impossible d'envoyer le code 2FA." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: "Un nouveau code 2FA a été envoyé à votre adresse email.",
    });
  } catch (error) {
    console.error("Erreur renvoi code 2FA :", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
