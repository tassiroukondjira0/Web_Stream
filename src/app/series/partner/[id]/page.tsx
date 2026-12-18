import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ChevronLeft, Play, Calendar, Tv } from "lucide-react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { WishlistButton } from "@/components/WishlistButton";
import { ShareButton } from "@/components/ShareButton";
import { Reviews } from "@/components/Reviews";
import { SourcePlayer } from "@/components/SourcePlayer";
import { VideoObjectJsonLd } from "@/components/VideoObjectJsonLd";
import { UnavailableNotice } from "@/components/UnavailableNotice";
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
  resolvePlayableProviderSources,
  resolveSourcesWithFstreamTvFallback,
} from "@/lib/partner-playback";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import {
  episodeNumbersForSeason,
  pickActiveSeason,
  resolveDisplayedEpisodes,
  seasonNumberFromTitle,
} from "@/lib/episode-list";
import { isProviderAssetEligible } from "@/lib/video-object";
import {
  fetchSeriesDetail,
  PARTNER_PROVIDER,
} from "@/modules/providers/partner/partner.client";

/**
 * Fiche & lecteur d'une série partenaire. Lecteur multi-sources : notre flux
 * Vidzy (grille saisons/épisodes fournie par l'API TMDB/Vidzy) complété par les
 * iframes du fournisseur quand ils sont exposés. Navigation par URL
 * (?lang=&season=&ep=&host=).
 */

interface PartnerSeriesPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; season?: string; ep?: string; host?: string }>;
}

export const instant = false;

export async function generateMetadata({ params }: PartnerSeriesPageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: PARTNER_PROVIDER, externalId: id },
      select: { title: true, contentType: true, isPublished: true, isDuplicate: true, hasSources: true },
    })
    .catch(() => null);
  const title = asset?.title ?? "Série";
  const description = await fetchTmdbOverviewByTitle(title).catch(() => null);
  const isIndexable = asset?.contentType === "SERIES" && asset.isPublished && !asset.isDuplicate && asset.hasSources;
  return {
    title: `${title} — CinéMax`,
    description: description?.slice(0, 160) ?? undefined,
    alternates: { canonical: `/series/partner/${encodeURIComponent(id)}` },
    robots: { index: isIndexable, follow: true },
  };
}

export default async function PartnerSeriesPage({
  params,
  searchParams,
}: PartnerSeriesPageProps) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;

  const asset = await prisma.providerAsset
    .findFirst({
      where: { provider: PARTNER_PROVIDER, externalId: id },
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

  // Un film accédé via /series/ doit être redirigé vers /films/.
  if (asset?.contentType === "MOVIE") {
    const query = new URLSearchParams();
    if (sp.lang) query.set("lang", sp.lang);
    if (sp.host) query.set("host", sp.host);
    const qs = query.toString();
    redirect(`/films/partner/${id}${qs ? `?${qs}` : ""}`);
  }

  // Le partenaire publie les animés dans sa catégorie « Séries » : une fois
  // reclassée, la fiche appartient à la section « Animes ».
  if (asset?.contentType === "ANIME") {
    const query = new URLSearchParams();
    if (sp.lang) query.set("lang", sp.lang);
    if (sp.season) query.set("season", sp.season);
    if (sp.ep) query.set("ep", sp.ep);
    if (sp.host) query.set("host", sp.host);
    const qs = query.toString();
    redirect(`/animes/partner/${id}${qs ? `?${qs}` : ""}`);
  }

  const title = asset?.title ?? "Série";

  const [overview, playback, detail, tmdbMatch] = await Promise.all([
    fetchTmdbOverviewByTitle(title),
    resolveCatalogPlayback(title, "SERIES", asset?.releaseYear ?? null),
    fetchSeriesDetail(id).catch(() => null),
    resolveTmdbMatch(title, "tv", asset?.releaseYear ?? null).catch(() => null),
  ]);

  const allSeasons = playback?.seasons ?? [];
  const requestedSeason = sp.season ? Number.parseInt(sp.season, 10) : null;
  const titleSeason = seasonNumberFromTitle(title);
  const activeSeason = pickActiveSeason(
    requestedSeason,
    allSeasons.map((season) => season.season),
    titleSeason,
  );
  const activeEpisode = Number.parseInt(sp.ep ?? "", 10) || 1;

  // La fiche fournisseur ne contient que les épisodes de SA saison : ses flux
  // ne doivent être proposés que lorsque la saison active est bien celle-là.
  const ficheSeason = titleSeason ?? activeSeason;
  const providerSrcs =
    detail && ficheSeason === activeSeason
      ? await resolvePlayableProviderSources(detail.streams, ficheSeason, "frenchstream")
      : [];
  const primarySources = await filterUnavailableVidzySelection(
    [...(playback?.available ? vidzySources(playback) : []), ...providerSrcs],
    { lang: sp.lang, host: sp.host, season: activeSeason, episode: activeEpisode },
  );
  const sources = await resolveSourcesWithFstreamTvFallback(primarySources, {
    title,
    contentType: "SERIES",
    year: asset?.releaseYear ?? null,
    season: activeSeason,
  });

  if (sources.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <UnavailableNotice kind="series" title={title} catalogHref="/series" />
        <Reviews mediaSlug={`partner-series-${id}`} />
      </div>
    );
  }

  const poster = asset?.posterUrl ?? playback?.poster ?? null;
  const year = asset?.releaseYear ?? playback?.year ?? null;
  const isVideoObjectEligible =
    isProviderAssetEligible(asset, "SERIES") && sources.length > 0;
  const totalEpisodes = Math.max(
    asset?.totalEpisodes ?? 0,
    playback?.seasons.reduce((n, s) => n + s.episodes.length, 0) ?? 0,
  );

  const tmdbId = playback?.tmdbId ?? tmdbMatch?.id ?? null;

  // Affiches de saison depuis TMDB (fallback silencieux si pas de credentials)
  const seasonPosters = tmdbId
    ? await fetchTvSeasonsPosters(
        tmdbId,
        allSeasons.map((s) => s.season),
      ).catch(() => new Map())
    : new Map();

  const seasonsWithPosters = allSeasons.map((s) => ({
    ...s,
    posterUrl: seasonPosters.get(s.season) ?? null,
  }));

  const seasonToShow = allSeasons.find((s) => s.season === activeSeason) ?? null;

  // Détails de la saison active depuis TMDB (nom, synopsis, image par épisode),
  // chargés même sans grille Vidzy pour garantir la liste d'épisodes.
  const seasonDetail: TmdbSeason | null = tmdbId
    ? await fetchTvSeason(tmdbId, activeSeason).catch(() => null)
    : null;

  const listSeason = activeSeason;
  const displayedEpisodes = resolveDisplayedEpisodes({
    tmdbEpisodes: seasonDetail?.episodes,
    gridEpisodes: seasonToShow?.episodes ?? [],
    sourceEpisodes: episodeNumbersForSeason(sources, listSeason),
    meta: detail?.info,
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
    return `/series/partner/${id}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VideoObjectJsonLd
        eligible={isVideoObjectEligible}
        name={title}
        description={overview}
        uploadDate={asset?.firstSeenAt}
        thumbnailUrl={poster}
        pageUrl={`${getAppUrl()}/series/partner/${encodeURIComponent(id)}`}
        sources={sources}
        selection={{ season: activeSeason, episode: activeEpisode }}
      />
      <Link
        href="/series"
        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ChevronLeft className="h-4 w-4" />
        Catalogue séries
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
        mediaSlug={`partner-series-${id}`}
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
          <SeasonSelector
            seasons={seasonsWithPosters}
            currentSeason={activeSeason}
            seriesPoster={poster}
          />

          <div className="mt-5 flex flex-wrap gap-3">
            <BookmarkButton mediaSlug={`partner-series-${id}`} />
            <WishlistButton mediaSlug={`partner-series-${id}`} />
            <ShareButton title={title} />
          </div>
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 p-3 text-xs text-zinc-400">
        <Play className="h-4 w-4 text-violet-500" />
        Plusieurs sources sont proposées quand elles sont disponibles. La disponibilité et les
        droits de diffusion relèvent des fournisseurs.
      </p>
      <Reviews mediaSlug={`partner-series-${id}`} />
    </div>
  );
}
