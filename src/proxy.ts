import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { publicOrigin } from "@/lib/public-origin";

const API_RATE_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  admin: { limit: 120, windowMs: 60_000 },
  auth: { limit: 300, windowMs: 60_000 },
  catalog: { limit: 180, windowMs: 60_000 },
  chat: { limit: 30, windowMs: 60_000 },
  contact: { limit: 30, windowMs: 60_000 },
  cron: { limit: 30, windowMs: 60_000 },
  embed: { limit: 300, windowMs: 60_000 },
  media: { limit: 120, windowMs: 60_000 },
  newsletter: { limit: 30, windowMs: 60_000 },
  notifications: { limit: 120, windowMs: 60_000 },
  payment: { limit: 120, windowMs: 60_000 },
  search: { limit: 60, windowMs: 60_000 },
  security: { limit: 30, windowMs: 60_000 },
  track: { limit: 120, windowMs: 60_000 },
  other: { limit: 120, windowMs: 60_000 },
};

function apiRateGroup(pathname: string): string {
  const root = pathname.split("/")[2] ?? "other";
  if (root.startsWith("media-") || root === "video-url" || root === "synopsis") return "media";
  return Object.hasOwn(API_RATE_LIMITS, root) ? root : "other";
}

export function getApiRatePolicy(pathname: string, method: string) {
  const group = apiRateGroup(pathname);
  const upperMethod = method.toUpperCase();
  const safeMethod = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(upperMethod)
    ? upperMethod
    : "OTHER";
  return { scope: `api:${group}:${safeMethod}`, ...API_RATE_LIMITS[group] };
}

export function shouldApplyGlobalCsp(pathname: string): boolean {
  return !pathname.startsWith("/api/");
}

export function shouldApplyGlobalApiRateLimit(pathname: string): boolean {
  return pathname !== "/api/security/csp-report";
}

export function buildGlobalCsp(nonce: string, reportUri: string, isDevelopment: boolean): string {
  const scriptSources = [
    "'self'",
    `'nonce-${nonce}'`,
    ...(isDevelopment ? ["'unsafe-eval'"] : []),
    "https://cloud.umami.is",
    "https://n6wxm.com",
    "https://nap5k.com",
    "https://5gvci.com",
    "https://*.paypal.com",
    "https://*.paypalobjects.com",
  ].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    `script-src-elem ${scriptSources}`,
    "script-src-attr 'none'",
    `style-src 'self' 'nonce-${nonce}' https://*.paypal.com`,
    "style-src-attr 'unsafe-hashes' 'sha256-zlqnbDt84zf1iSefLU/ImC54isoprH/MRiVZGskwexk='",
    "img-src 'self' data: blob: https://image.tmdb.org https://french-stream.net https://i.imgur.com https://*.cinemax-stream.site https://*.paypal.com https://*.paypalobjects.com",
    "font-src 'self' data:",
    "connect-src 'self' wss: https://cloud.umami.is https://*.paypal.com https://*.paypalobjects.com https://*.paydunya.com https://n6wxm.com https://nap5k.com https://5gvci.com",
    "media-src 'self' blob: data:",
    "frame-src 'self' https://*.paypal.com https://*.paydunya.com https://www.youtube.com https://www.youtube-nocookie.com https://vidzy.org https://*.vidzy.org https://vidzy.cc https://*.vidzy.cc https://vidara.to https://*.vidara.to https://vidara.net https://*.vidara.net",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://*.paypal.com https://*.paydunya.com",
    "frame-ancestors 'self'",
    `report-uri ${reportUri}`,
  ].join("; ");
}

function getReportUri(): string {
  const configured = process.env.CSP_REPORT_URI?.trim();
  if (!configured) return "/api/security/csp-report";
  if (/^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(configured)) return configured;
  try {
    const url = new URL(configured);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/[a-zA-Z0-9/_-]*$/.test(url.pathname)
    ) {
      return `${url.origin}${url.pathname}`;
    }
  } catch {
    // Utiliser le collecteur local lorsqu'une valeur invalide est configurée.
  }
  return "/api/security/csp-report";
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/api/")) {
    if (shouldApplyGlobalApiRateLimit(pathname)) {
      const policy = getApiRatePolicy(pathname, request.method);
      const retryAfter = await rateLimit(request, policy.scope, policy.limit, policy.windowMs);
      if (retryAfter) return tooManyRequests(retryAfter);
    }
    if (!shouldApplyGlobalCsp(pathname)) return NextResponse.next();
  }

  const reportUri = getReportUri();
  const nonce = randomBytes(18).toString("base64");
  const csp = buildGlobalCsp(nonce, reportUri, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy-Report-Only", csp);
  response.headers.set(
    "Reporting-Endpoints",
    `csp="${new URL(reportUri, publicOrigin(request)).href}"`,
  );
  if (!request.nextUrl.pathname.startsWith("/api/embed")) {
    response.headers.set(
      "Content-Security-Policy",
      "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
    );
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)", "/api/:path*"],
};