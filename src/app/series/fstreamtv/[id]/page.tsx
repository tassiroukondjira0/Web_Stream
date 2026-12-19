import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Calendar, ChevronLeft, Tv } from "lucide-react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { EpisodeList } from "@/components/EpisodeList";
import { Reviews } from "@/components/Reviews";
import { SeasonSelector } from "@/components/SeasonSelector";
import { ShareButton } from "@/components/ShareButton";
import { SourcePlayer } from "@/components/SourcePlayer";
import { UnavailableNotice } from "@/components/UnavailableNotice";
import { VideoObjectJsonLd } from "@/components/VideoObjectJsonLd";
import { WishlistButton } from "@/components/WishlistButton";
import { episodeNumbersForSeason, pickActiveSeason, resolveDisplayedEpisodes, seasonNumberFromTitle } from "@/lib/episode-list";
import { getAppUrl } from "@/lib/env";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import { fetchTmdbOverviewByTitle, fetchTvSeason, fetchTvSeasonsPosters, resolveTmdbMatch } from "@/lib/tmdb";
import { resolveAllPartnerPlaybackSources } from "@/lib/partner-playback";
import { prisma } from "@/lib/prisma";
import { resolveCatalogPlayback } from "@/lib/vidzy";
import { vidzySources } from "@/lib/player-sources";
import { isProviderAssetEligible } from "@/lib/video-object";
import { resolveFstreamTvFallbackSources } from "@/modules/providers/fstreamtv/fallback";
import { FSTREAMTV_PROVIDER } from "@/modules/providers/fstreamtv/fstreamtv.client";

interface FstreamTvSeriesPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; season?: string; ep?: string; host?: string }>;
}

export const instant = false;

export async function generateMetadata({ params }: FstreamTvSeriesPageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const asset = await prisma.providerAsset
    .findFirst({
      where: {
        provider: FSTREAMTV_PROVIDER,
        externalId: id,
        contentType: "SERIES",
        isPublished: true,
        isDuplicate: false,
        hasSources: true,
      },
      select: { title: true },
    })
    .catch(() => null);
  const title = asset?.title ?? "Série";
  const overview = asset ? await fetchTmdbOverviewByTitle(title).catch(() => null) : null;
  return {
    title: `${title} — CinéMax`,
    description: overview?.slice(0, 160) ?? undefined,
    alternates: { canonical: `/series/fstreamtv/${encodeURIComponent(id)}` },
    robots: { index: !!asset, follow: true },
  };
}

export default async function FstreamTvSeriesPage({ params, searchParams }: FstreamTvSeriesPageProps) {
  await connection();
  const { id } = await params;
  const search = await searchParams;
  if (!/^\d{1,10}$/.test(id)) notFound();

  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: FSTREAMTV_PROVIDER, externalId: id },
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

  if (!asset || !asset.isPublished || asset.isDuplicate || !asset.hasSources) notFound();
  if (asset.contentType === "MOVIE") {
    const query = new URLSearchParams();
    if (search.lang) query.set("lang", search.lang);
    if (search.host) query.set("host", search.host);
    const queryString = query.toString();
    redirect(`/films/fstreamtv/${id}${queryString ? `?${queryString}` : ""}`);
  }
  if (asset.contentType !== "SERIES") notFound();

  const [overview, playback, tmdbMatch] = await Promise.all([
    fetchTmdbOverviewByTitle(asset.title).catch(() => null),
    resolveCatalogPlayback(asset.title, "SERIES", asset.releaseYear).catch(() => null),
    resolveTmdbMatch(asset.title, "tv", asset.releaseYear).catch(() => null),
  ]);
  const seasonNumbers = playback?.seasons.map((item) => item.season) ?? [];
  const requestedSeason = search.season ? Number.parseInt(search.season, 10) : null;
  const activeSeason = pickActiveSeason(requestedSeason, seasonNumbers, seasonNumberFromTitle(asset.title));
  const activeEpisode = Number.parseInt(search.ep ?? "", 10) || 1;

  const [partnerSources, fstreamTvSources] = await Promise.all([
    resolveAllPartnerPlaybackSources(asset.title, "SERIES", asset.releaseYear, activeSeason).catch(() => []),
    resolveFstreamTvFallbackSources({
      externalId: id,
      title: asset.title,
      contentType: "SERIES",
      year: asset.releaseYear,
      season: activeSeason,
    }).catch(() => []),
  ]);
  const sources = await filterUnavailableVidzySelection(
    [...(playback?.available ? vidzySources(playback) : []), ...partnerSources, ...fstreamTvSources],
    { lang: search.lang, host: search.host, season: activeSeason, episode: activeEpisode },
  );

  if (sources.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <UnavailableNotice kind="series" title={asset.title} catalogHref="/series" />
        <Reviews mediaSlug={`fstreamtv-series-${id}`} />
      </div>
    );
  }

  const tmdbId = playback?.tmdbId ?? tmdbMatch?.id ?? null;
  const allSeasons = playback?.seasons ?? [];
  const seasonPosters = tmdbId
    ? await fetchTvSeasonsPosters(tmdbId, allSeasons.map((item) => item.season)).catch(() => new Map())
    : new Map<number, string>();
  const seasonsWithPosters = allSeasons.map((item) => ({
    ...item,
    posterUrl: seasonPosters.get(item.season) ?? null,
  }));
  const seasonToShow = allSeasons.find((item) => item.season === activeSeason) ?? null;
  const seasonDetail = tmdbId ? await fetchTvSeason(tmdbId, activeSeason).catch(() => null) : null;
  const displayedEpisodes = resolveDisplayedEpisodes({
    tmdbEpisodes: seasonDetail?.episodes,
    gridEpisodes: seasonToShow?.episodes ?? [],
    sourceEpisodes: episodeNumbersForSeason(sources, activeSeason),
  });
  const poster = asset.posterUrl ?? playback?.poster ?? null;
  const year = asset.releaseYear ?? playback?.year ?? null;
  const totalEpisodes = Math.max(
    asset.totalEpisodes ?? 0,
    playback?.seasons.reduce((sum, item) => sum + item.episodes.length, 0) ?? 0,
  );
  const mediaSlug = `fstreamtv-series-${id}`;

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
    const queryString = query.toString();
    return `/series/fstreamtv/${id}${queryString ? `?${queryString}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VideoObjectJsonLd
        eligible={isProviderAssetEligible(asset, "SERIES") && sources.length > 0}
        name={asset.title}
        description={overview}
        uploadDate={asset.firstSeenAt}
        thumbnailUrl={poster}
        pageUrl={`${getAppUrl()}/series/fstreamtv/${encodeURIComponent(id)}`}
        sources={sources}
        selection={{ season: activeSeason, episode: activeEpisode }}
      />
      <Link href="/series" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors">
        <ChevronLeft className="h-4 w-4" />
        Catalogue séries
      </Link>

      <SourcePlayer
        sources={sources}
        hrefFor={hrefFor}
        selection={{ lang: search.lang, season: activeSeason, episode: activeEpisode, host: search.host }}
        title={asset.title}
        mediaSlug={mediaSlug}
      />
      {displayedEpisodes.length > 0 && (
        <EpisodeList
          seasonNumber={activeSeason}
          episodes={displayedEpisodes}
          activeEpisode={activeEpisode}
          hrefFor={({ season, episode, lang }) => hrefFor({ lang: lang ?? search.lang, season, episode })}
          lang={search.lang ?? null}
        />
      )}

      <div className="mt-8 flex gap-5">
        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt={asset.title} className="hidden h-48 w-32 shrink-0 rounded-xl object-cover sm:block" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{asset.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {year && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-800/90 px-2.5 py-1 font-semibold text-zinc-200 shadow-sm">
                <Calendar className="h-3.5 w-3.5 text-violet-400" />
                {year}
              </span>
            )}
            {totalEpisodes > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-800/90 px-2.5 py-1 font-semibold text-zinc-200 shadow-sm">
                <Tv className="h-3.5 w-3.5 text-amber-400" />
                {totalEpisodes} épisode{totalEpisodes > 1 ? "s" : ""}
              </span>
            )}
          </div>
          {overview && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300">{overview}</p>}
          <SeasonSelector seasons={seasonsWithPosters} currentSeason={activeSeason} seriesPoster={poster} />
          <div className="mt-5 flex flex-wrap gap-3">
            <BookmarkButton mediaSlug={mediaSlug} />
            <WishlistButton mediaSlug={mediaSlug} />
            <ShareButton title={asset.title} />
          </div>
        </div>
      </div>
      <Reviews mediaSlug={mediaSlug} />
    </div>
  );
}