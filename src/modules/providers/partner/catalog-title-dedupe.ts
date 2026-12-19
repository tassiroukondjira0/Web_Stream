import { normalizeTitleKey } from "@/lib/title-key";

export type PartnerCatalogContentType = "MOVIE" | "SERIES" | "ANIME";

export interface PartnerCatalogTitle {
  externalId: string;
  title: string;
  contentType: PartnerCatalogContentType;
}

function titleScope(contentType: PartnerCatalogContentType): "MOVIE" | "TV" {
  return contentType === "MOVIE" ? "MOVIE" : "TV";
}

/** Refuse les nouveaux IDs qui dupliquent un titre FRENCHSTREAM déjà connu. */
export function createPartnerCatalogTitleGuard(
  existing: readonly PartnerCatalogTitle[],
): (candidate: PartnerCatalogTitle, options?: { allowTypeChange?: boolean }) => boolean {
  const idsByTitle = new Map<string, Set<string>>();
  const typesById = new Map<string, Set<PartnerCatalogContentType>>();

  const remember = (item: PartnerCatalogTitle): void => {
    const types = typesById.get(item.externalId) ?? new Set<PartnerCatalogContentType>();
    types.add(item.contentType);
    typesById.set(item.externalId, types);

    const key = normalizeTitleKey(item.title);
    if (key.length <= 1) return;
    const titleKey = `${titleScope(item.contentType)}:${key}`;
    const ids = idsByTitle.get(titleKey) ?? new Set<string>();
    ids.add(item.externalId);
    idsByTitle.set(titleKey, ids);
  };

  for (const item of existing) remember(item);

  return (candidate, options: { allowTypeChange?: boolean } = {}) => {
    const priorTypes = typesById.get(candidate.externalId);
    if (priorTypes && !priorTypes.has(candidate.contentType) && !options.allowTypeChange) return false;

    const key = normalizeTitleKey(candidate.title);
    const titleKey = `${titleScope(candidate.contentType)}:${key}`;
    const existingIds = key.length > 1 ? idsByTitle.get(titleKey) : undefined;
    if (existingIds && !existingIds.has(candidate.externalId)) return false;

    remember(candidate);
    return true;
  };
}