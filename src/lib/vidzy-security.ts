import https from "node:https";
import type { IncomingHttpHeaders } from "node:http";
import { isIP } from "node:net";
import { resolvePublicAddresses } from "@/lib/outbound-network";

export const VIDZY_ALLOWED_DOMAINS = [
  "vidzy.org",
  "vidzy.cc",
  "v6.vidzy.cc",
  "u14.vidzy.org",
  "v6.vidzy.org",
] as const;
export const VIDZY_REQUEST_TIMEOUT_MS = 8_000;
export const VIDZY_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const VIDZY_MAX_REDIRECTS = 3;

export interface VidzyResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  url: URL;
}

export function isAllowedVidzyUrl(value: string | URL): boolean {
  let url: URL;
  try {
    url = value instanceof URL ? value : new URL(value);
  } catch {
    return false;
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    (url.port === "" || url.port === "443") &&
    (VIDZY_ALLOWED_DOMAINS as readonly string[]).includes(hostname)
  );
}

export function resolveAllowedVidzyRedirect(current: URL, location: string): URL | null {
  try {
    const next = new URL(location, current);
    return isAllowedVidzyUrl(next) ? next : null;
  } catch {
    return null;
  }
}

async function requestPinned(
  url: URL,
  options: {
    method: string;
    headers: Record<string, string>;
    body?: Buffer;
    timeoutMs: number;
    maxBytes: number;
  },
): Promise<VidzyResponse | null> {
  const startedAt = Date.now();
  let dnsTimeout: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    resolvePublicAddresses(url.hostname),
    new Promise<string[]>((resolve) => {
      dnsTimeout = setTimeout(() => resolve([]), Math.min(options.timeoutMs, 2_000));
    }),
  ]).finally(() => {
    if (dnsTimeout) clearTimeout(dnsTimeout);
  });
  if (!addresses.length) return null;
  const requestTimeoutMs = options.timeoutMs - (Date.now() - startedAt);
  if (requestTimeoutMs <= 0) return null;

  const address = addresses.find((candidate) => isIP(candidate) === 4) ?? addresses[0];
  const family = isIP(address);
  if (!family) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: VidzyResponse | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const request = https.request(url, {
      method: options.method,
      headers: { ...options.headers, "Accept-Encoding": "identity" },
      servername: isIP(url.hostname.replace(/^\[|\]$/g, "")) ? undefined : url.hostname,
      lookup: ((_hostname: string, lookupOptions: unknown, callback: (
        error: NodeJS.ErrnoException | null,
        result: string | Array<{ address: string; family: number }>,
        resultFamily?: number,
      ) => void) => {
        if (lookupOptions && typeof lookupOptions === "object" && (lookupOptions as { all?: boolean }).all) {
          callback(null, [{ address, family }]);
        } else {
          callback(null, address, family);
        }
      }) as never,
      timeout: requestTimeoutMs,
      signal: AbortSignal.timeout(requestTimeoutMs),
    }, (response) => {
      const declaredLength = Number(response.headers["content-length"] ?? 0);
      if (Number.isFinite(declaredLength) && declaredLength > options.maxBytes) {
        response.destroy();
        finish(null);
        return;
      }

      const chunks: Buffer[] = [];
      let total = 0;
      response.on("data", (chunk: Buffer | Uint8Array) => {
        total += chunk.byteLength;
        if (total > options.maxBytes) {
          response.destroy();
          request.destroy();
          finish(null);
          return;
        }
        chunks.push(Buffer.from(chunk));
      });
      response.on("end", () => {
        finish({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks),
          url,
        });
      });
      response.on("error", () => finish(null));
    });

    request.on("timeout", () => request.destroy(new Error("Vidzy request timed out")));
    request.on("error", () => finish(null));
    request.end(options.body);
  });
}

export async function requestVidzy(
  initialUrl: string | URL,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: Buffer;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
  } = {},
): Promise<VidzyResponse | null> {
  let current: URL;
  try {
    current = initialUrl instanceof URL ? new URL(initialUrl.href) : new URL(initialUrl);
  } catch {
    return null;
  }

  let method = options.method ?? "GET";
  let body = options.body;
  const headers = options.headers ?? {};
  const timeoutMs = options.timeoutMs ?? VIDZY_REQUEST_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? VIDZY_MAX_RESPONSE_BYTES;
  const maxRedirects = options.maxRedirects ?? VIDZY_MAX_REDIRECTS;
  const deadline = Date.now() + timeoutMs;

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    if (!isAllowedVidzyUrl(current)) return null;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return null;
    const response = await requestPinned(current, { method, headers, body, timeoutMs: remaining, maxBytes });
    if (!response) return null;

    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.location;
    if (!location || redirects === maxRedirects) return null;
    if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === "POST")) {
      method = "GET";
      body = undefined;
    }
    const nextUrl = resolveAllowedVidzyRedirect(current, location);
    if (!nextUrl) return null;
    current = nextUrl;
  }

  return null;
}