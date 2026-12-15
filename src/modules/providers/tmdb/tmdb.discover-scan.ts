import { fetchTmdbDiscover, type TmdbMovie, type TmdbPopularResponse } from "@/lib/tmdb";

export const TMDB_DISCOVER_MAX_PAGES = 500;

export interface TmdbDateRange {
  startDate: string;
  endDate: string;
}

export type TmdbDiscoverPageFetcher = (
  kind: "movie" | "tv",
  range: TmdbDateRange,
  page: number,
) => Promise<TmdbPopularResponse>;

export interface TmdbDiscoverScanOptions {
  delayMs?: number;
  concurrency?: number;
  maxPagesPerRange?: number;
  fetchPage?: TmdbDiscoverPageFetcher;
  onPage?: (range: TmdbDateRange, page: number) => void;
  onSplit?: (parent: TmdbDateRange, children: [TmdbDateRange, TmdbDateRange]) => Promise<void> | void;
  onRange?: (range: TmdbDateRange, items: TmdbMovie[]) => Promise<void> | void;
  shouldStop?: () => boolean;
}

export interface TmdbDiscoverScanReport {
  pagesFetched: number;
  rangesScanned: number;
  itemsFetched: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseIsoDate(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Date TMDB invalide : ${value} (format attendu : AAAA-MM-JJ).`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`Date TMDB invalide : ${value}.`);
  }
  return timestamp;
}

export function validateTmdbDateRange(range: TmdbDateRange): { start: number; end: number } {
  const start = parseIsoDate(range.startDate);
  const end = parseIsoDate(range.endDate);
  if (start > end) {
    throw new Error("La date de début TMDB doit être antérieure ou égale à la date de fin.");
  }
  return { start, end };
}

export function splitTmdbDateRange(range: TmdbDateRange): [TmdbDateRange, TmdbDateRange] {
  const { start, end } = validateTmdbDateRange(range);
  if (start === end) throw new Error("Une plage d'une seule journée ne peut pas être découpée davantage.");

  const middle = start + Math.floor((end - start) / (2 * DAY_MS)) * DAY_MS;
  const leftEnd = new Date(middle).toISOString().slice(0, 10);
  const rightStart = new Date(middle + DAY_MS).toISOString().slice(0, 10);
  return [
    { startDate: range.startDate, endDate: leftEnd },
    { startDate: rightStart, endDate: range.endDate },
  ];
}

function defaultFetcher(
  kind: "movie" | "tv",
  range: TmdbDateRange,
  page: number,
): Promise<TmdbPopularResponse> {
  const dateField = kind === "movie" ? "primary_release_date" : "first_air_date";
  return fetchTmdbDiscover(
    `/discover/${kind}`,
    {
      [`${dateField}.gte`]: range.startDate,
      [`${dateField}.lte`]: range.endDate,
      include_adult: "false",
      sort_by: `${dateField}.asc`,
    },
    page,
  );
}

/**
 * Parcourt une période Discover, en la subdivisant si TMDB atteint sa limite
 * de 500 pages. Les plages terminales sont transmises au fur et à mesure pour
 * permettre l'import sans garder tout le catalogue en mémoire.
 */
export async function scanTmdbDiscoverRange(
  kind: "movie" | "tv",
  range: TmdbDateRange,
  options: TmdbDiscoverScanOptions = {},
): Promise<TmdbDiscoverScanReport> {
  validateTmdbDateRange(range);
  const delayMs = options.delayMs ?? 250;
  const concurrency = options.concurrency ?? 4;
  const maxPagesPerRange = options.maxPagesPerRange ?? TMDB_DISCOVER_MAX_PAGES;
  if (!Number.isInteger(delayMs) || delayMs < 0) throw new Error("Le délai TMDB doit être un entier positif.");
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new Error("La concurrence TMDB doit être comprise entre 1 et 8.");
  }
  if (
    !Number.isInteger(maxPagesPerRange) ||
    maxPagesPerRange < 1 ||
    maxPagesPerRange > TMDB_DISCOVER_MAX_PAGES
  ) {
    throw new Error(`La limite par plage doit être comprise entre 1 et ${TMDB_DISCOVER_MAX_PAGES} pages.`);
  }

  const fetchPage = options.fetchPage ?? defaultFetcher;
  const report: TmdbDiscoverScanReport = { pagesFetched: 0, rangesScanned: 0, itemsFetched: 0 };
  let nextRequestAt = 0;

  const request = async (window: TmdbDateRange, page: number): Promise<TmdbPopularResponse> => {
    if (delayMs > 0) {
      const requestAt = Math.max(Date.now(), nextRequestAt);
      nextRequestAt = requestAt + delayMs;
      const waitMs = requestAt - Date.now();
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    const response = await fetchPage(kind, window, page);
    report.pagesFetched++;
    options.onPage?.(window, page);
    if (!Number.isInteger(response.total_pages) || response.total_pages < 0) {
      throw new Error(`TMDB a renvoyé un nombre de pages invalide pour ${window.startDate}–${window.endDate}.`);
    }
    return response;
  };

  const scanWindow = async (window: TmdbDateRange): Promise<void> => {
    if (options.shouldStop?.()) return;
    const firstPage = await request(window, 1);
    const reportedPages = Math.max(1, firstPage.total_pages);
    if (reportedPages >= maxPagesPerRange) {
      const { start, end } = validateTmdbDateRange(window);
      if (start === end) {
        throw new Error(
          `TMDB a atteint la limite de ${maxPagesPerRange} pages pour ${kind} le ${window.startDate}; ` +
            "l'exhaustivité ne peut pas être garantie pour cette journée.",
        );
      }
      const [left, right] = splitTmdbDateRange(window);
      await options.onSplit?.(window, [left, right]);
      await scanWindow(left);
      if (options.shouldStop?.()) return;
      await scanWindow(right);
      return;
    }

    const pages = new Array<TmdbMovie[]>(reportedPages);
    pages[0] = firstPage.results ?? [];
    let nextPage = 2;
    let fetchError: unknown;
    const worker = async (): Promise<void> => {
      while (fetchError === undefined) {
        const page = nextPage++;
        if (page > reportedPages) return;
        try {
          const response = await request(window, page);
          if (response.total_pages >= maxPagesPerRange) {
            throw new Error(
              `Le nombre de pages TMDB a changé pendant le parcours de ${window.startDate}–${window.endDate}; relancez l'import.`,
            );
          }
          pages[page - 1] = response.results ?? [];
        } catch (error) {
          fetchError = error;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, reportedPages - 1) }, worker));
    if (fetchError !== undefined) throw fetchError;

    const items = pages.flat();
    await options.onRange?.(window, items);
    report.rangesScanned++;
    report.itemsFetched += items.length;
  };

  await scanWindow(range);
  return report;
}