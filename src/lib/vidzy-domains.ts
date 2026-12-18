const VIDZY_EMBED_ROOTS = ["vidzy.org", "vidzy.cc"] as const;

const FRENCHSTREAM_VIDZY_ALIASES = new Set([
  "vidzy.cc",
  "www.vidzy.cc",
  "vidzy.live",
  "www.vidzy.live",
  "vidzy.lol",
  "www.vidzy.lol",
]);

function parseSecureVidzyUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443")
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function isVidzyEmbedUrl(value: string): boolean {
  const url = parseSecureVidzyUrl(value);
  if (!url) return false;

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  return VIDZY_EMBED_ROOTS.some(
    (root) => hostname === root || hostname.endsWith(`.${root}`),
  );
}

/** Canonicalise les hôtes Vidzy historiques réécrits par le lecteur FrenchStream. */
export function normalizeFrenchStreamVidzyUrl(value: string): string | null {
  const url = parseSecureVidzyUrl(value);
  if (!url) return null;

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!FRENCHSTREAM_VIDZY_ALIASES.has(hostname)) return null;

  url.hostname = "vidzy.org";
  return url.toString();
}