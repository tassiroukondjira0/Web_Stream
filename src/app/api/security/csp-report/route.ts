import { NextResponse } from "next/server";
import { readRequestBodyLimited } from "@/lib/request-body";
import { normalizeCspReport } from "@/lib/csp-report";
import { logSecurityEvent } from "@/lib/security-events";
import { rateLimit } from "@/lib/rate-limit";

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
      const report = normalizeCspReport(entry);
      if (!report) continue;
      logSecurityEvent("csp_violation_report", "anonymous", {
        documentHost: safeHost(report.documentUri),
        blockedHost: safeHost(report.blockedUri),
        directive: report.directive?.slice(0, 120) ?? "unknown",
      });
    }
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Rapport invalide." }, { status: 400 });
  }
}