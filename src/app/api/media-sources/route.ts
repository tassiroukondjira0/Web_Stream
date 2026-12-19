
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePlaybackByTmdbId } from "@/lib/vidzy";
import { vidzySources, type PlayerSource } from "@/lib/player-sources";
import {
  fetchMovieEmbeds as fetchPartnerMovieEmbeds,
  fetchSeriesDetail as fetchPartnerSeriesDetail,
} from "@/modules/providers/partner/partner.client";
import {
  resolveAllPartnerPlaybackSources,
  resolvePlayableProviderSources,
  resolveSourcesWithFstreamTvFallback,
} from "@/lib/partner-playback";
import { resolveFstreamTvFallbackSources } from "@/modules/providers/fstreamtv/fallback";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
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
  let contentType = normalizeMediaContentType(searchParams.get("type"));
  const requestedProvider = (searchParams.get("provider") || "FRENCHSTREAM").toUpperCase();
  const provider = requestedProvider === "PARTNER" ? "FRENCHSTREAM" : requestedProvider;
  const seasonValue = searchParams.get("season");
  const parsedSeason = seasonValue?.trim() ? Number(seasonValue) : null;
  const season =
    parsedSeason !== null && Number.isSafeInteger(parsedSeason) && parsedSeason >= 0
      ? parsedSeason
      : 1;
  const episodeValue = searchParams.get("ep");
  const parsedEpisode = episodeValue?.trim() ? Number(episodeValue) : null;
  const episode =
    parsedEpisode !== null && Number.isSafeInteger(parsedEpisode) && parsedEpisode > 0
      ? parsedEpisode
      : 1;

  if (!id) {
    return NextResponse.json({ error: "Identifiant id requis." }, { status: 400 });
  }
  if (provider !== "TMDB" && provider !== "FRENCHSTREAM" && provider !== "FSTREAMTV") {
    return NextResponse.json({ error: "Fournisseur non pris en charge." }, { status: 400 });
  }

  try {
    let title = searchParams.get("title") || "";
    let releaseYear: number | null = null;

    // 1. Recherche des métadonnées dans Prisma si possible
    const asset = await prisma.providerAsset
      .findFirst({
        where: { provider, externalId: id, isPublished: true, isDuplicate: false, hasSources: true },
        select: { title: true, releaseYear: true, contentType: true, provider: true, hasSources: true },
      })
      .catch(() => null);

    if (!asset || (provider === "TMDB" && asset.contentType !== "ANIME")) {
      return NextResponse.json({ error: "Titre absent du catalogue actif." }, { status: 404 });
    }

    if (provider === "TMDB") contentType = "ANIME";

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
          releaseYear,
          season,
        ).catch(() => []);

        sources.push(...partnerSources);
      }
    } else if (provider === "FSTREAMTV") {
      const fstreamTvSources = await resolveFstreamTvFallbackSources({
        externalId: id,
        title,
        contentType,
        year: releaseYear,
        season,
      });
      sources.push(...fstreamTvSources);
    } else {
      // Fournisseur partenaire unique (FrenchStream)
      if (contentType === "MOVIE") {
        // Recherche uniquement avec l'identifiant exact du fournisseur.
        const embeds = await fetchPartnerMovieEmbeds(id).catch(() => []);

        if (embeds.length > 0) {
          sources.push(
            ...(await resolvePlayableProviderSources(
              embeds.map(({ host, url }) => ({
                lang: "vf",
                episode: 1,
                host,
                url,
              })),
              1,
              "frenchstream",
            )),
          );
        }
      } else {
        const detail = await fetchPartnerSeriesDetail(id).catch(() => null);

        if (detail?.streams && detail.streams.length > 0) {
          sources.push(
            ...(await resolvePlayableProviderSources(detail.streams, season, "frenchstream")),
          );
        }
      }

    }

    // Déduplication par URL
    const seen = new Set<string>();

    const uniqueSources = sources.filter((source) => {
      if (!source.url || seen.has(source.url)) return false;

      seen.add(source.url);
      return true;
    });
    const primarySources = await filterUnavailableVidzySelection(uniqueSources, {
      lang: searchParams.get("lang"),
      host: searchParams.get("host"),
      season,
      episode,
    });
    const playableSources =
      provider === "FSTREAMTV"
        ? primarySources
        : await resolveSourcesWithFstreamTvFallback(primarySources, {
            title,
            contentType,
            year: releaseYear,
            season,
          });

    return NextResponse.json({
      title,
      contentType,
      sources: playableSources.map((source) => ({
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
