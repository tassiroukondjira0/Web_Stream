export interface TmdbCatalogPurgeCandidate {
  contentType: "MOVIE" | "SERIES" | "ANIME";
  isPublished: boolean;
  isDuplicate: boolean;
  hasSources: boolean;
}

export const TMDB_RETAINED_ANIME_WHERE = {
  provider: "TMDB",
  contentType: "ANIME" as const,
  isPublished: true,
  isDuplicate: false,
  hasSources: true,
};

export const TMDB_CATALOG_PURGE_WHERE = {
  provider: "TMDB",
  OR: [
    { contentType: { not: "ANIME" as const } },
    { contentType: "ANIME" as const, isPublished: false },
    { contentType: "ANIME" as const, isDuplicate: true },
    { contentType: "ANIME" as const, hasSources: false },
  ],
};

export function shouldRetainTmdbCatalogAsset(asset: TmdbCatalogPurgeCandidate): boolean {
  return asset.contentType === "ANIME" && asset.isPublished && !asset.isDuplicate && asset.hasSources;
}