/**
 * API de playback complète — expose au mobile tout ce dont il a besoin pour
 * afficher un lecteur intégré avec sélecteurs de langue, saison, épisode et
 * source, exactement comme les pages `/films/tmdb/[id]` et `/series/tmdb/[id]`.
 *
 * GET /api/media-playback?tmdbId=123&type=movie&title=Titre&year=2024&season=1
 *
 * Retourne :
 * - Métadonnées (titre, affiche, année, synopsis, nombre d'épisodes)
 * - Grille Vidzy (saisons avec listes d'épisodes, langues disponibles)
 * - Sources du fournisseur partenaire
 * - Détails TMDB des saisons/épisodes (nom, overview, still)
 * - Liste plate de PlayerSource pour le lecteur
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  fetchTmdbOverviewById,
  fetchTvDetails,
  fetchTvSeason,
  type TmdbEpisode,
  type TmdbSeason,
  type TmdbTvDetails,
} from "@/lib/tmdb";
import { resolvePlaybackByTmdbId } from "@/lib/vidzy";
import { vidzySources, type PlayerSource } from "@/lib/player-sources";
import {
  resolveAllPartnerPlaybackSources,
  resolveSourcesWithFstreamTvFallback,
} from "@/lib/partner-playback";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import {
  episodeNumbersForSeason,
  pickActiveSeason,
  resolveDisplayedEpisodes,
  resolveSeasonGrid,
} from "@/lib/episode-list";
import { normalizeMediaContentType, toPlaybackMediaType } from "@/lib/media-content-type";
import { shouldRetainTmdbCatalogAsset } from "@/modules/providers/tmdb/catalog-purge";
import { TMDB_PROVIDER } from "@/modules/providers/tmdb/tmdb.client";

interface PlaybackResponse {
  title: string;
  posterUrl: string | null;
  year: number | null;
  overview: string | null;
  totalEpisodes: number;
  mediaType: "movie" | "tv";
  /** Sources de lecture disponibles (Vidzy + partenaires). */
  sources: PlayerSource[];
  /** Langues disponibles. */
  languages: string[];
  /** Saison active, ou null si aucune saison n'est connue. */
  activeSeason: number | null;
  /** Saisons disponibles (grille Vidzy ou métadonnées TMDB). */
  seasons: { season: number; episodes: number[] }[];
  /** Détails des épisodes de la saison active depuis TMDB. */
  episodes: TmdbEpisode[];
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tmdbId = searchParams.get("tmdbId");
  const requestedContentType = searchParams.get("type");
  const title = searchParams.get("title") ?? "";
  const year = searchParams.get("year") ? Number(searchParams.get("year")) : null;
  const requestedSeasonValue = searchParams.get("season");
  const parsedSeason = requestedSeasonValue?.trim() ? Number(requestedSeasonValue) : null;
  const requestedEpisodeValue = searchParams.get("ep");
  const parsedEpisode = requestedEpisodeValue?.trim() ? Number(requestedEpisodeValue) : null;
  const requestedSeason =
    parsedSeason !== null && Number.isSafeInteger(parsedSeason) && parsedSeason >= 0
      ? parsedSeason
      : null;
  const requestedEpisode =
    parsedEpisode !== null && Number.isSafeInteger(parsedEpisode) && parsedEpisode > 0
      ? parsedEpisode
      : null;

  if (!tmdbId || !/^\d{1,10}$/.test(tmdbId)) {
    return NextResponse.json(
      { error: "Paramètre tmdbId invalide." },
      { status: 400 }
    );
  }

  // 1. Métadonnées depuis Prisma
  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: TMDB_PROVIDER, externalId: tmdbId },
      select: {
        title: true,
        posterUrl: true,
        totalEpisodes: true,
        releaseYear: true,
        contentType: true,
        isPublished: true,
        isDuplicate: true,
        hasSources: true,
      },
    })
    .catch(() => null);

  if (!asset || !shouldRetainTmdbCatalogAsset(asset)) {
    return NextResponse.json({ error: "Titre TMDB absent du catalogue actif." }, { status: 404 });
  }

  const mediaTitle = asset?.title ?? title ?? "Titre inconnu";
  const mediaYear = asset?.releaseYear ?? year ?? null;
  const contentType = shouldRetainTmdbCatalogAsset(asset)
    ? "ANIME"
    : normalizeMediaContentType(requestedContentType ?? asset.contentType);
  const type = toPlaybackMediaType(contentType);

  // 2. Vidzy : disponibilité + grille saisons/épisodes
  const playback = await resolvePlaybackByTmdbId(tmdbId, type).catch(() => null);

  // 3. Synopsis depuis TMDB
  const overview = await fetchTmdbOverviewById(tmdbId, type).catch(() => null);

  // 4. Détails TV (nombre de saisons/épisodes) pour les séries
  let tvDetails: TmdbTvDetails | null = null;
  if (type === "tv") {
    tvDetails = await fetchTvDetails(Number(tmdbId)).catch(() => null);
  }

  // 5. Saison active
  const tmdbSeasonNumbers = (tvDetails?.seasons ?? [])
    .map((season) => season.season_number)
    .filter((season) => Number.isSafeInteger(season) && season >= 0);
  const metadataSeasonNumbers =
    tmdbSeasonNumbers.length > 0
      ? tmdbSeasonNumbers
      : tvDetails
        ? Array.from({ length: tvDetails.number_of_seasons }, (_, i) => i + 1)
        : [];
  const allSeasons =
    type === "tv"
      ? resolveSeasonGrid(playback?.seasons, metadataSeasonNumbers)
      : playback?.seasons ?? [];
  const availableSeasons = allSeasons.map((season) => season.season);
  const validRequestedSeason =
    requestedSeason !== null &&
    (availableSeasons.length === 0 || availableSeasons.includes(requestedSeason))
      ? requestedSeason
      : null;
  const activeSeason =
    type === "tv" && (availableSeasons.length > 0 || validRequestedSeason !== null)
      ? pickActiveSeason(validRequestedSeason, availableSeasons)
      : null;

  // 6. Sources partenaires
  const canResolvePartnerSources = type !== "tv" || activeSeason !== null;
  const partnerSources = canResolvePartnerSources
    ? await resolveAllPartnerPlaybackSources(
        mediaTitle,
        contentType,
        mediaYear,
        type === "tv" ? activeSeason ?? undefined : undefined,
      ).catch(() => [])
    : [];

  const primarySources: PlayerSource[] = await filterUnavailableVidzySelection(
    [...(playback?.available ? vidzySources(playback) : []), ...partnerSources],
    {
      lang: searchParams.get("lang"),
      host: searchParams.get("host"),
      season: activeSeason,
      episode: requestedEpisode,
    },
  );
  const sources = await resolveSourcesWithFstreamTvFallback(primarySources, {
    title: mediaTitle,
    contentType,
    year: mediaYear,
    season: activeSeason ?? undefined,
  });

  // 7. Langues disponibles
  const languages = playback?.languages ?? [];

  // 8. Détails des épisodes de la saison active depuis TMDB
  let episodes: TmdbEpisode[] = [];
  if (type === "tv" && activeSeason !== null) {
    const tmdbIdNum = playback?.tmdbId ?? Number(tmdbId);
    const seasonDetail: TmdbSeason | null = await fetchTvSeason(
      tmdbIdNum,
      activeSeason,
    ).catch(() => null);

    const seasonToShow = allSeasons.find((s) => s.season === activeSeason) ?? null;
    episodes = resolveDisplayedEpisodes({
      tmdbEpisodes: seasonDetail?.episodes,
      gridEpisodes: seasonToShow?.episodes ?? [],
      sourceEpisodes: episodeNumbersForSeason(sources, activeSeason),
      seasonNumber: activeSeason,
    });
  }

  const seasons = allSeasons.map((season) =>
    season.season === activeSeason && season.episodes.length === 0
      ? { ...season, episodes: episodes.map((episode) => episode.episode_number) }
      : season,
  );

  // 9. Nombre total d'épisodes
  const totalEpisodes = Math.max(
    asset?.totalEpisodes ?? 0,
    tvDetails?.number_of_episodes ?? 0,
    playback?.seasons.reduce((n, s) => n + s.episodes.length, 0) ?? 0,
  );

  // 10. Affiche
  const posterUrl = asset?.posterUrl ?? playback?.poster ?? null;

  return NextResponse.json<PlaybackResponse>({
    title: mediaTitle,
    posterUrl,
    year: mediaYear,
    overview,
    totalEpisodes,
    mediaType: playback?.kind ?? type,
    sources,
    languages,
    activeSeason,
    seasons,
    episodes,
  });
}
