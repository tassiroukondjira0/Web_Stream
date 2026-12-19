import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ChevronLeft, Play, Calendar, Tv } from "lucide-react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { WishlistButton } from "@/components/WishlistButton";
import { ShareButton } from "@/components/ShareButton";
import { SourcePlayer } from "@/components/SourcePlayer";
import { VideoObjectJsonLd } from "@/components/VideoObjectJsonLd";
import { UnavailableNotice } from "@/components/UnavailableNotice";
import { Reviews } from "@/components/Reviews";
import { SeasonSelector } from "@/components/SeasonSelector";
import { EpisodeList } from "@/components/EpisodeList";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/env";
import {
  fetchTmdbOverviewById,
  fetchTvDetails,
  fetchTvSeason,
  fetchTvSeasonsPosters,
  type TmdbSeason,
} from "@/lib/tmdb";
import { resolvePlaybackByTmdbId } from "@/lib/vidzy";
import { vidzySources } from "@/lib/player-sources";
import {
  episodeNumbersForSeason,
  pickActiveSeason,
  resolveDisplayedEpisodes,
} from "@/lib/episode-list";
import {
  resolveAllPartnerPlaybackSources,
  resolveSourcesWithFstreamTvFallback,
} from "@/lib/partner-playback";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import { isProviderAssetEligible } from "@/lib/video-object";
import { TMDB_PROVIDER } from "@/modules/providers/tmdb/tmdb.client";

/**
 * Fiche & lecteur d'un animé du catalogue TMDB. `externalId` = identifiant
 * TMDB : la lecture Vidzy est résolue directement (grille saisons/épisodes
 * fournie par l'API Vidzy). Navigation par URL (?lang=&season=&ep=&host=).
 */

interface TmdbAnimePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; season?: string; ep?: string; host?: string }>;
}

export const instant = false;

export async function generateMetadata({ params }: TmdbAnimePageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const asset = await prisma.providerAsset
    .findFirst({
      where: {
        provider: TMDB_PROVIDER,
        externalId: id,
        contentType: "ANIME",
        isPublished: true,
        isDuplicate: false,
        hasSources: true,
      },
      select: { title: true, contentType: true, isPublished: true, isDuplicate: true, hasSources: true },
    })
    .catch(() => null);
  const title = asset?.title ?? "Animé";
  const description = await fetchTmdbOverviewById(id, "tv").catch(() => null);
  const isIndexable = asset?.contentType === "ANIME" && asset.isPublished && !asset.isDuplicate && asset.hasSources;
  return {
    title: `${title} – CinéMax`,
    description: description?.slice(0, 160) ?? undefined,
    alternates: { canonical: `/animes/tmdb/${encodeURIComponent(id)}` },
    robots: { index: isIndexable, follow: true },
  };
}

export default async function TmdbAnimePage({ params, searchParams }: TmdbAnimePageProps) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;

  const asset = await prisma.providerAsset
    .findFirst({
      where: {
        provider: TMDB_PROVIDER,
        externalId: id,
        contentType: "ANIME",
        isPublished: true,
        isDuplicate: false,
        hasSources: true,
      },
      select: {
        title: true,
        posterUrl: true,
        totalEpisodes: true,
        releaseYear: true,
        contentType: true,
        isPublished: true,
        isDuplicate: true,
        hasSources: true,
        firstSeenAt: true,
      },
    })
    .catch(() => null);

  if (!asset) notFound();

  const title = asset?.title ?? "Animé";

  const [details, playback] = await Promise.all([
    fetchTvDetails(Number(id)).catch(() => null),
    resolvePlaybackByTmdbId(id, "tv"),
  ]);
  const overview = details?.overview?.trim() || null;

  const seasons = playback?.seasons ?? [];
  const availableSeasons =
    seasons.length > 0
      ? seasons.map((season) => season.season)
      : details
        ? Array.from({ length: details.number_of_seasons }, (_, index) => index + 1)
        : [];
  const requestedSeason = sp.season ? Number.parseInt(sp.season, 10) : null;
  const activeSeason = pickActiveSeason(requestedSeason, availableSeasons);

  const activeEpisode = Number.parseInt(sp.ep ?? "", 10) || 1;

  // Le partenaire classe les animés comme des séries (fiche par saison) :
  // on ne récupère que la saison active, alignée sur la grille Vidzy.
  const partnerSources = await resolveAllPartnerPlaybackSources(
    title,
    "ANIME",
    asset?.releaseYear ?? null,
    activeSeason,
  ).catch(() => []);

  const primarySources = await filterUnavailableVidzySelection(
    [...(playback?.available ? vidzySources(playback) : []), ...partnerSources],
    { lang: sp.lang, host: sp.host, season: activeSeason, episode: activeEpisode },
  );
  const sources = await resolveSourcesWithFstreamTvFallback(primarySources, {
    title,
    contentType: "ANIME",
    year: asset?.releaseYear ?? null,
    season: activeSeason,
  });

  if (sources.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <UnavailableNotice kind="anime" title={title} catalogHref="/animes" />
        <Reviews mediaSlug={`tmdb-anime-${id}`} />
      </div>
    );
  }

  const poster = asset?.posterUrl ?? playback?.poster ?? null;
  const year = asset?.releaseYear ?? playback?.year ?? null;
  const totalEpisodes = Math.max(
    asset?.totalEpisodes ?? 0,
    details?.number_of_episodes ?? 0,
    playback?.seasons.reduce((n, s) => n + s.episodes.length, 0) ?? 0,
  );

  const tmdbId = playback?.tmdbId ?? details?.id ?? Number(id);
  let seasonDetail: TmdbSeason | null = null;
  let posterMap = new Map<number, string | null>();
  const raw = await fetchTvSeasonsPosters(
    tmdbId,
    seasons.map((season) => season.season),
  ).catch(() => null);
  if (raw instanceof Map) posterMap = raw;
  const seasonsWithPosters: { season: number; episodes: number[]; posterUrl: string | null }[] =
    seasons.map((s) => ({
      season: s.season,
      episodes: s.episodes,
      posterUrl: posterMap.get(s.season) ?? null,
    }));
  seasonDetail = await fetchTvSeason(tmdbId, activeSeason).catch(() => null);

  const listSeason = activeSeason;
  const isVideoObjectEligible =
    isProviderAssetEligible(asset, "ANIME") && sources.length > 0;
  const displayedEpisodes = resolveDisplayedEpisodes({
    tmdbEpisodes: seasonDetail?.episodes,
    gridEpisodes: seasons.find((season) => season.season === listSeason)?.episodes ?? [],
    sourceEpisodes: episodeNumbersForSeason(sources, listSeason),
  });

  const hrefFor = ({
    lang,
    season,
    episode,
    host,
  }: {
    lang?: string | null;
    season?: number | null;
    episode?: number | null;
    host?: string | null;
  }) => {
    const query = new URLSearchParams();
    if (lang) query.set("lang", lang);
    if (season) query.set("season", String(season));
    if (episode) query.set("ep", String(episode));
    if (host) query.set("host", host);
    const qs = query.toString();
    return `/animes/tmdb/${id}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VideoObjectJsonLd
        eligible={isVideoObjectEligible}
        name={title}
        description={overview}
        uploadDate={asset?.firstSeenAt}
        thumbnailUrl={poster}
        pageUrl={`${getAppUrl()}/animes/tmdb/${encodeURIComponent(id)}`}
        sources={sources}
        selection={{ season: activeSeason, episode: activeEpisode }}
      />
      <Link
        href="/animes"
        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ChevronLeft className="h-4 w-4" /> Catalogue animés
      </Link>

      <SourcePlayer
        sources={sources}
        hrefFor={hrefFor}
        selection={{
          lang: sp.lang,
          season: activeSeason,
          episode: activeEpisode,
          host: sp.host,
        }}
          title={title}
          mediaSlug={`tmdb-anime-${id}`}
        />

      {/* Liste des épisodes de la saison active juste après le lecteur avec l'épisode en cours au top */}
      {displayedEpisodes.length > 0 && (
        <EpisodeList
          seasonNumber={listSeason}
          episodes={displayedEpisodes}
          activeEpisode={activeEpisode}
          hrefFor={({ season, episode, lang: episodeLang }) =>
            hrefFor({
              lang: episodeLang ?? sp.lang ?? undefined,
              season,
              episode,
            })
          }
          lang={sp.lang ?? null}
        />
      )}

      <div className="mt-8 flex gap-5">
        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster}
            alt={title}
            className="hidden h-48 w-32 shrink-0 rounded-xl object-cover sm:block"
          />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {year && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800/90 border border-white/10 px-2.5 py-1 font-semibold text-zinc-200 shadow-sm">
                <Calendar className="h-3.5 w-3.5 text-violet-400" />
                {year}
              </span>
            )}
            {totalEpisodes > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800/90 border border-white/10 px-2.5 py-1 font-semibold text-zinc-200 shadow-sm">
                <Tv className="h-3.5 w-3.5 text-amber-400" />
                {totalEpisodes} épisode{totalEpisodes > 1 ? "s" : ""}
              </span>
            )}
          </div>

          {/* Synopsis avant les saisons */}
          {overview && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300">{overview}</p>
          )}

          {/* Sélecteur de saisons (grille avec couvertures et badges) positionné APRÈS la synopsis */}
          {playback?.seasons && playback.seasons.length > 0 && (
            <SeasonSelector
              seasons={seasonsWithPosters}
              currentSeason={activeSeason}
              seriesPoster={poster}
            />
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <BookmarkButton mediaSlug={`tmdb-anime-${id}`} />
            <WishlistButton mediaSlug={`tmdb-anime-${id}`} />
            <ShareButton title={title} />
          </div>
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 p-3 text-xs text-zinc-400">
        <Play className="h-4 w-4 text-violet-500" />
        Plusieurs sources sont proposées quand elles sont disponibles. La disponibilité et les
        droits de diffusion relèvent des fournisseurs.
      </p>
      <Reviews mediaSlug={`tmdb-anime-${id}`} />
    </div>
  );
}
