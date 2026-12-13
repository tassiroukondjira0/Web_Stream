import type { PartnerDetail, PartnerMovieEmbed } from "./partner.types";

export type TargetedPartnerContentType = "MOVIE" | "SERIES" | "ANIME";

export interface TargetedPartnerAsset {
  id: string;
  externalId: string;
  contentType: TargetedPartnerContentType;
  hasSources: boolean;
}

export interface TargetedPartnerAssetUpdate {
  releaseYear?: number;
  hasSources: boolean;
  lastSeenAt: Date;
}

export interface PartnerSourceDependencies {
  fetchMovieEmbeds: (externalId: string) => Promise<PartnerMovieEmbed[]>;
  fetchSeriesDetail: (externalId: string) => Promise<PartnerDetail | null>;
}

export interface TargetedPartnerSyncDependencies extends PartnerSourceDependencies {
  fetchFicheMeta: (externalId: string) => Promise<{ releaseYear: number | null }>;
  updateAsset: (id: string, data: TargetedPartnerAssetUpdate) => Promise<unknown>;
  now?: () => Date;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function countPartnerAssetSources(
  externalId: string,
  contentType: TargetedPartnerContentType,
  dependencies: PartnerSourceDependencies,
): Promise<number> {
  const sourceUrls =
    contentType === "MOVIE"
      ? (await dependencies.fetchMovieEmbeds(externalId)).map(({ url }) => url)
      : (await dependencies.fetchSeriesDetail(externalId))?.streams.map(({ url }) => url) ?? [];

  return new Set(sourceUrls.filter(isHttpUrl)).size;
}

/** Rafraîchit les métadonnées et l'indicateur durable de présence des flux. */
export async function refreshTargetedPartnerAsset(
  asset: TargetedPartnerAsset,
  dependencies: TargetedPartnerSyncDependencies,
): Promise<{ sourceCount: number }> {
  const [meta, sourceCount] = await Promise.all([
    dependencies.fetchFicheMeta(asset.externalId),
    countPartnerAssetSources(asset.externalId, asset.contentType, dependencies),
  ]);

  await dependencies.updateAsset(asset.id, {
    ...(meta.releaseYear ? { releaseYear: meta.releaseYear } : {}),
    hasSources: sourceCount > 0 || asset.hasSources,
    lastSeenAt: dependencies.now?.() ?? new Date(),
  });

  return { sourceCount };
}