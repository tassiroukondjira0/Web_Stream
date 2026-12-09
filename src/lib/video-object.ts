import { VIDZY_HOST, type PlayerSelection, type PlayerSource } from "@/lib/player-sources";

export interface ProviderAssetEligibility {
  contentType: string;
  isPublished: boolean;
  isDuplicate: boolean;
  hasSources: boolean;
}

export interface VideoObjectData {
  eligible: boolean;
  name: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  pageUrl: string;
  embedUrl?: string | null;
  uploadDate?: Date | string | null;
}

export function isProviderAssetEligible(
  asset: ProviderAssetEligibility | null | undefined,
  expectedContentType: string,
): boolean {
  return Boolean(
    asset?.contentType === expectedContentType &&
      asset.isPublished &&
      !asset.isDuplicate &&
      asset.hasSources,
  );
}

export function getStableVidzyEmbedUrl(
  sources: Pick<PlayerSource, "host" | "url" | "season" | "episode">[],
  selection?: Pick<PlayerSelection, "season" | "episode">,
): string | null {
  const stableSources = sources
    .filter((source) => source.host === VIDZY_HOST)
    .map((source) => ({
      season: source.season,
      episode: source.episode,
      url: toStableVidzyUrl(source.url),
    }))
    .filter((entry) => entry.url !== null);
  const selectedSource = selection
    ? stableSources.find(
        (source) =>
          source.season === selection.season && source.episode === selection.episode,
      )
    : undefined;
  const source = selectedSource ?? stableSources[0];
  return source?.url ?? null;
}

function toStableVidzyUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const isMovieEmbed = /^\/movie\/\d+(?:\/(?:vf|vostfr))?$/.test(url.pathname);
    const isSeriesEmbed = /^\/serie\/\d+\/\d+\/\d+(?:\/(?:vf|vostfr))?$/.test(
      url.pathname,
    );
    if (
      url.protocol !== "https:" ||
      url.hostname !== "vidzy.org" ||
      (!isMovieEmbed && !isSeriesEmbed)
    ) {
      return null;
    }
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

export function buildVideoObjectJsonLd(data: VideoObjectData): Record<string, string> | null {
  const name = data.name.trim();
  const pageUrl = toHttpUrl(data.pageUrl);
  const thumbnailUrl = toHttpUrl(data.thumbnailUrl);
  if (!data.eligible || !name || !pageUrl || !thumbnailUrl) return null;

  const description = data.description?.trim();
  const embedUrl = toHttpUrl(data.embedUrl);
  const uploadDate = toUploadDate(data.uploadDate);
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name,
    ...(description ? { description } : {}),
    thumbnailUrl,
    url: pageUrl,
    ...(embedUrl ? { embedUrl } : {}),
    ...(uploadDate ? { uploadDate } : {}),
  };
}

export function serializeVideoObjectJsonLd(data: Record<string, string>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function toHttpUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function toUploadDate(value?: Date | string | null): string | null {
  if (!value) return null;
  if (typeof value === "string") {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
      return null;
    }
    const datePart = value.slice(0, 10);
    const calendarDate = new Date(`${datePart}T00:00:00.000Z`);
    if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== datePart) {
      return null;
    }
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}