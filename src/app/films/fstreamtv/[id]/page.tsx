import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Calendar, ChevronLeft, Film } from "lucide-react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { Reviews } from "@/components/Reviews";
import { ShareButton } from "@/components/ShareButton";
import { SourcePlayer } from "@/components/SourcePlayer";
import { UnavailableNotice } from "@/components/UnavailableNotice";
import { VideoObjectJsonLd } from "@/components/VideoObjectJsonLd";
import { WishlistButton } from "@/components/WishlistButton";
import { getAppUrl } from "@/lib/env";
import { filterUnavailableVidzySelection } from "@/lib/embed-health";
import { fetchTmdbOverviewByTitle } from "@/lib/tmdb";
import { resolveCatalogPlayback } from "@/lib/vidzy";
import { vidzySources } from "@/lib/player-sources";
import { prisma } from "@/lib/prisma";
import { resolveAllPartnerPlaybackSources } from "@/lib/partner-playback";
import { isProviderAssetEligible } from "@/lib/video-object";
import { resolveFstreamTvFallbackSources } from "@/modules/providers/fstreamtv/fallback";
import { FSTREAMTV_PROVIDER } from "@/modules/providers/fstreamtv/fstreamtv.client";

interface FstreamTvMoviePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; host?: string }>;
}

export const instant = false;

export async function generateMetadata({ params }: FstreamTvMoviePageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const asset = await prisma.providerAsset
    .findFirst({
      where: {
        provider: FSTREAMTV_PROVIDER,
        externalId: id,
        contentType: "MOVIE",
        isPublished: true,
        isDuplicate: false,
        hasSources: true,
      },
      select: { title: true },
    })
    .catch(() => null);
  const title = asset?.title ?? "Film";
  const overview = asset ? await fetchTmdbOverviewByTitle(title).catch(() => null) : null;
  return {
    title: `${title} — CinéMax`,
    description: overview?.slice(0, 160) ?? undefined,
    alternates: { canonical: `/films/fstreamtv/${encodeURIComponent(id)}` },
    robots: { index: !!asset, follow: true },
  };
}

export default async function FstreamTvMoviePage({ params, searchParams }: FstreamTvMoviePageProps) {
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
  if (asset.contentType === "SERIES") {
    const query = new URLSearchParams();
    if (search.lang) query.set("lang", search.lang);
    if (search.host) query.set("host", search.host);
    const queryString = query.toString();
    redirect(`/series/fstreamtv/${id}${queryString ? `?${queryString}` : ""}`);
  }
  if (asset.contentType !== "MOVIE") notFound();

  const [overview, playback, partnerSources, fstreamTvSources] = await Promise.all([
    fetchTmdbOverviewByTitle(asset.title).catch(() => null),
    resolveCatalogPlayback(asset.title, "MOVIE", asset.releaseYear).catch(() => null),
    resolveAllPartnerPlaybackSources(asset.title, "MOVIE", asset.releaseYear).catch(() => []),
    resolveFstreamTvFallbackSources({
      externalId: id,
      title: asset.title,
      contentType: "MOVIE",
      year: asset.releaseYear,
    }).catch(() => []),
  ]);
  const sources = await filterUnavailableVidzySelection(
    [...(playback?.available ? vidzySources(playback) : []), ...partnerSources, ...fstreamTvSources],
    { lang: search.lang, host: search.host, season: 1, episode: 1 },
  );
  const poster = asset.posterUrl ?? playback?.poster ?? null;
  const year = asset.releaseYear ?? playback?.year ?? null;
  const mediaSlug = `fstreamtv-movie-${id}`;

  const hrefFor = ({ lang, host }: { lang?: string | null; host?: string | null }) => {
    const query = new URLSearchParams();
    if (lang) query.set("lang", lang);
    if (host) query.set("host", host);
    const queryString = query.toString();
    return `/films/fstreamtv/${id}${queryString ? `?${queryString}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VideoObjectJsonLd
        eligible={isProviderAssetEligible(asset, "MOVIE") && sources.length > 0}
        name={asset.title}
        description={overview}
        uploadDate={asset.firstSeenAt}
        thumbnailUrl={poster}
        pageUrl={`${getAppUrl()}/films/fstreamtv/${encodeURIComponent(id)}`}
        sources={sources}
        selection={{ season: 1, episode: 1 }}
      />
      <Link href="/films" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors">
        <ChevronLeft className="h-4 w-4" />
        Catalogue films
      </Link>

      {sources.length > 0 ? (
        <SourcePlayer
          sources={sources}
          hrefFor={hrefFor}
          selection={{ lang: search.lang, host: search.host, season: 1, episode: 1 }}
          title={asset.title}
          mediaSlug={mediaSlug}
        />
      ) : (
        <UnavailableNotice kind="movie" title={asset.title} catalogHref="/films" />
      )}

      <div className="mt-8 flex gap-5">
        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt={asset.title} className="hidden h-48 w-32 shrink-0 rounded-xl object-cover sm:block" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold text-white sm:text-2xl lg:text-3xl">{asset.title}</h1>
          {year && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-800/90 px-2.5 py-1 font-semibold text-zinc-200 shadow-sm">
                <Calendar className="h-3.5 w-3.5 text-violet-400" />
                {year}
              </span>
            </div>
          )}
          {overview && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300">{overview}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <BookmarkButton mediaSlug={mediaSlug} />
            <WishlistButton mediaSlug={mediaSlug} />
            <ShareButton title={asset.title} />
          </div>
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 p-3 text-xs text-zinc-400">
        <Film className="h-4 w-4 text-violet-500" />
        Les lecteurs proviennent de FSTREAMTV et de ses fournisseurs de lecture.
      </p>
      <Reviews mediaSlug={mediaSlug} />
    </div>
  );
}