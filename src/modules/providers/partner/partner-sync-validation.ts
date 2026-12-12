import type { PartnerItem } from "./partner.types";

export interface PartnerSyncCatalogData {
  filmPages: number;
  seriesPages: number;
  films: readonly PartnerItem[];
  series: readonly PartnerItem[];
}

function hasValidTitle(items: readonly PartnerItem[]): boolean {
  return items.some(
    (item) => /^\d{1,10}$/.test(item.externalId) && item.title.trim().length > 0,
  );
}

/** Refuse les résultats vides avant toute écriture ou purge. */
export function assertPartnerSyncCatalogData({
  filmPages,
  seriesPages,
  films,
  series,
}: PartnerSyncCatalogData): void {
  if (filmPages > 0 && !hasValidTitle(films)) {
    throw new Error(
      "Aucun film valide n'a été récupéré malgré les pages demandées; la synchronisation est annulée.",
    );
  }

  if (seriesPages > 0 && !hasValidTitle(series)) {
    throw new Error(
      "Aucune série valide n'a été récupérée malgré les pages demandées; la synchronisation est annulée.",
    );
  }
}