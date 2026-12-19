import { prisma } from "@/lib/prisma";
import { bulkUpsertProviderAssets, type BulkProviderAsset } from "../bulk-upsert";
import { reclassifyProviderAssets } from "../reclass";
import { fetchFicheMeta, fetchPartnerCatalogPageForImport, PARTNER_PROVIDER } from "./partner.client";
import { scanCatalogPages } from "./catalog-pagination";
import { createPartnerCatalogTitleGuard } from "./catalog-title-dedupe";
import { rethrowPartnerCatalogImportFailure } from "./catalog-import-errors";
import { findSeriesEntriesMislistedAsMovies } from "./partner-content-type";
import type { PartnerItem } from "./partner.types";

const MAX_PAGES_PER_SECTION = 3500;
const DEFAULT_PAGE_DELAY_MS = 200;

export interface PartnerCatalogImportOptions {
  dryRun?: boolean;
  delayMs?: number;
  maxPagesPerSection?: number;
}

export interface PartnerCatalogImportReport {
  provider: string;
  dryRun: boolean;
  pagesFetched: number;
  filmPages: number;
  seriesPages: number;
  animationPages: number;
  fetchedMovies: number;
  fetchedSeries: number;
  fetchedAnimes: number;
  skippedDuplicates: number;
  upserted: number;
  durationMs: number;
}

function toAsset(
  item: PartnerItem,
  contentType: "MOVIE" | "SERIES" | "ANIME",
  sourceType: "movie" | "tv",
  trendingRank: number,
): BulkProviderAsset {
  return {
    provider: PARTNER_PROVIDER,
    externalId: item.externalId,
    contentType,
    title: item.title,
    posterUrl: item.posterUrl,
    totalEpisodes: item.totalEpisodes,
    sourceType,
    categorySlug: contentType === "ANIME" ? "animation" : null,
    trendingRank,
  };
}

function isValidItem(item: PartnerItem): boolean {
  return /^\d{1,10}$/.test(item.externalId) && item.title.trim().length > 0;
}

/** Importe le catalogue complet page par page, sans supprimer les données existantes. */
export async function importAllPartnerCatalog(
  options: PartnerCatalogImportOptions = {},
): Promise<PartnerCatalogImportReport> {
  const startedAt = Date.now();
  const dryRun = options.dryRun ?? false;
  const maxPagesPerSection = options.maxPagesPerSection ?? MAX_PAGES_PER_SECTION;
  const delayMs = options.delayMs ?? DEFAULT_PAGE_DELAY_MS;
  const report: PartnerCatalogImportReport = {
    provider: PARTNER_PROVIDER,
    dryRun,
    pagesFetched: 0,
    filmPages: 0,
    seriesPages: 0,
    animationPages: 0,
    fetchedMovies: 0,
    fetchedSeries: 0,
    fetchedAnimes: 0,
    skippedDuplicates: 0,
    upserted: 0,
    durationMs: 0,
  };

  let existingAssets;
  try {
    existingAssets = await prisma.providerAsset.findMany({
      where: { provider: PARTNER_PROVIDER },
      select: { externalId: true, title: true, contentType: true },
    });
  } catch (error) {
    throw new Error(
      `Impossible de lire PostgreSQL avant le crawl du catalogue. Aucune page n'a été récupérée et aucun actif n'a été écrit. Vérifiez DATABASE_URL, l'état de Neon et la connexion réseau. Cause : ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  const shouldImportTitle = createPartnerCatalogTitleGuard(existingAssets);

  let run: { id: string } | null = null;
  if (!dryRun) {
    try {
      run = await prisma.providerSyncRun.create({
        data: { provider: PARTNER_PROVIDER, status: "RUNNING" },
        select: { id: true },
      });
    } catch (error) {
      throw new Error(
        `Impossible de créer le suivi PostgreSQL avant le crawl du catalogue. Aucune page n'a été récupérée et aucun actif n'a été écrit. Vérifiez DATABASE_URL, l'état de Neon et la connexion réseau. Cause : ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  try {
    const animationScan = await scanCatalogPages(
      (page) => fetchPartnerCatalogPageForImport("animation", page),
      {
        maxPages: maxPagesPerSection,
        delayMs,
        onPage: () => {
          report.animationPages++;
          report.pagesFetched++;
        },
      },
    );
    const animationIds = new Set(animationScan.items.map((item) => item.externalId));

    const movieIds = new Set<string>();
    const seenMovieIds = new Set<string>();
    let trendingRank = 1;
    const movieScan = await scanCatalogPages(
      (page) => fetchPartnerCatalogPageForImport("films", page),
      {
        maxPages: maxPagesPerSection,
        delayMs,
        onPage: async (_page, items) => {
          report.filmPages++;
          report.pagesFetched++;
          const assets: BulkProviderAsset[] = [];
          for (const item of items) {
            if (!isValidItem(item) || seenMovieIds.has(item.externalId)) continue;
            if (!shouldImportTitle({ ...item, contentType: "MOVIE" })) {
              report.skippedDuplicates++;
              continue;
            }
            seenMovieIds.add(item.externalId);
            movieIds.add(item.externalId);
            assets.push(toAsset(item, "MOVIE", "movie", trendingRank++));
          }
          report.fetchedMovies += assets.length;
          if (!dryRun && assets.length > 0) {
            report.upserted += await bulkUpsertProviderAssets(assets);
          } else {
            report.upserted += assets.length;
          }
        },
      },
    );
    if (movieScan.items.length === 0 || movieIds.size === 0) {
      throw new Error("Aucun film n'a été lu; import annulé pour éviter un faux succès.");
    }

    const seenSeriesIds = new Set<string>();
    const seriesScan = await scanCatalogPages(
      (page) => fetchPartnerCatalogPageForImport("series", page),
      {
        maxPages: maxPagesPerSection,
        delayMs,
        onPage: async (_page, items) => {
          report.seriesPages++;
          report.pagesFetched++;
          const mislistedMovieIds = await findSeriesEntriesMislistedAsMovies(
            items,
            async (externalId) => (await fetchFicheMeta(externalId)).contentTypeHint,
          );
          const assets: BulkProviderAsset[] = [];
          for (const item of items) {
            if (!isValidItem(item) || movieIds.has(item.externalId) || seenSeriesIds.has(item.externalId)) {
              continue;
            }
            const isMislistedMovie = mislistedMovieIds.has(item.externalId);
            const isAnime = animationIds.has(item.externalId);
            const contentType = isMislistedMovie ? "MOVIE" : isAnime ? "ANIME" : "SERIES";
            if (!shouldImportTitle({ ...item, contentType }, { allowTypeChange: isMislistedMovie })) {
              report.skippedDuplicates++;
              continue;
            }
            seenSeriesIds.add(item.externalId);
            if (isMislistedMovie) {
              movieIds.add(item.externalId);
              report.fetchedMovies++;
            } else if (isAnime) report.fetchedAnimes++;
            else report.fetchedSeries++;
            assets.push(toAsset(item, contentType, contentType === "MOVIE" ? "movie" : "tv", trendingRank++));
          }
          const correctedIds = assets
            .filter((asset) => mislistedMovieIds.has(asset.externalId))
            .map((asset) => asset.externalId);
          if (!dryRun && correctedIds.length > 0) {
            for (const from of ["SERIES", "ANIME"] as const) {
              await reclassifyProviderAssets(
                PARTNER_PROVIDER,
                correctedIds,
                from,
                "MOVIE",
                { categorySlug: null, sourceType: "movie", duplicateStrategy: "hide" },
              );
            }
          }
          if (!dryRun && assets.length > 0) {
            report.upserted += await bulkUpsertProviderAssets(assets);
          } else {
            report.upserted += assets.length;
          }
        },
      },
    );
    if (seriesScan.items.length === 0 || seenSeriesIds.size === 0) {
      throw new Error("Aucune série n'a été lue; import annulé pour éviter un faux succès.");
    }

  } catch (error) {
    report.durationMs = Date.now() - startedAt;
    if (run) {
      await rethrowPartnerCatalogImportFailure(
        error,
        async () => {
          await prisma.providerSyncRun.update({
            where: { id: run.id },
            data: {
              status: report.upserted > 0 ? "PARTIAL" : "FAILED",
              pagesFetched: report.pagesFetched,
              assetsUpserted: report.upserted,
              assetsPruned: 0,
              error: (error instanceof Error ? error.message : "Erreur d'import inconnue").slice(0, 1000),
              finishedAt: new Date(),
            },
          });
        },
        run.id,
        report.upserted,
      );
    }
    throw error;
  }

  report.durationMs = Date.now() - startedAt;
  if (run) {
    try {
      await prisma.providerSyncRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCESS",
          pagesFetched: report.pagesFetched,
          assetsUpserted: report.upserted,
          assetsPruned: 0,
          finishedAt: new Date(),
        },
      });
    } catch (error) {
      throw new Error(
        `L'import a traité ${report.upserted} fiches, mais PostgreSQL n'a pas pu enregistrer le statut SUCCESS du suivi ${run.id} : ${error instanceof Error ? error.message : String(error)}. Les écritures déjà effectuées sont conservées et l'import peut être relancé sans créer de doublons.`,
        { cause: error },
      );
    }
  }
  return report;
}