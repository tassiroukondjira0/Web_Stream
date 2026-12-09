import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

/**
 * PUT /api/auth/two-factor
 * Active ou désactive l'authentification à deux facteurs (2FA) pour l'utilisateur connecté.
 * Body: { enabled: boolean }
 */
export async function PUT(request: Request) {
  try {
    const retryAfter = rateLimit(request, "auth-two-factor", 10, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const body = await readRequestBodyLimited(request, 512);
    if (!body) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const { enabled } = input as Record<string, unknown>;
    if (typeof enabled !== "boolean") {
      return NextResponse.json({ error: "Le champ 'enabled' est requis et doit être un booléen." }, { status: 400 });
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEnabled: enabled },
      select: { id: true, email: true, twoFactorEnabled: true },
    });

    return NextResponse.json({
      success: true,
      message: enabled
        ? "L'authentification à deux facteurs a été activée. Un code vous sera demandé à chaque connexion."
        : "L'authentification à deux facteurs a été désactivée.",
      twoFactorEnabled: updated.twoFactorEnabled,
    });
  } catch (error) {
    console.error("Erreur bascule 2FA :", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
