import { EXTERNAL_EMBED_DOMAINS } from "@/lib/embed-ext";

export function buildExternalEmbedCsp(embedHost: string, nonce?: string): string {
  const hostname = embedHost.toLowerCase().replace(/\.$/, "");
  const providerDomain = EXTERNAL_EMBED_DOMAINS.find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  const providerSources = providerDomain
    ? [`https://${providerDomain}`, `https://*.${providerDomain}`]
    : [];
  const allowsDynamicEval = !!providerDomain && /^(?:uqload|fsvid)\./.test(providerDomain);
  const scriptSources = [
    "'self'",
    ...(nonce ? [`'nonce-${nonce}'`] : []),
    ...providerSources,
    "https://cdn.jsdelivr.net",
    "https://cdnjs.cloudflare.com",
    "https://ajax.googleapis.com",
    ...(allowsDynamicEval ? ["'unsafe-eval'"] : []),
    "blob:",
  ].join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    `script-src-elem ${scriptSources}`,
    "script-src-attr 'none'",
    `style-src 'self' ${nonce ? `'nonce-${nonce}'` : ""} ${providerSources.join(" ")}`,
    "style-src-attr 'none'",
    `img-src 'self' data: blob: https://image.tmdb.org ${providerSources.join(" ")}`,
    `media-src 'self' data: blob: ${providerSources.join(" ")}`,
    `connect-src 'self' wss: ${providerSources.join(" ")}`,
    `font-src 'self' data: ${providerSources.join(" ")}`,
    `worker-src 'self' blob: ${providerSources.join(" ")}`,
    `frame-src 'self' ${providerSources.join(" ")}`,
    "object-src 'none'",
    `base-uri 'self' ${providerSources.join(" ")}`,
    `form-action 'self' ${providerSources.join(" ")}`,
    "frame-ancestors 'self'",
    "sandbox allow-scripts allow-forms allow-popups allow-presentation allow-downloads",
    "report-uri /api/security/csp-report",
  ].join("; ");
}