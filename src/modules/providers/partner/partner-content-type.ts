export type PartnerContentTypeHint = "MOVIE" | "SERIES";

export interface PartnerSeriesTypeCandidate {
  externalId: string;
  totalEpisodes: number | null;
}

/** Déduit le type déclaré dans la fiche, et non celui de la liste qui l'a référencée. */
export function inferPartnerContentTypeFromFiche(html: string): PartnerContentTypeHint | null {
  const providerType = html.match(
    /<div\b(?=[^>]*\bid\s*=\s*["']commu-releases-block["'])(?=[^>]*\bdata-type\s*=\s*["'](film|serie|series)["'])[^>]*>/i,
  )?.[1]?.toLowerCase();
  if (providerType === "film") return "MOVIE";
  if (providerType === "serie" || providerType === "series") return "SERIES";

  const titleBlock = html.match(
    /<h1\b(?=[^>]*\bid\s*=\s*["']s-title["'])[^>]*>[\s\S]*?<\/h1>/i,
  )?.[0] ?? "";
  const isMovie =
    /\brelease_date\b/i.test(titleBlock) &&
    /date-de-sortie[^"']*xf=(?:19|20)\d{2}/i.test(titleBlock);
  const isSeries = /<span\b[^>]*\bclass\s*=\s*["'][^"']*\brelease\b[^"']*["'][^>]*>/i.test(titleBlock);

  if (isMovie === isSeries) return null;
  return isMovie ? "MOVIE" : "SERIES";
}

/** Vérifie seulement les entrées de la section séries sans compteur d'épisodes. */
export async function findSeriesEntriesMislistedAsMovies<T extends PartnerSeriesTypeCandidate>(
  items: readonly T[],
  fetchTypeHint: (externalId: string) => Promise<PartnerContentTypeHint | null>,
  concurrency = 4,
  onTypeHint?: (externalId: string, typeHint: PartnerContentTypeHint | null) => void,
): Promise<Set<string>> {
  const candidates = Array.from(
    new Map(
      items
        .filter((item) => item.totalEpisodes === null && /^\d{1,10}$/.test(item.externalId))
        .map((item) => [item.externalId, item]),
    ).values(),
  );
  const movies = new Set<string>();
  let next = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = next++;
      const item = candidates[index];
      if (!item) return;
      try {
        const typeHint = await fetchTypeHint(item.externalId);
        onTypeHint?.(item.externalId, typeHint);
        if (typeHint === "MOVIE") movies.add(item.externalId);
      } catch {
        // Une fiche non vérifiable garde son type courant.
      }
    }
  }

  const safeConcurrency = Number.isSafeInteger(concurrency) && concurrency > 0 ? concurrency : 1;
  await Promise.all(
    Array.from({ length: Math.min(safeConcurrency, candidates.length) }, worker),
  );
  return movies;
}