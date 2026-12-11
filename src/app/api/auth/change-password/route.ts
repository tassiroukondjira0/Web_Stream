import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { updatePasswordWithHistory } from "@/lib/password-reset-policy";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { COOKIE_NAME } from "@/lib/auth";
import { sendSecurityNotificationEmail } from "@/lib/emailjs";
import { logSecurityEvent } from "@/lib/security-events";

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

function isPasswordStrong(password: string, email?: string | null): boolean {
  if (password.length < 8 || password.length > 128) return false;
  if (commonPasswords.has(password.toLowerCase())) return false;
  if (email && password.toLowerCase() === email.toLowerCase()) return false;
  if (/(.)\1{3,}/.test(password)) return false;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const score = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  return score >= 3;
}

export async function POST(request: Request) {
  try {
    const retryAfter = await rateLimit(request, "auth-change-password", 5, 15 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }
    const accountRetryAfter = await rateLimit(request, `auth-change-password-user:${user.id}`, 5, 15 * 60_000);
    if (accountRetryAfter) return tooManyRequests(accountRetryAfter);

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
    const { currentPassword, newPassword, confirmPassword } = input as Record<string, unknown>;

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      typeof confirmPassword !== "string" ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return NextResponse.json({ error: "Tous les champs sont requis." }, { status: 400 });
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "La confirmation ne correspond pas." }, { status: 400 });
    }
    if (!isPasswordStrong(newPassword, user.email)) {
      return NextResponse.json(
        { error: "Le mot de passe doit contenir au moins 8 caractères avec 3 types différents (minuscules, majuscules, chiffres, symboles), sans mots de passe trop courants." },
        { status: 400 }
      );
    }

    if (process.env.DATABASE_READY !== "true") {
      return NextResponse.json({ error: "Service indisponible." }, { status: 503 });
    }

    const result = await updatePasswordWithHistory(user.id, newPassword, { mode: "change", currentPassword });
    if (result === "current-password-invalid") {
      return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 401 });
    }
    if (result === "password-reused") {
      return NextResponse.json(
        { error: "Le nouveau mot de passe doit être différent de l’actuel et des cinq précédents." },
        { status: 400 },
      );
    }
    if (result !== "updated") {
      return NextResponse.json({ error: "Impossible de modifier le mot de passe." }, { status: 400 });
    }

    logSecurityEvent("password_changed", user.id);
    await sendSecurityNotificationEmail(user.email, "Le mot de passe de votre compte a été modifié.");
    const response = NextResponse.json({ success: true, message: "Mot de passe modifié. Reconnectez-vous sur vos appareils." });
    response.cookies.delete(COOKIE_NAME);
    return response;
  } catch (error) {
    console.error("Erreur changement mot de passe :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
