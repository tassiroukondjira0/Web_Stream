import { prisma } from "@/lib/prisma";
import { bulkUpsertProviderAssets, type BulkProviderAsset } from "../bulk-upsert";
import type { PartnerItem } from "../partner/partner.types";
import { FSTREAMTV_PROVIDER, fetchFstreamTvCatalogPage } from "./fstreamtv.client";

const DEFAULT_PAGES = 5;
const MAX_PAGES = 1500;
const DEFAULT_PAGE_DELAY_MS = 200;
const DEFAULT_MAX_RETRIES = 3;
const MAX_RETRIES = 5;
const MAX_RETRY_DELAY_MS = 5_000;

export interface FStreamTvSyncOptions {
  filmPages?: number;
  seriesPages?: number;
  dryRun?: boolean;
  delayMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

export interface FStreamTvSyncReport {
  provider: string;
  filmPages: number;
  seriesPages: number;
  pagesFetched: number;
  dryRun: boolean;
  fetchedMovies: number;
  fetchedSeries: number;
  upserted: number;
  durationMs: number;
}

export interface FStreamTvSyncDependencies {
  fetchPage: (kind: "film" | "serie", page: number) => Promise<PartnerItem[] | null>;
  createRun: () => Promise<string>;
  finishRun: (
    id: string,
    data: {
      status: "SUCCESS" | "PARTIAL" | "FAILED";
      pagesFetched: number;
      assetsUpserted: number;
      error: string | null;
    },
  ) => Promise<void>;
  upsert: (assets: BulkProviderAsset[]) => Promise<number>;
  sleep?: (milliseconds: number) => Promise<void>;
}

function pageCount(value: number | undefined): number {
  if (value === undefined) return DEFAULT_PAGES;
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_PAGES, Math.max(0, Math.floor(value)));
}

function validItems(items: readonly PartnerItem[]): PartnerItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!/^\d{1,10}$/.test(item.externalId) || !item.title.trim() || seen.has(item.externalId)) return false;
    seen.add(item.externalId);
    return true;
  });
}

async function fetchPages(
  kind: "film" | "serie",
  pages: number,
  fetchPage: FStreamTvSyncDependencies["fetchPage"],
  delayMs: number,
  maxRetries: number,
  retryDelayMs: number,
  sleep: (milliseconds: number) => Promise<void>,
): Promise<{ items: PartnerItem[]; pagesFetched: number }> {
  const items: PartnerItem[] = [];
  let pagesFetched = 0;

  for (let page = 1; page <= pages; page++) {
    let pageItems: PartnerItem[] | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        pageItems = await fetchPage(kind, page);
        if (pageItems === null) {
          throw new Error(`Page ${page} du catalogue FSTREAMTV (${kind}) invalide.`);
        }
        break;
      } catch (error) {
        if (attempt === maxRetries || !isTransientPageError(error)) {
          throw new Error(
            `Impossible de récupérer la page ${page} du catalogue FSTREAMTV (${kind}) : ${safeErrorMessage(error)}`,
            { cause: error },
          );
        }
        const waitMs = Math.min(retryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
        if (waitMs > 0) await sleep(waitMs);
      }
    }

    if (pageItems === null) {
      throw new Error(`Impossible de récupérer la page ${page} du catalogue FSTREAMTV (${kind}).`);
    }
    pagesFetched++;
    if (pageItems.length === 0) break;
    items.push(...pageItems);

    if (page < pages && delayMs > 0) await sleep(delayMs);
  }

  return { items: validItems(items), pagesFetched };
}

function isTransientPageError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = message.match(/\bHTTP\s+(\d{3})\b/i)?.[1];
  if (status) return [408, 425, 429, 500, 502, 503, 504].includes(Number(status));
  return /\b(?:ABORT_ERR|ETIMEDOUT|ECONNRESET|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH)\b/i.test(message);
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function toAssets(
  items: PartnerItem[],
  contentType: "MOVIE" | "SERIES",
  sourceType: "movie" | "tv",
  rankOffset: number,
): BulkProviderAsset[] {
  return items.map((item, index) => {
    const yearMatch = item.title.match(/\b((?:19|20)\d{2})\b/);
    return {
      provider: FSTREAMTV_PROVIDER,
      externalId: item.externalId,
      contentType,
      title: item.title.trim(),
      releaseYear: yearMatch ? Number.parseInt(yearMatch[1], 10) : null,
      posterUrl: item.posterUrl,
      totalEpisodes: item.totalEpisodes,
      sourceType,
      language: item.version,
      hasSources: false,
      trendingRank: rankOffset + index + 1,
    };
  });
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "Échec de synchronisation.";
  return error.message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[DATABASE_URL]")
    .slice(0, 1000);
}

const defaultDependencies: FStreamTvSyncDependencies = {
  fetchPage: fetchFstreamTvCatalogPage,
  async createRun() {
    const run = await prisma.providerSyncRun.create({
      data: { provider: FSTREAMTV_PROVIDER, status: "RUNNING" },
      select: { id: true },
    });
    return run.id;
  },
  async finishRun(id, data) {
    await prisma.providerSyncRun.update({
      where: { id },
      data: {
        status: data.status,
        pagesFetched: data.pagesFetched,
        assetsUpserted: data.assetsUpserted,
        assetsPruned: 0,
        error: data.error,
        finishedAt: new Date(),
      },
    });
  },
  upsert: bulkUpsertProviderAssets,
};

/** Importe le catalogue FSTREAMTV par lots sans purger les fiches existantes. */
export async function syncFStreamTvCatalog(
  options: FStreamTvSyncOptions = {},
  dependencies: FStreamTvSyncDependencies = defaultDependencies,
): Promise<FStreamTvSyncReport> {
  const startedAt = Date.now();
  const filmPages = pageCount(options.filmPages);
  const seriesPages = pageCount(options.seriesPages);
  const dryRun = options.dryRun ?? false;
  const delayMs = options.delayMs ?? DEFAULT_PAGE_DELAY_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? 500;
  if (filmPages + seriesPages === 0) {
    throw new Error("Au moins une page de films ou de séries doit être demandée.");
  }
  if (!Number.isSafeInteger(delayMs) || delayMs < 0 || delayMs > 10_000) {
    throw new Error("Le délai entre les pages doit être compris entre 0 et 10000 ms.");
  }
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0 || maxRetries > MAX_RETRIES) {
    throw new Error(`Le nombre de reprises doit être compris entre 0 et ${MAX_RETRIES}.`);
  }
  if (!Number.isSafeInteger(retryDelayMs) || retryDelayMs < 0 || retryDelayMs > 10_000) {
    throw new Error("Le délai de reprise doit être compris entre 0 et 10000 ms.");
  }
  const report: FStreamTvSyncReport = {
    provider: FSTREAMTV_PROVIDER,
    filmPages,
    seriesPages,
    pagesFetched: 0,
    dryRun,
    fetchedMovies: 0,
    fetchedSeries: 0,
    upserted: 0,
    durationMs: 0,
  };

  let runId: string | null = null;
  if (!dryRun) runId = await dependencies.createRun();

  try {
    const wait = dependencies.sleep ?? sleep;
    const movieResult = await fetchPages(
      "film",
      filmPages,
      dependencies.fetchPage,
      delayMs,
      maxRetries,
      retryDelayMs,
      wait,
    );
    const seriesResult = await fetchPages(
      "serie",
      seriesPages,
      dependencies.fetchPage,
      delayMs,
      maxRetries,
      retryDelayMs,
      wait,
    );
    report.pagesFetched = movieResult.pagesFetched + seriesResult.pagesFetched;

    if (filmPages > 0 && movieResult.items.length === 0) {
      throw new Error("Aucun film FSTREAMTV valide reçu; aucune fiche n'a été écrite.");
    }
    if (seriesPages > 0 && seriesResult.items.length === 0) {
      throw new Error("Aucune série FSTREAMTV valide reçue; aucune fiche n'a été écrite.");
    }

    const movieIds = new Set(movieResult.items.map((item) => item.externalId));
    const uniqueSeries = seriesResult.items.filter((item) => !movieIds.has(item.externalId));
    const assets = [
      ...toAssets(movieResult.items, "MOVIE", "movie", 0),
      ...toAssets(uniqueSeries, "SERIES", "tv", movieResult.items.length),
    ];
    report.fetchedMovies = movieResult.items.length;
    report.fetchedSeries = uniqueSeries.length;

    if (!dryRun && assets.length > 0) {
      for (let offset = 0; offset < assets.length; offset += 200) {
        report.upserted += await dependencies.upsert(assets.slice(offset, offset + 200));
      }
    } else {
      report.upserted = assets.length;
    }

    if (runId) {
      await dependencies.finishRun(runId, {
        status: "SUCCESS",
        pagesFetched: report.pagesFetched,
        assetsUpserted: report.upserted,
        error: null,
      });
    }
    report.durationMs = Date.now() - startedAt;
    return report;
  } catch (error) {
    report.durationMs = Date.now() - startedAt;
    if (runId) {
      await dependencies.finishRun(runId, {
        status: report.upserted > 0 ? "PARTIAL" : "FAILED",
        pagesFetched: report.pagesFetched,
        assetsUpserted: report.upserted,
        error: safeErrorMessage(error),
      }).catch(() => undefined);
    }
    throw error;
  }
}