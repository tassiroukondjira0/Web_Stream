import { NextResponse } from "next/server";
import { readRequestBodyLimited } from "@/lib/request-body";
import { logSecurityEvent } from "@/lib/security-events";
import { rateLimit } from "@/lib/rate-limit";

type CspReport = {
  "document-uri"?: unknown;
  "blocked-uri"?: unknown;
  "violated-directive"?: unknown;
  "effective-directive"?: unknown;
  body?: CspReport;
};

function safeHost(value: unknown): string {
  if (typeof value !== "string") return "unknown";
  try {
    return new URL(value).hostname.slice(0, 120) || "unknown";
  } catch {
    return value.replace(/[^a-zA-Z0-9:_-]/g, "").slice(0, 80) || "unknown";
  }
}

export async function POST(request: Request) {
  const retryAfter = await rateLimit(request, "csp-report", 30, 60_000);
  if (retryAfter) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const body = await readRequestBodyLimited(request, 16 * 1024);
  if (!body) return new Response(null, { status: 413 });

  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
    const reports = Array.isArray(parsed) ? parsed.slice(0, 10) : [parsed];
    for (const entry of reports) {
      if (!entry || typeof entry !== "object") continue;
      const report = entry as CspReport;
      const details = report.body && typeof report.body === "object" ? report.body : report;
      const directive = typeof details["effective-directive"] === "string"
        ? details["effective-directive"]
        : details["violated-directive"];
      logSecurityEvent("csp_violation_report", "anonymous", {
        documentHost: safeHost(details["document-uri"]),
        blockedHost: safeHost(details["blocked-uri"]),
        directive: typeof directive === "string" ? directive.slice(0, 120) : "unknown",
      });
    }
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Rapport invalide." }, { status: 400 });
  }
}