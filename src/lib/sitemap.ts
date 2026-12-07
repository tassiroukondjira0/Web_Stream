export const SITEMAP_URL_LIMIT = 50_000;

export function getSitemapIds(totalUrls: number): { id: number }[] {
  const totalSitemaps = Math.ceil(Math.max(0, totalUrls) / SITEMAP_URL_LIMIT);
  return Array.from({ length: totalSitemaps }, (_, id) => ({ id }));
}

export function getSitemapRange(id: string | number): { start: number; end: number } | null {
  const numericId = typeof id === "number" ? id : Number(id);
  if (!Number.isSafeInteger(numericId) || numericId < 0) return null;

  const start = numericId * SITEMAP_URL_LIMIT;
  if (!Number.isSafeInteger(start)) return null;
  return { start, end: start + SITEMAP_URL_LIMIT };
}