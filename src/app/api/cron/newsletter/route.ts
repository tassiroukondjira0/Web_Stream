import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runWeeklyNewsletter } from "@/lib/newsletter-campaign";

function hasValidCronAuthorization(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  if (!secret || !authorization.startsWith("Bearer ")) return false;

  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function GET(request: Request) {
  if (!hasValidCronAuthorization(request)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  try {
    const result = await runWeeklyNewsletter();
    return NextResponse.json(result, { status: result.success ? 200 : 502 });
  } catch (error) {
    console.error("automatic newsletter error:", error);
    return NextResponse.json({ error: "Échec de l’envoi automatique de la newsletter." }, { status: 500 });
  }
}