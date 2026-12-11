import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cleanupExpiredCodes } from "@/lib/cleanup-codes";
import { logSecurityEvent } from "@/lib/security-events";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    return NextResponse.json({ error: "Tâche planifiée non configurée." }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBuffer = Buffer.from(secret);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const results = await cleanupExpiredCodes();
    logSecurityEvent("scheduled_cleanup_completed", "system", {
      expiredCodes: String(results.expiredCodes),
      consumedCodes: String(results.consumedCodes),
      rateLimitBuckets: String(results.rateLimitBuckets),
    });
    return NextResponse.json({ success: true, results }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Échec du nettoyage planifié.", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Nettoyage indisponible." }, { status: 500 });
  }
}