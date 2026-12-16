import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  verifyPassword,
  signSessionToken,
  COOKIE_NAME,
  sessionCookieOptions,
  isSessionSigningConfigured,
} from "@/lib/auth";
import { authLoginFailureStatus, classifyAuthLoginFailure } from "@/lib/auth-login-error";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { generateVerificationCode, sendVerificationEmail } from "@/lib/emailjs";
import { storeOtp } from "@/lib/otp";

export async function POST(request: Request) {
  try {
    // Plus strict : 10 tentatives par 15 min par IP
    const retryAfter = await rateLimit(request, "auth-login", 10, 15 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const body = await readRequestBodyLimited(request, 8 * 1024);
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
    const { email, password } = input as Record<string, unknown>;

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return NextResponse.json({ error: "E-mail et mot de passe requis." }, { status: 400 });
    }
    if (email.length > 254 || password.length > 128) {
      return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
    }
    const emailRetryAfter = await rateLimit(request, `auth-login-email:${normalizedEmail}`, 8, 15 * 60_000);
    if (emailRetryAfter) return tooManyRequests(emailRetryAfter);

    if (process.env.DATABASE_READY === "true") {
      const dbUser = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!dbUser || !dbUser.passwordHash) {
        return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
      }

      const isValid = await verifyPassword(password, dbUser.passwordHash);
      if (!isValid) {
        return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
      }

      const user = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name || "Utilisateur",
        country: dbUser.country,
        phoneNumber: dbUser.phoneNumber,
        role: dbUser.role,
        emailVerified: dbUser.emailVerified ? true : false,
        sessionVersion: dbUser.sessionVersion,
      };

      // Bloquer la connexion si l'email n'est pas vérifié
      if (!dbUser.emailVerified) {
        return NextResponse.json({
          error: "Vérifiez d'abord votre adresse email avant de vous connecter.",
          emailVerified: false,
        }, { status: 403 });
      }

      if (!isSessionSigningConfigured()) {
        console.error("Erreur connexion : NEXTAUTH_SECRET absent ou trop court.");
        return NextResponse.json(
          { error: "Le service de connexion est temporairement indisponible." },
          { status: 503 },
        );
      }

      // Si la 2FA est activée, on ne se connecte pas directement :
      // on génère et envoie un code 2FA, puis on demande sa validation.
      if (dbUser.twoFactorEnabled) {
        const verificationCode = generateVerificationCode();
        const codeExpiry = new Date(Date.now() + 10 * 60 * 1000);
        await storeOtp(dbUser.id, "TWO_FACTOR", verificationCode, codeExpiry);

        try {
          await sendVerificationEmail(normalizedEmail, verificationCode);
        } catch (emailErr) {
          const failure = classifyAuthLoginFailure(emailErr, { emailDelivery: true });
          console.error("Échec de l'envoi du code 2FA.", {
            failure,
            errorName: emailErr instanceof Error ? emailErr.name : "UnknownError",
          });
          return NextResponse.json(
            { error: "Le service d'envoi du code 2FA est temporairement indisponible. Réessayez plus tard." },
            { status: authLoginFailureStatus(failure) },
          );
        }

        return NextResponse.json({
          success: true,
          twoFactorRequired: true,
          email: dbUser.email,
          message: "Un code 2FA a été envoyé à votre adresse email.",
        }, { status: 200 });
      }

      const sessionToken = await signSessionToken(user);
      const res = NextResponse.json({ success: true, user, token: sessionToken });
      res.cookies.set(COOKIE_NAME, sessionToken, sessionCookieOptions());
      return res;
    }

    // Mode sans base de données : aucun compte n'est persisté de façon fiable,
    // on refuse donc la connexion plutôt que d'ouvrir un accès non contrôlé.
    return NextResponse.json(
      { error: "La base de données n'est pas disponible." },
      { status: 503 }
    );
  } catch (error) {
    const failure = classifyAuthLoginFailure(error);
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error("Erreur connexion :", { failure, errorName });
    if (failure === "DATABASE_UNAVAILABLE") {
      return NextResponse.json(
        { error: "La base de données est temporairement indisponible. Réessayez plus tard." },
        { status: 503 },
      );
    }
    if (failure === "AUTH_CONFIGURATION_ERROR") {
      return NextResponse.json(
        { error: "Le service de connexion est temporairement indisponible. Réessayez plus tard." },
        { status: authLoginFailureStatus(failure) },
      );
    }
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
