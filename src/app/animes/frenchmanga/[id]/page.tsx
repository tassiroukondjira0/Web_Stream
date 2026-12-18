import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, Film, Play, Calendar, Tv } from "lucide-react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { WishlistButton } from "@/components/WishlistButton";
import { ShareButton } from "@/components/ShareButton";
import { Reviews } from "@/components/Reviews";
import { SourcePlayer } from "@/components/SourcePlayer";
import { VideoObjectJsonLd } from "@/components/VideoObjectJsonLd";
import { SeasonSelector } from "@/components/SeasonSelector";
import { EpisodeList } from "@/components/EpisodeList";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/env";
import {
  fetchTmdbOverviewByTitle,
  fetchTvSeason,
  fetchTvSeasonsPosters,
  resolveTmdbMatch,
  type TmdbSeason,
} from "@/lib/tmdb";
import { resolveCatalogPlayback } from "@/lib/vidzy";
import { vidzySources } from "@/lib/player-sources";
import {
  episodeNumbersForSeason,
  pickActiveSeason,
  resolveDisplayedEpisodes,
  seasonNumberFromTitle,
} from "@/lib/episode-list";
import {
  resolvePartnerPlaybackSources,
  resolvePlayableProviderSources,
  resolveSourcesWithFstreamTvFallback,
} from "@/lib/partner-playback";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import { isProviderAssetEligible } from "@/lib/video-object";
import {
  fetchMangaDetail,
  fetchMangaMeta,
} from "@/modules/providers/frenchmanga/frenchmanga.client";

/**
 * Fiche & lecteur d'un manga du catalogue French-Manga, rattaché à la section
 * « Animes ». Le lecteur est multi-sources : le flux Vidzy (identifiant TMDB
 * résolu depuis le titre) est fusionné avec les iframes du fournisseur
 * récupérés via son API JSON.
 */

interface FrenchMangaAnimePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; season?: string; ep?: string; host?: string }>;
}

export const instant = false;

export async function generateMetadata({ params }: FrenchMangaAnimePageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: "FRENCHMANGA", externalId: id, contentType: "ANIME" },
      select: { title: true, isPublished: true, isDuplicate: true, hasSources: true },
    })
    .catch(() => null);
  const title = asset?.title ?? "Manga";
  const description = await fetchTmdbOverviewByTitle(title).catch(() => null);
  const isIndexable = !!asset?.isPublished && !asset.isDuplicate && asset.hasSources;
  return {
    title: `${title} – CinéMax`,
    description: description?.slice(0, 160) ?? undefined,
    alternates: { canonical: `/animes/frenchmanga/${encodeURIComponent(id)}` },
    robots: { index: isIndexable, follow: true },
  };
}

export default async function FrenchMangaAnimePage({ params, searchParams }: FrenchMangaAnimePageProps) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;

  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: "FRENCHMANGA", externalId: id, contentType: "ANIME" },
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

  const titleBase = asset?.title ?? "Manga";

  // Synopsis + lecture Vidzy + détail fournisseur (hosts).
  const [overview, playback, detail, fiche, tmdbMatch] = await Promise.all([
    fetchTmdbOverviewByTitle(titleBase),
    resolveCatalogPlayback(titleBase, "ANIME", asset?.releaseYear ?? null),
    fetchMangaDetail(id).catch(() => null),
    fetchMangaMeta(id),
    resolveTmdbMatch(titleBase, "tv", asset?.releaseYear ?? null).catch(() => null),
  ]);

  const fullTitle = asset?.title ?? detail?.title ?? titleBase;
  const synopsis = overview ?? fiche.synopsis;

  const requestedSeason = sp.season ? Number.parseInt(sp.season, 10) : null;
  const allSeasons = playback?.seasons ?? [];
  const titleSeason = seasonNumberFromTitle(fullTitle);
  const activeSeason = pickActiveSeason(
    requestedSeason,
    allSeasons.map((season) => season.season),
    titleSeason,
  );
  const activeEpisode = Number.parseInt(sp.ep ?? "", 10) || 1;
  const ficheSeason = titleSeason ?? activeSeason;

  // Repli : le manga n'est pas toujours servi par son site partenaire. On
  // complète avec les flux du catalogue FRENCHSTREAM (même lecteur, même
  // reclassement en animés) pour que le titre reste lisible. La fiche manga ne
  // contient que les épisodes de SA saison.
  const [mangaSources, partnerSources] = await Promise.all([
    detail && ficheSeason === activeSeason
      ? resolvePlayableProviderSources(detail.streams, ficheSeason, "frenchmanga")
      : Promise.resolve([]),
    resolvePartnerPlaybackSources(
      fullTitle,
      "ANIME",
      asset?.releaseYear ?? null,
      activeSeason,
    ).catch(() => []),
  ]);

  const primarySources = await filterUnavailableVidzySelection(
    [
      ...(playback?.available ? vidzySources(playback) : []),
      ...mangaSources,
      ...partnerSources,
    ],
    { lang: sp.lang, host: sp.host, season: activeSeason, episode: activeEpisode },
  );
  const sources = await resolveSourcesWithFstreamTvFallback(primarySources, {
    title: fullTitle,
    contentType: "ANIME",
    year: asset?.releaseYear ?? null,
    season: activeSeason,
  });

  if (sources.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24 text-center">
        <Film className="mx-auto h-12 w-12 text-zinc-600 mb-3" />
        <h1 className="text-xl font-bold text-white">Contenu indisponible</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Aucun flux de lecture n&apos;est disponible pour ce titre pour le moment.
        </p>
        <Link
          href="/animes"
          className="mt-6 inline-block rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
        >
          Retour aux animés
        </Link>
        <Reviews mediaSlug={`frenchmanga-anime-${id}`} />
      </div>
    );
  }

  const poster = asset?.posterUrl ?? playback?.poster ?? null;
  const year = asset?.releaseYear ?? playback?.year ?? null;
  const totalEpisodes = Math.max(
    asset?.totalEpisodes ?? 0,
    playback?.seasons.reduce((n, s) => n + s.episodes.length, 0) ?? 0,
  );

  const seasons = allSeasons;
  const tmdbId = playback?.tmdbId ?? tmdbMatch?.id ?? null;
  let seasonDetail: TmdbSeason | null = null;
  let posterMap = new Map<number, string | null>();
  if (tmdbId) {
    const raw = await fetchTvSeasonsPosters(
      tmdbId,
      seasons.map((s) => s.season),
    ).catch(() => null);
    if (raw instanceof Map) posterMap = raw;
  }
  const seasonsWithPosters: { season: number; episodes: number[]; posterUrl: string | null }[] =
    seasons.map((s) => ({
      season: s.season,
      episodes: s.episodes,
      posterUrl: posterMap.get(s.season) ?? null,
    }));
  if (tmdbId) {
    seasonDetail = await fetchTvSeason(tmdbId, activeSeason).catch(() => null);
  }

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
    return `/animes/frenchmanga/${id}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VideoObjectJsonLd
        eligible={isVideoObjectEligible}
        name={fullTitle}
        description={synopsis}
        uploadDate={asset?.firstSeenAt}
        thumbnailUrl={poster}
        pageUrl={`${getAppUrl()}/animes/frenchmanga/${encodeURIComponent(id)}`}
        sources={sources}
        selection={{ season: activeSeason, episode: activeEpisode }}
      />
      <Link
        href="/animes"
        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ChevronLeft className="h-4 w-4" /> Catalogue animés & mangas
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
          title={fullTitle}
          mediaSlug={`frenchmanga-anime-${id}`}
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
            alt={fullTitle}
            className="hidden h-48 w-32 shrink-0 rounded-xl object-cover sm:block"
          />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{fullTitle}</h1>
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
          {detail?.altTitles && Object.keys(detail.altTitles).length > 0 && (
            <p className="mt-2 text-xs text-zinc-500">
              {Object.entries(detail.altTitles)
                .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
                .join(" · ")}
            </p>
          )}

          {/* Synopsis positionné AVANT les saisons */}
          {synopsis && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300">{synopsis}</p>
          )}

          {/* Sélecteur de saisons (grille avec couvertures et badges) positionné APRÈS la synopsis */}
          <SeasonSelector
            seasons={seasonsWithPosters}
            currentSeason={activeSeason}
            seriesPoster={poster}
          />

          <div className="mt-5 flex flex-wrap gap-3">
            <BookmarkButton mediaSlug={`frenchmanga-anime-${id}`} />
            <WishlistButton mediaSlug={`frenchmanga-anime-${id}`} />
            <ShareButton title={fullTitle} />
          </div>
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 p-3 text-xs text-zinc-400">
        <Play className="h-4 w-4 text-violet-500" />
        Plusieurs sources sont proposées quand elles sont disponibles. La disponibilité et les
        droits de diffusion relèvent des fournisseurs.
      </p>
      <Reviews mediaSlug={`frenchmanga-anime-${id}`} />
    </div>
  );
}
