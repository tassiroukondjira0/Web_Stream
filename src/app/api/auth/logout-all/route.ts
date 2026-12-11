import { NextResponse } from "next/server";
import { COOKIE_NAME, getCurrentUserFromRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logSecurityEvent } from "@/lib/security-events";

export async function POST(request: Request) {
  const user = await getCurrentUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  const revoked = await prisma.user.updateMany({
    where: { id: user.id, sessionVersion: user.sessionVersion ?? 0 },
    data: { sessionVersion: { increment: 1 } },
  });
  if (revoked.count !== 1) {
    return NextResponse.json({ error: "La session a déjà été révoquée." }, { status: 401 });
  }

  logSecurityEvent("sessions_revoked_by_user", user.id);
  const response = NextResponse.json({ success: true, message: "Toutes les sessions ont été révoquées." });
  response.cookies.delete(COOKIE_NAME);
  return response;
}