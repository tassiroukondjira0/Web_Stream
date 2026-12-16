import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { sendVerificationEmail, generateVerificationCode } from "@/lib/emailjs";
import { isHoneypotTriggered } from "@/lib/anti-spam";
import { isOtpSecretConfigured, storeOtpWithClient } from "@/lib/otp";
import { authLoginFailureStatus, classifyAuthLoginFailure } from "@/lib/auth-login-error";

export async function POST(request: Request) {
  try {
    const retryAfter = await rateLimit(request, "auth-register", 5, 60 * 60_000);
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
    if (isHoneypotTriggered(input)) {
      return NextResponse.json(
        { success: true, message: "Compte créé avec succès." },
        { status: 201 },
      );
    }
    const { name, email, password, country, phoneNumber } = input as Record<string, unknown>;

    if (
      typeof email !== "string" || typeof password !== "string" ||
      !email.trim() || password.length < 8 || password.length > 128 ||
      (name !== undefined && (typeof name !== "string" || name.length > 100))
    ) {
      return NextResponse.json(
        { error: "Un e-mail valide et un mot de passe de 8 à 128 caractères sont requis." },
        { status: 400 }
      );
    }

    // Validation obligatoire du pays et du numéro de téléphone
    if (typeof country !== "string" || !country.trim()) {
      return NextResponse.json({ error: "Le pays est obligatoire." }, { status: 400 });
    }
    if (typeof phoneNumber !== "string" || !phoneNumber.trim()) {
      return NextResponse.json({ error: "Le numéro de téléphone est obligatoire." }, { status: 400 });
    }
    if (phoneNumber.trim().length > 20) {
      return NextResponse.json({ error: "Le numéro de téléphone est trop long." }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
    }
    const emailRetryAfter = await rateLimit(request, `auth-register-email:${normalizedEmail}`, 5, 60 * 60_000);
    if (emailRetryAfter) return tooManyRequests(emailRetryAfter);
    const commonPasswords = new Set([
      "password",
      "password1",
      "password123",
      "password1234",
      "password12345",
      "12345678",
      "123456789",
      "1234567890",
      "qwerty123",
      "azerty123",
      "iloveyou1",
      "letmein123",
    ]);
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasDigit = /[0-9]/.test(password);
    const hasSymbol = /[^A-Za-z0-9]/.test(password);
    const score = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
    if (
      commonPasswords.has(password.toLowerCase()) ||
      password.toLowerCase() === normalizedEmail ||
      /^(.)\1{3,}$/.test(password) ||
      score < 3
    ) {
      return NextResponse.json({ error: "Choisissez un mot de passe plus sécurisé (8 caractères minimum, au moins 3 types)." }, { status: 400 });
    }
    if (process.env.DATABASE_READY !== "true") {
      return NextResponse.json({ error: "Inscription indisponible." }, { status: 503 });
    }
    if (!isOtpSecretConfigured()) {
      console.error("Inscription indisponible : OTP_SECRET absent ou trop court.");
      return NextResponse.json(
        { error: "Le service de vérification est temporairement indisponible. Réessayez plus tard." },
        { status: 503 },
      );
    }

    const hashedPassword = await hashPassword(password);

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Un compte existe déjà avec cette adresse e-mail." },
        { status: 409 }
      );
    }

    const verificationCode = generateVerificationCode();
    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.user.create({
        data: {
          name: typeof name === "string" ? name.trim() || "Utilisateur" : "Utilisateur",
          email: normalizedEmail,
          passwordHash: hashedPassword,
          country: country.trim(),
          phoneNumber: phoneNumber.trim(),
          role: "USER",
        },
        select: {
          id: true,
          email: true,
          name: true,
          country: true,
          phoneNumber: true,
          role: true,
          emailVerified: true,
        },
      });
      await storeOtpWithClient(tx, account.id, "EMAIL_VERIFICATION", verificationCode);
      return account;
    });

    try {
      await sendVerificationEmail(normalizedEmail, verificationCode);
    } catch (emailErr) {
      console.error("Échec de l'envoi du code de vérification.", emailErr instanceof Error ? emailErr.name : "UnknownError");
    }

    return NextResponse.json({
      success: true,
      user: {
        id: created.id,
        email: created.email,
        name: created.name ?? "Utilisateur",
        country: created.country,
        phoneNumber: created.phoneNumber,
        role: created.role,
        emailVerified: Boolean(created.emailVerified),
      },
      token: null,
      requiresEmailVerification: true,
      emailVerified: false,
      message: "Compte créé. Vérifiez votre adresse e-mail pour activer l'accès.",
    });
  } catch (error) {
    const failure = classifyAuthLoginFailure(error);
    console.error("Erreur inscription :", {
      failure,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    if (failure === "DATABASE_UNAVAILABLE" || failure === "AUTH_CONFIGURATION_ERROR") {
      return NextResponse.json(
        { error: "Le service d'inscription est temporairement indisponible. Réessayez plus tard." },
        { status: authLoginFailureStatus(failure) },
      );
    }
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

