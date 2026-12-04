
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePlaybackByTmdbId } from "@/lib/vidzy";
import { providerSources, vidzySources, type PlayerSource } from "@/lib/player-sources";
import {
  fetchMovieEmbeds as fetchFStreamTvMovieEmbeds,
  fetchSeriesDetail as fetchFStreamTvSeriesDetail,
} from "@/modules/providers/fstreamtv/fstreamtv.client";
import {
  fetchMovieEmbeds as fetchPartnerMovieEmbeds,
  fetchSeriesDetail as fetchPartnerSeriesDetail,
} from "@/modules/providers/partner/partner.client";
import {
  resolveAllPartnerPlaybackSources,
  resolveComplementaryPartnerPlaybackSources,
  resolveFStreamTvPlaybackSources,
} from "@/lib/partner-playback";
import { publicOrigin } from "@/lib/public-origin";
import {
  isEpisodicContentType,
  normalizeMediaContentType,
} from "@/lib/media-content-type";
import { shouldResolveTmdbSources } from "@/lib/media-sources-routing";

/** Résout une URL potentiellement relative en URL absolue basée sur la requête entrante. */
function toAbsoluteUrl(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const id = searchParams.get("id");
  const contentType = normalizeMediaContentType(searchParams.get("type"));
  const provider = (searchParams.get("provider") || "FSTREAMTV").toUpperCase();

  if (!id) {
    return NextResponse.json({ error: "Identifiant id requis." }, { status: 400 });
  }

  try {
    let title = searchParams.get("title") || "";
    let releaseYear: number | null = null;

    // 1. Recherche des métadonnées dans Prisma si possible
    const asset = await prisma.providerAsset
      .findFirst({
        where: {
          OR: [{ externalId: id }, { id: id }],
        },
        select: { title: true, releaseYear: true, contentType: true, provider: true },
      })
      .catch(() => null);

    if (asset) {
      title = asset.title || title;
      releaseYear = asset.releaseYear ?? null;
    }

    const sources: PlayerSource[] = [];

    // 2. Catalogue TMDB pur
    if (shouldResolveTmdbSources(id, provider)) {
      const isSeries = isEpisodicContentType(contentType);
      const playback = await resolvePlaybackByTmdbId(
        id,
        isSeries ? "tv" : "movie"
      ).catch(() => null);

      if (playback?.available) {
        sources.push(...vidzySources(playback));
      }

      if (title) {
        const partnerSources = await resolveAllPartnerPlaybackSources(
          title,
          contentType,
          releaseYear
        ).catch(() => []);

        sources.push(...partnerSources);
      }
    } else if (provider === "FSTREAMTV") {
      // 3. Fournisseur FStreamTV
      if (contentType === "MOVIE") {
        // Recherche uniquement avec l'identifiant exact du fournisseur.
        // On évite les correspondances approximatives par titre.
        const embeds = await fetchFStreamTvMovieEmbeds(id).catch(() => []);

        if (embeds.length > 0) {
          sources.push(
            ...providerSources(
              embeds.map(({ host, url }) => ({
                lang: "vf",
                episode: 1,
                host,
                url,
              })),
              1,
              "fstreamtv"
            )
          );
        }
      } else {
        // Série FStreamTV
        const detail = await fetchFStreamTvSeriesDetail(id).catch(() => null);

        if (detail?.streams && detail.streams.length > 0) {
          sources.push(...providerSources(detail.streams, 1, "fstreamtv"));
        }
      }

      if (title) {
        sources.push(
          ...(await resolveComplementaryPartnerPlaybackSources(
            "fstreamtv",
            title,
            contentType,
            releaseYear,
          ).catch(() => [])),
        );
      }
    } else {
      // 4. Fournisseur Partenaire (FrenchStream)
      if (contentType === "MOVIE") {
        // Recherche uniquement avec l'identifiant exact du fournisseur.
        const embeds = await fetchPartnerMovieEmbeds(id).catch(() => []);

        if (embeds.length > 0) {
          sources.push(
            ...providerSources(
              embeds.map(({ host, url }) => ({
                lang: "vf",
                episode: 1,
                host,
                url,
              })),
              1,
              "frenchstream"
            )
          );
        }
      } else {
        const detail = await fetchPartnerSeriesDetail(id).catch(() => null);

        if (detail?.streams && detail.streams.length > 0) {
          sources.push(...providerSources(detail.streams, 1, "frenchstream"));
        }
      }

      if (title && (provider === "FRENCHSTREAM" || provider === "PARTNER")) {
        sources.push(
          ...(await resolveFStreamTvPlaybackSources(
            title,
            contentType,
            releaseYear,
          ).catch(() => [])),
        );
      }
    }

    // Déduplication par URL
    const seen = new Set<string>();

    const uniqueSources = sources.filter((source) => {
      if (!source.url || seen.has(source.url)) return false;

      seen.add(source.url);
      return true;
    });

    return NextResponse.json({
      title,
      contentType,
      sources: uniqueSources.map((source) => ({
        host: source.host,
        label: source.label,
        lang: source.lang.toUpperCase(),
        season: source.season,
        episode: source.episode,
        // Résoudre les URLs relatives pour les clients mobiles.
        url: toAbsoluteUrl(source.url, publicOrigin(request)),
      })),
    });
  } catch (error) {
    console.error("Erreur media-sources :", error);

    return NextResponse.json(
      { error: "Impossible de récupérer les sources de lecture." },
      { status: 500 }
    );
  }
}
