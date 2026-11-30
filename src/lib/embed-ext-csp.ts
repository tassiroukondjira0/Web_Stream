const DYNAMIC_EVAL_EMBED_HOST_RE = /^(?:[a-z0-9-]+\.)*(?:uqload|fsvid)\.[a-z0-9-]+$/i;

export function buildExternalEmbedCsp(embedHost: string): string {
  const allowsDynamicEval = DYNAMIC_EVAL_EMBED_HOST_RE.test(embedHost);
  const scriptSrc = [
    "script-src 'self' https: 'unsafe-inline'",
    ...(allowsDynamicEval ? ["'unsafe-eval'"] : []),
    "blob:",
  ].join(" ");

  return [
    "default-src 'self' https: data: blob:",
    scriptSrc,
    "script-src-elem 'self' https: 'unsafe-inline' blob:",
    "style-src 'self' https: 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: data: blob:",
    "connect-src 'self' https: blob:",
    "font-src 'self' https: data:",
    "worker-src 'self' https: blob:",
    "frame-src https:",
    "object-src 'none'",
    "base-uri https:",
    "form-action https:",
    "frame-ancestors 'self'",
    "sandbox allow-scripts allow-forms allow-popups allow-presentation allow-downloads",
  ].join("; ");
}