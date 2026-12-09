import { NextResponse } from "next/server";
import { COOKIE_NAME, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST() {
  const response = NextResponse.json({ success: true, message: "Déconnecté avec succès." });
  response.cookies.delete(COOKIE_NAME);
  return response;
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : undefined;
  const user = await getCurrentUser(bearer);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  // Métadonnées d'affichage pour le tableau de bord (date d'inscription et fin
  // d'abonnement éventuelle). Non bloquant : en cas d'erreur on renvoie null.
  let memberSince: string | null = null;
  let subscriptionEnd: string | null = null;
  try {
    const [account, subscription] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { createdAt: true },
      }),
      prisma.subscription.findFirst({
        where: { userId: user.id, status: "ACTIVE" },
        orderBy: { currentPeriodEnd: "desc" },
        select: { currentPeriodEnd: true },
      }),
    ]);
    memberSince = account?.createdAt?.toISOString() ?? null;
    subscriptionEnd = subscription?.currentPeriodEnd?.toISOString() ?? null;
  } catch {
    memberSince = null;
    subscriptionEnd = null;
  }

  return NextResponse.json({ user, memberSince, subscriptionEnd });
}
