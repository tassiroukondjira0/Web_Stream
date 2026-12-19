import { normalizeTitleKey } from "@/lib/title-key";

export type CatalogContentType = "MOVIE" | "SERIES" | "ANIME";

export interface TmdbPruneCandidate {
  id: string;
  externalId: string;
  title: string;
  releaseYear: number | null;
  contentType: CatalogContentType;
  hasSources: boolean;
}

export interface FrenchStreamCandidate {
  externalId: string;
  title: string;
  releaseYear: number | null;
  contentType: CatalogContentType;
  hasSources: boolean;
}

export interface FstreamTvCandidate {
  externalId: string;
  title: string;
  kind: "film" | "serie";
}

export interface TmdbPrunePlan {
  protectedByFrenchStream: TmdbPruneCandidate[];
  protectedByFstreamTv: TmdbPruneCandidate[];
  toDelete: TmdbPruneCandidate[];
}

function titleYear(title: string): number | null {
  const match = title.match(/\b((?:19|20)\d{2})\b/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function yearsMatch(
  leftYear: number | null,
  leftTitle: string,
  rightYear: number | null,
  rightTitle: string,
): boolean {
  const left = leftYear ?? titleYear(leftTitle);
  const right = rightYear ?? titleYear(rightTitle);
  return left === null || right === null || left === right;
}

function frenchStreamTypeMatches(
  tmdbType: CatalogContentType,
  partnerType: CatalogContentType,
): boolean {
  if (tmdbType === "MOVIE") return partnerType === "MOVIE";
  return partnerType === "SERIES" || partnerType === "ANIME";
}

export function matchesFrenchStreamSource(
  tmdb: TmdbPruneCandidate,
  partner: FrenchStreamCandidate,
): boolean {
  return (
    partner.hasSources &&
    frenchStreamTypeMatches(tmdb.contentType, partner.contentType) &&
    normalizeTitleKey(tmdb.title) === normalizeTitleKey(partner.title) &&
    yearsMatch(tmdb.releaseYear, tmdb.title, partner.releaseYear, partner.title)
  );
}

export function matchesFstreamTvCatalog(
  tmdb: TmdbPruneCandidate,
  partner: FstreamTvCandidate,
): boolean {
  const expectedKind = tmdb.contentType === "MOVIE" ? "film" : "serie";
  return (
    partner.kind === expectedKind &&
    normalizeTitleKey(tmdb.title) === normalizeTitleKey(partner.title) &&
    yearsMatch(tmdb.releaseYear, tmdb.title, null, partner.title)
  );
}

export function buildTmdbPrunePlan(
  tmdbAssets: TmdbPruneCandidate[],
  frenchStreamAssets: FrenchStreamCandidate[],
  fstreamTvCatalog: FstreamTvCandidate[],
): TmdbPrunePlan {
  const frenchStreamByTitle = new Map<string, FrenchStreamCandidate[]>();
  for (const asset of frenchStreamAssets) {
    if (!asset.hasSources) continue;
    const key = normalizeTitleKey(asset.title);
    const group = frenchStreamByTitle.get(key) ?? [];
    group.push(asset);
    frenchStreamByTitle.set(key, group);
  }

  const fstreamTvByTitle = new Map<string, FstreamTvCandidate[]>();
  for (const item of fstreamTvCatalog) {
    const key = normalizeTitleKey(item.title);
    const group = fstreamTvByTitle.get(key) ?? [];
    group.push(item);
    fstreamTvByTitle.set(key, group);
  }

  const plan: TmdbPrunePlan = {
    protectedByFrenchStream: [],
    protectedByFstreamTv: [],
    toDelete: [],
  };

  for (const tmdb of tmdbAssets) {
    if (tmdb.hasSources) continue;
    const titleKey = normalizeTitleKey(tmdb.title);
    if ((frenchStreamByTitle.get(titleKey) ?? []).some((asset) => matchesFrenchStreamSource(tmdb, asset))) {
      plan.protectedByFrenchStream.push(tmdb);
    } else if ((fstreamTvByTitle.get(titleKey) ?? []).some((item) => matchesFstreamTvCatalog(tmdb, item))) {
      plan.protectedByFstreamTv.push(tmdb);
    } else {
      plan.toDelete.push(tmdb);
    }
  }

  return plan;
}