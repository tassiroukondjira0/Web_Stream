import https from "node:https";
import { isIP } from "node:net";
import { filterPlayableSources } from "@/lib/embed-health";
import { isExternalEmbedHost } from "@/lib/embed-ext";
import { resolvePublicAddresses } from "@/lib/outbound-network";
import { normalizeTitleKey } from "@/lib/title-key";
import { providerSources, type PlayerSource } from "@/lib/player-sources";
import { isVidzyEmbedUrl, normalizeFrenchStreamVidzyUrl } from "@/lib/vidzy-domains";
import { seasonNumberFromTitle } from "@/lib/episode-list";
import type { PartnerStream } from "../partner/partner.types";

export const FSTREAMTV_ORIGIN = "https://www.french-streaming.tv";
export const FSTREAMTV_HOSTS = new Set(["www.french-streaming.tv", "french-streaming.tv"]);
const REQUEST_TIMEOUT_MS = 4_000;
const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_CANDIDATES = 3;
const CACHE_TTL_MS = 2 * 60_000;

export interface FstreamTvFallbackCandidate {
  externalId: string;
  title: string;
  path: string;
  kind: "film" | "serie";
}

export interface FstreamTvFallbackInput {
  externalId?: string;
  title: string;
  contentType: "MOVIE" | "SERIES" | "ANIME";
  year: number | null;
  season?: number;
}

export interface FstreamTvFallbackDependencies {
  search: (title: string, kind: "film" | "serie") => Promise<FstreamTvFallbackCandidate[]>;
  fetchPage: (path: string) => Promise<string | null>;
  checkSource?: (url: string, source: PlayerSource) => Promise<boolean>;
}

const resultCache = new Map<string, { expiresAt: number; sources: PlayerSource[] }>();
const inFlight = new Map<string, Promise<PlayerSource[]>>();

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, code: string) => decodeCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => decodeCodePoint(Number.parseInt(code, 16)));
}

function decodeCodePoint(code: number): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : "";
}

function textContent(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function safeEmbedUrl(raw: string): string | null {
  let value = decodeHtml(raw).trim();
  value = normalizeFrenchStreamVidzyUrl(value) ?? value;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443") ||
      (!isExternalEmbedHost(url.href) && !isVidzyEmbedUrl(url.href))
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function safeCandidatePath(value: string, kind: "film" | "serie"): string | null {
  try {
    const url = new URL(value, FSTREAMTV_ORIGIN);
    if (
      url.protocol !== "https:" ||
      !FSTREAMTV_HOSTS.has(url.hostname.toLowerCase()) ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443") ||
      !new RegExp(`^/${kind}/\\d{1,10}-[^/]+\\.html$`, "i").test(url.pathname)
    ) {
      return null;
    }
    return url.pathname;
  } catch {
    return null;
  }
}

export function parseFstreamTvSearchResults(
  html: string,
  kind: "film" | "serie",
): FstreamTvFallbackCandidate[] {
  const candidates: FstreamTvFallbackCandidate[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<div\b(?=[^>]*\bclass=["'][^"']*\bshort(?=[\s"'])[^"']*["'])[^>]*>/gi).slice(1);

  for (const block of blocks) {
    const hrefMatch = block.match(/href\s*=\s*(["'])(.*?)\1/i);
    if (!hrefMatch) continue;
    const path = safeCandidatePath(hrefMatch[2], kind);
    if (!path) continue;
    const idMatch = path.match(new RegExp(`^/${kind}/(\\d+)-`));
    if (!idMatch || seen.has(idMatch[1])) continue;

    const titleMatch = block.match(/<div\b[^>]*class=["'][^"']*\bshort-title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const imageAlt = block.match(/<img\b[^>]*\balt=["']([^"']+)["']/i)?.[1];
    const slugTitle = path.match(new RegExp(`^/${kind}/\\d+-(.+)\\.html$`, "i"))?.[1]
      ?.replace(/[-_]+/g, " ");
    const title = textContent(titleMatch?.[1] ?? imageAlt ?? slugTitle ?? "");
    if (!title) continue;

    seen.add(idMatch[1]);
    candidates.push({ externalId: idMatch[1], title, path, kind });
  }

  return candidates;
}

export function parseFstreamTvMovieStreams(html: string, defaultLang = "vf"): PartnerStream[] {
  const streams: PartnerStream[] = [];
  const seen = new Set<string>();
  const optionPattern = /<div\b[^>]*class=["'][^"']*\bplayer-option\b[^"']*["'][^>]*>([\s\S]*?)(?=<div\b[^>]*class=["'][^"']*\bplayer-option\b|<div\b[^>]*class=["'][^"']*\bfctrl\b|$)/gi;
  let match: RegExpExecArray | null;

  while ((match = optionPattern.exec(html)) !== null) {
    const openingTag = match[0].slice(0, match[0].indexOf(">") + 1);
    const block = match[1];
    const defaultUrl = openingTag.match(/\bdata-url-default=["']([^"']+)["']/i)?.[1];
    const defaultVersion = openingTag.match(/\bdata-version-default=["']([^"']+)["']/i)?.[1];
    if (defaultUrl) addMovieStream(streams, seen, defaultUrl, defaultVersion ?? defaultLang);

    const versionPattern = /<[^>]*\bdata-url=["'][^"']+["'][^>]*>/gi;
    let version: RegExpExecArray | null;
    while ((version = versionPattern.exec(block)) !== null) {
      const tag = version[0];
      const url = tag.match(/\bdata-url=["']([^"']+)["']/i)?.[1];
      const lang = tag.match(/\bdata-version=["']([^"']+)["']/i)?.[1] ?? defaultLang;
      if (url) addMovieStream(streams, seen, url, lang);
    }
  }

  if (streams.length === 0) {
    const iframePattern = /<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
    let iframe: RegExpExecArray | null;
    while ((iframe = iframePattern.exec(html)) !== null) {
      addMovieStream(streams, seen, iframe[1], defaultLang);
    }
  }

  return streams;
}

function addMovieStream(
  streams: PartnerStream[],
  seen: Set<string>,
  rawUrl: string,
  lang: string,
): void {
  const url = safeEmbedUrl(rawUrl);
  if (!url || seen.has(url)) return;
  seen.add(url);
  streams.push({ lang: normalizeLang(lang), episode: 1, host: hostSlug(url), url });
}

export function parseFstreamTvSeriesStreams(html: string): PartnerStream[] {
  const streams: PartnerStream[] = [];
  const seen = new Set<string>();
  const blocks = html.matchAll(
    /<div\b[^>]*\bid=["']episode(\d+)["'][^>]*>([\s\S]*?)(?=<div\b[^>]*\bid=["']episode\d+["'][^>]*>|$)/gi,
  );

  for (const blockMatch of blocks) {
    const episode = Number.parseInt(blockMatch[1], 10);
    if (!Number.isSafeInteger(episode) || episode <= 0) continue;
    const block = blockMatch[2];
    const lang = normalizeLang(block.match(/\ben\s+(VF\+VOSTFR|VOSTFR|VF|VO\b)/i)?.[1] ?? "vf");
    const linkPattern = /<a\b[^>]*\bdata-href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let link: RegExpExecArray | null;
    while ((link = linkPattern.exec(block)) !== null) {
      const url = safeEmbedUrl(link[1]);
      if (!url || seen.has(`${episode}|${lang}|${url}`)) continue;
      seen.add(`${episode}|${lang}|${url}`);
      streams.push({ lang, episode, host: textContent(link[2]) || hostSlug(url), url });
    }
  }

  return streams;
}

export function normalizeLang(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized.includes("vostfr")) return "vostfr";
  if (normalized.includes("vf") || normalized.includes("french")) return "vf";
  if (normalized.includes("vo")) return "vo";
  return "vf";
}

function hostSlug(url: string): string {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./i, "");
    return hostname.split(".")[0] || hostname;
  } catch {
    return "fstreamtv";
  }
}

function extractYear(title: string): number | null {
  const match = title.match(/\b((?:19|20)\d{2})\b/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function candidateMatches(input: FstreamTvFallbackInput, candidate: FstreamTvFallbackCandidate): boolean {
  const expectedKind = input.contentType === "MOVIE" ? "film" : "serie";
  if (candidate.kind !== expectedKind) return false;
  if (input.externalId && candidate.externalId !== input.externalId) return false;
  if (normalizeTitleKey(candidate.title) !== normalizeTitleKey(input.title)) return false;
  if (input.year !== null) {
    const candidateYear = extractYear(candidate.title);
    if (candidateYear !== null && candidateYear !== input.year) return false;
  }
  if (candidate.kind === "serie") {
    const candidateSeason = seasonNumberFromTitle(candidate.title);
    if (candidateSeason !== null && candidateSeason !== (input.season ?? 1)) return false;
  }
  return safeCandidatePath(candidate.path, candidate.kind) !== null;
}

function hasExplicitNoFstreamTvResults(html: string): boolean {
  return /aucun(?:e)?\s+(?:résultat|resultat|film|série|serie|titre|contenu)|no\s+(?:results|matches)/i.test(html);
}

function hasKnownFstreamTvPlayerMarkup(html: string, kind: "film" | "serie"): boolean {
  return kind === "film"
    ? /\bplayer-option\b|<iframe\b/i.test(html)
    : /\bid=["']episode\d+["']/i.test(html);
}

export async function fetchFstreamTvText(
  path: string,
  searchBody?: URLSearchParams,
  throwOnFailure = false,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<string | null> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000) {
    if (throwOnFailure) throw new Error("Délai de requête FSTREAMTV invalide.");
    return null;
  }
  let current: URL;
  try {
    current = new URL(path, FSTREAMTV_ORIGIN);
  } catch {
    if (throwOnFailure) throw new Error("URL de requête FSTREAMTV invalide.");
    return null;
  }

  if (!FSTREAMTV_HOSTS.has(current.hostname.toLowerCase()) || current.protocol !== "https:") {
    if (throwOnFailure) throw new Error("Destination FSTREAMTV non autorisée.");
    return null;
  }
  let method = searchBody ? "POST" : "GET";
  let body: URLSearchParams | undefined = searchBody;

  for (let redirectCount = 0; redirectCount <= 2; redirectCount++) {
    try {
      if (
        current.protocol !== "https:" ||
        (current.port !== "" && current.port !== "443") ||
        current.username ||
        current.password ||
        !FSTREAMTV_HOSTS.has(current.hostname.toLowerCase())
      ) {
        if (throwOnFailure) throw new Error("Destination FSTREAMTV non autorisée.");
        return null;
      }
      const addresses = await resolvePublicAddresses(current.hostname);
      if (addresses.length === 0) {
        if (throwOnFailure) throw new Error("Résolution DNS FSTREAMTV impossible ou non publique.");
        return null;
      }
      const pinnedAddress = addresses.find((address) => isIP(address) === 4) ?? addresses[0];
      const payload = body?.toString();
      const requestDiagnostics: { failureCode?: string } = {};
      let responseTooLarge = false;
      const result = await new Promise<{ status: number; location?: string; text: string } | null>((resolve) => {
        const chunks: Buffer[] = [];
        let total = 0;
        let settled = false;
        const finish = (value: { status: number; location?: string; text: string } | null) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        const req = https.request(current, {
          method,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
            "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
            Referer: `${FSTREAMTV_ORIGIN}/`,
            ...(payload
              ? {
                  "Content-Type": "application/x-www-form-urlencoded",
                  "Content-Length": String(Buffer.byteLength(payload)),
                }
              : {}),
          },
          lookup: ((_hostname: string, options: { all?: boolean } | unknown, callback: (
            error: NodeJS.ErrnoException | null,
            address: string | Array<{ address: string; family: number }>,
            family?: number,
          ) => void) => {
            const family = isIP(pinnedAddress);
            if (options && typeof options === "object" && (options as { all?: boolean }).all) {
              callback(null, [{ address: pinnedAddress, family }]);
            } else {
              callback(null, pinnedAddress, family);
            }
          }) as never,
          servername: current.hostname,
          timeout: timeoutMs,
          signal: AbortSignal.timeout(timeoutMs),
        }, (response) => {
          const status = response.statusCode ?? 0;
          const location = response.headers.location;
          if (status >= 300 && status < 400) {
            response.resume();
            response.on("end", () => finish({ status, location, text: "" }));
            return;
          }

          const contentLength = Number(response.headers["content-length"]);
          if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
            responseTooLarge = true;
            req.destroy();
            finish(null);
            return;
          }
          response.on("data", (chunk: Buffer) => {
            total += chunk.byteLength;
            if (total > MAX_RESPONSE_BYTES) {
              responseTooLarge = true;
              req.destroy();
              finish(null);
              return;
            }
            chunks.push(chunk);
          });
          response.on("end", () => finish({
            status,
            location,
            text: Buffer.concat(chunks).toString("utf8"),
          }));
        });
        req.on("timeout", () => {
          const error = Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
          req.destroy(error);
        });
        req.on("error", (error: NodeJS.ErrnoException) => {
          requestDiagnostics.failureCode = error.code ?? "REQUEST_ERROR";
          finish(null);
        });
        if (payload) req.write(payload);
        req.end();
      });

      if (!result) {
        if (throwOnFailure) {
          const reason = responseTooLarge
            ? "réponse trop volumineuse"
            : requestDiagnostics.failureCode ?? "connexion échouée";
          throw new Error(`Requête FSTREAMTV impossible (${reason}).`);
        }
        return null;
      }
      if (result.status >= 300 && result.status < 400) {
        if (!result.location || redirectCount === 2) {
          if (throwOnFailure) throw new Error("Redirection FSTREAMTV invalide ou trop longue.");
          return null;
        }
        const next = new URL(result.location, current);
        if (!FSTREAMTV_HOSTS.has(next.hostname.toLowerCase()) || next.protocol !== "https:") {
          if (throwOnFailure) throw new Error("Redirection FSTREAMTV vers une destination interdite.");
          return null;
        }
        if (result.status === 303 || ((result.status === 301 || result.status === 302) && method === "POST")) {
          method = "GET";
          body = undefined;
        }
        current = next;
        continue;
      }

      if (result.status < 200 || result.status >= 300) {
        if (throwOnFailure) throw new Error(`FSTREAMTV a répondu HTTP ${result.status}.`);
        return null;
      }
      return result.text;
    } catch (error) {
      if (throwOnFailure && error instanceof Error) throw error;
      if (throwOnFailure) throw new Error("Erreur de transport FSTREAMTV.");
      return null;
    }
  }

  return null;
}

const defaultDependencies: FstreamTvFallbackDependencies = {
  async search(title, kind) {
    const body = new URLSearchParams({
      do: "search",
      subaction: "search",
      story: title,
      search_start: "0",
    });
    const html = await fetchFstreamTvText("/index.php?do=search", body, true);
    if (!html) throw new Error("Réponse de recherche FSTREAMTV vide.");
    const candidates = parseFstreamTvSearchResults(html, kind);
    if (candidates.length === 0 && !hasExplicitNoFstreamTvResults(html)) {
      throw new Error("Structure de recherche FSTREAMTV non reconnue.");
    }
    return candidates;
  },
  async fetchPage(path) {
    const safePath = safeCandidatePath(path, path.startsWith("/film/") ? "film" : "serie");
    return safePath ? fetchFstreamTvText(safePath, undefined, true) : null;
  },
};

/** Probe strict : une panne HTTP/réseau reste inconnue, pas « sans source ». */
export async function probeFstreamTvAvailability(
  input: FstreamTvFallbackInput,
  dependencies: FstreamTvFallbackDependencies = defaultDependencies,
): Promise<boolean | null> {
  const title = input.title.trim();
  if (!input.externalId || !/^\d{1,10}$/.test(input.externalId) || normalizeTitleKey(title).length < 2) {
    return null;
  }
  const kind = input.contentType === "MOVIE" ? "film" : "serie";
  let candidates: FstreamTvFallbackCandidate[];
  try {
    candidates = await dependencies.search(title, kind);
  } catch {
    return null;
  }

  const matches = candidates.filter((candidate) => candidateMatches({ ...input, title }, candidate)).slice(0, MAX_CANDIDATES);
  if (matches.length === 0) return false;

  let fetchedPage = false;
  let failedPage = false;
  for (const candidate of matches) {
    const path = safeCandidatePath(candidate.path, kind);
    if (!path) continue;
    try {
      const html = await dependencies.fetchPage(path);
      if (html === null) {
        failedPage = true;
        continue;
      }
      fetchedPage = true;
      const streams = kind === "film"
        ? parseFstreamTvMovieStreams(html)
        : parseFstreamTvSeriesStreams(html);
      if (providerSources(streams, input.season ?? 1, "fstreamtv").length > 0) return true;
      if (!hasKnownFstreamTvPlayerMarkup(html, kind) && !hasExplicitNoFstreamTvResults(html)) {
        failedPage = true;
      }
    } catch {
      failedPage = true;
    }
  }

  return fetchedPage && !failedPage ? false : null;
}

export async function resolveFstreamTvFallbackSources(
  input: FstreamTvFallbackInput,
  dependencies: FstreamTvFallbackDependencies = defaultDependencies,
): Promise<PlayerSource[]> {
  const title = input.title.trim();
  const titleKey = normalizeTitleKey(title);
  if (
    title.length > 160 ||
    titleKey.length < 2 ||
    new Set(["film", "serie", "anime", "manga"]).has(titleKey)
  ) {
    return [];
  }
  const kind = input.contentType === "MOVIE" ? "film" : "serie";
  const cacheKey = `${input.externalId ?? ""}|${titleKey}|${input.year ?? ""}|${kind}|${input.season ?? 1}`;
  const cached = resultCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.sources;

  const pending = inFlight.get(cacheKey);
  if (pending) return pending;

  const task = resolveUncached({ ...input, title }, kind, dependencies);
  inFlight.set(cacheKey, task);
  try {
    const sources = await task;
    if (resultCache.size >= 300) resultCache.clear();
    resultCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, sources });
    return sources;
  } finally {
    inFlight.delete(cacheKey);
  }
}

async function resolveUncached(
  input: FstreamTvFallbackInput,
  kind: "film" | "serie",
  dependencies: FstreamTvFallbackDependencies,
): Promise<PlayerSource[]> {
  let candidates: FstreamTvFallbackCandidate[];
  try {
    candidates = await dependencies.search(input.title, kind);
  } catch {
    return [];
  }

  const matches = candidates.filter((candidate) => candidateMatches(input, candidate)).slice(0, MAX_CANDIDATES);
  for (const candidate of matches) {
    const path = safeCandidatePath(candidate.path, kind);
    if (!path) continue;
    const html = await dependencies.fetchPage(path).catch(() => null);
    if (!html) continue;

    const streams = kind === "film"
      ? parseFstreamTvMovieStreams(html)
      : parseFstreamTvSeriesStreams(html);
    if (streams.length === 0) continue;

    const playable = await filterPlayableSources(
      providerSources(streams, input.season ?? 1, "fstreamtv"),
      dependencies.checkSource,
    );
    if (playable.length > 0) return playable;
  }

  return [];
}