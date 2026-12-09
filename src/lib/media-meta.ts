import { prisma } from "@/lib/prisma";

/**
 * Résolution groupée slug → affiche + titre.
 *
 * Les favoris, la liste de souhaits et la progression de lecture stockent un
 * slug pouvant désigner un `Media` local ou un asset partenaire
 * (`partner-series-…`, `tmdb-movie-…`, `frenchmanga-anime-…`, `fstreamtv-…`).
 * Aucune FK n'existe vers ces assets : on fait donc deux requêtes et on
 * associe les résultats en mémoire.
 */
const SLUG_PATTERN =
  /^(?:partner|frenchmanga|tmdb|fstreamtv)-(?:movie|series|anime)-(.+)$/;

export function slugExternalId(slug: string): string {
  const match = slug.match(SLUG_PATTERN);
  return match ? match[1] : slug;
}

export interface MediaMetaMaps {
  posterMap: Record<string, string | null>;
  titleMap: Record<string, string>;
}

export async function resolveMediaMeta(slugs: string[]): Promise<MediaMetaMaps> {
  const posterMap: Record<string, string | null> = {};
  const titleMap: Record<string, string> = {};

  const uniqueSlugs = Array.from(new Set(slugs.filter(Boolean)));
  if (uniqueSlugs.length === 0) {
    return { posterMap, titleMap };
  }

  const externalIds = uniqueSlugs.map(slugExternalId);

  try {
    const [providerAssets, localMedias] = await Promise.all([
      prisma.providerAsset.findMany({
        where: { externalId: { in: externalIds } },
        select: { externalId: true, posterUrl: true, title: true },
      }),
      prisma.media.findMany({
        where: { slug: { in: uniqueSlugs } },
        select: { slug: true, posterUrl: true, title: true },
      }),
    ]);

    for (const media of localMedias) {
      if (media.posterUrl) posterMap[media.slug] = media.posterUrl;
      if (media.title) titleMap[media.slug] = media.title;
    }

    for (const slug of uniqueSlugs) {
      if (posterMap[slug] && titleMap[slug]) continue;

      const externalId = slugExternalId(slug);
      const asset = providerAssets.find((item) => item.externalId === externalId);
      if (asset?.posterUrl && !posterMap[slug]) posterMap[slug] = asset.posterUrl;
      if (asset?.title && !titleMap[slug]) titleMap[slug] = asset.title;
    }
  } catch (error) {
    console.error("Erreur résolution métadonnées médias :", error);
  }

  return { posterMap, titleMap };
}
