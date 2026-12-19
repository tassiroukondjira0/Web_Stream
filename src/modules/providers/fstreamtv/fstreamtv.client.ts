import type { PartnerItem } from "../partner/partner.types";
import { FSTREAMTV_HOSTS, FSTREAMTV_ORIGIN, fetchFstreamTvText } from "./fallback";

export const FSTREAMTV_PROVIDER = "FSTREAMTV";

const MAX_CATALOG_PAGES = 1500;
const CATALOG_REQUEST_TIMEOUT_MS = 12_000;

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const point = Number.parseInt(code, 10);
      return Number.isInteger(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : "";
    })
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return Number.isInteger(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : "";
    });
}

function textContent(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function safeCatalogPath(raw: string, kind: "film" | "serie"): string | null {
  try {
    const url = new URL(decodeHtml(raw), FSTREAMTV_ORIGIN);
    if (
      url.protocol !== "https:" ||
      !FSTREAMTV_HOSTS.has(url.hostname.toLowerCase()) ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443")
    ) {
      return null;
    }
    return new RegExp(`^/${kind}/(\\d{1,10})-[^/]+\\.html$`, "i").test(url.pathname)
      ? url.pathname
      : null;
  } catch {
    return null;
  }
}

function safePosterUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const value = decodeHtml(raw).replace(/^\/static(?=\/poster\/)/i, "");
    const url = new URL(value, FSTREAMTV_ORIGIN);
    if (
      url.protocol !== "https:" ||
      !FSTREAMTV_HOSTS.has(url.hostname.toLowerCase()) ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443")
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function parseFstreamTvCatalogPage(
  html: string,
  kind: "film" | "serie",
): PartnerItem[] {
  const items: PartnerItem[] = [];
  const seen = new Set<string>();
  const blocks = html
    .split(/<div\b(?=[^>]*\bclass=["'][^"']*\bshort(?=[\s"'])[^"']*["'])[^>]*>/gi)
    .slice(1);

  for (const block of blocks) {
    const hrefs = [...block.matchAll(/\bhref\s*=\s*(["'])(.*?)\1/gi)];
    const path = hrefs
      .map((match) => safeCatalogPath(match[2], kind))
      .find((candidate): candidate is string => candidate !== null);
    const id = path?.match(new RegExp(`^/${kind}/(\\d+)-`, "i"))?.[1];
    if (!path || !id || seen.has(id)) continue;

    const titleMatch = block.match(
      /<div\b[^>]*\bclass=["'][^"']*\bshort-title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
    );
    const imageTag = block.match(/<img\b[^>]*>/i)?.[0] ?? "";
    const title = textContent(titleMatch?.[1] ?? imageTag.match(/\balt=["']([^"']+)["']/i)?.[1] ?? "");
    if (!title) continue;

    const poster = imageTag.match(/\b(?:data-src|src)=["']([^"']+)["']/i)?.[1];
    const version = block.match(
      /<span\b[^>]*\bclass=["'][^"']*\bfilm-verz\b[^"']*["'][^>]*>\s*<a\b[^>]*>([^<]+)<\/a>/i,
    )?.[1];
    const episodes = block.match(/<span\b[^>]*\bclass=["'][^"']*\bmli-eps\b[^"']*["'][^>]*>\s*\d+\s*\/\s*(\d+)/i)?.[1];
    const totalEpisodes = episodes ? Number.parseInt(episodes, 10) : null;

    seen.add(id);
    items.push({
      externalId: id,
      title,
      posterUrl: safePosterUrl(poster),
      version: version ? textContent(version) : null,
      totalEpisodes: Number.isSafeInteger(totalEpisodes) && totalEpisodes! > 0 ? totalEpisodes : null,
    });
  }

  return items;
}

/** Récupère une page de catalogue sans suivre de destination hors du domaine FSTREAMTV. */
export async function fetchFstreamTvCatalogPage(
  kind: "film" | "serie",
  page: number,
): Promise<PartnerItem[] | null> {
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_CATALOG_PAGES) return null;
  const path = page > 1 ? `/${kind}/page/${page}/` : `/${kind}/`;
  const html = await fetchFstreamTvText(path, undefined, true, CATALOG_REQUEST_TIMEOUT_MS);
  return html === null ? null : parseFstreamTvCatalogPage(html, kind);
}