import {
  selectPlayerSource,
  VIDZY_HOST,
  type PlayerSource,
} from "@/lib/player-sources";
import {
  EMBED_USER_AGENT,
  embedReferer,
  isDeadEmbedDocument,
  originalEmbedUrl,
} from "@/lib/embed-ext";
import { isAllowedVidzyUrl, requestVidzy } from "@/lib/vidzy-security";

/**
 * Vérification des embeds externes du fournisseur.
 *
 * Plusieurs hébergeurs du partenaire servent des fichiers morts : uqload
 * répond « File was locked by administrator », filemoon un 404, fsvid/voe un
 * 403 nginx. Autant les retirer du sélecteur plutôt que proposer une iframe
 * vide. Le test est best-effort : en cas de doute (timeout, 5xx, réseau), on
 * conserve la source — seule une preuve de décès la masque.
 */

const REQUEST_TIMEOUT_MS = 4_000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

/** Statuts considérés comme définitifs (le fichier n'existe plus). */
const DEAD_STATUSES = new Set([403, 404, 410, 451]);
const DEFINITIVELY_DEAD_VIDZY_STATUSES = new Set([404, 410, 451]);
const MAX_VIDZY_PROBE_BYTES = 512 * 1024;

const cache = new Map<string, { alive: boolean; ts: number }>();

export async function isExternalEmbedAlive(
  url: string,
  source?: Pick<PlayerSource, "host">,
): Promise<boolean> {
  const cacheKey = `${url}|${source?.host.startsWith("ext:fstreamtv:") ? "fstreamtv" : "partner"}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.alive;

  const alive = await probe(url, source);
  if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
  cache.set(cacheKey, { alive, ts: Date.now() });
  return alive;
}

async function probe(url: string, source?: Pick<PlayerSource, "host">): Promise<boolean> {
  const refererProvider = source?.host.startsWith("ext:fstreamtv:") ? "fstreamtv" : undefined;
  if (isAllowedVidzyUrl(url)) {
    try {
      const response = await requestVidzy(url, {
        headers: {
          "User-Agent": EMBED_USER_AGENT,
          Accept: "text/html,application/xhtml+xml,*/*",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
          Referer: embedReferer(url, refererProvider),
        },
        timeoutMs: REQUEST_TIMEOUT_MS,
        maxBytes: MAX_VIDZY_PROBE_BYTES,
      });
      if (!response) return true;
      if (DEFINITIVELY_DEAD_VIDZY_STATUSES.has(response.status)) return false;
      if (response.status < 200 || response.status >= 300) return true;
      return !isDeadEmbedDocument(response.body.toString("utf8"));
    } catch {
      return true;
    }
  }

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": EMBED_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*",
        "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        Referer: embedReferer(url, refererProvider),
      },
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    if (DEAD_STATUSES.has(res.status)) return false;
    if (!res.ok) return true;
    return !isDeadEmbedDocument(await res.text());
  } catch {
    return true;
  }
}

function healthCheckUrl(url: string): string | null {
  const original = originalEmbedUrl(url);
  if (original) return original;
  return isAllowedVidzyUrl(url) ? url : null;
}

/** Retire les sources externes mortes, y compris les pages Vidzy directes. */
export async function filterPlayableSources(
  sources: PlayerSource[],
  checkSource: (url: string, source: PlayerSource) => Promise<boolean> = isExternalEmbedAlive,
): Promise<PlayerSource[]> {
  const checked = await Promise.all(
    sources.map(async (source) => {
      const url = healthCheckUrl(source.url);
      if (!url) return source;
      return (await checkSource(url, source)) ? source : null;
    }),
  );
  return checked.filter((source): source is PlayerSource => source !== null);
}

/**
 * Vérifie uniquement Vidzy pour l'épisode que le lecteur va ouvrir. Le HTML
 * Vidzy peut annoncer une indisponibilité malgré une réponse HTTP 200; sans
 * ce contrôle, une iframe cross-origin chargée est traitée comme démarrée.
 */
export async function filterUnavailableVidzySelection(
  sources: PlayerSource[],
  selection: {
    lang?: string | null;
    host?: string | null;
    season?: number | null;
    episode?: number | null;
  },
  checkSource: (url: string) => Promise<boolean> = isExternalEmbedAlive,
): Promise<PlayerSource[]> {
  const seasons = [...new Set(sources.map((source) => source.season))].sort((a, b) => a - b);
  const season =
    selection.season !== null && selection.season !== undefined && seasons.includes(selection.season)
      ? selection.season
      : (seasons[0] ?? 1);
  const seasonSources = sources.filter(
    (source) => source.season === season || source.host.startsWith("ext:"),
  );
  const episodes = [...new Set(seasonSources.map((source) => source.episode))].sort(
    (a, b) => a - b,
  );
  const episode =
    selection.episode !== null &&
    selection.episode !== undefined &&
    episodes.includes(selection.episode)
      ? selection.episode
      : (episodes[0] ?? 1);
  const episodeSources = seasonSources.filter((source) => source.episode === episode);
  const languages = [...new Set(sources.map((source) => source.lang.toLowerCase()))];
  const requestedLang = selection.lang?.toLowerCase();
  const language =
    requestedLang && languages.includes(requestedLang)
      ? requestedLang
      : (languages.find((candidate) => candidate === "vf") ?? languages[0] ?? "vf");
  const langSources = episodeSources.filter((source) => source.lang.toLowerCase() === language);
  const selected = selectPlayerSource(
    langSources.length > 0 ? langSources : episodeSources,
    selection.host,
    language,
  );

  if (!selected || selected.host !== VIDZY_HOST || !isAllowedVidzyUrl(selected.url)) {
    return sources;
  }

  return (await checkSource(selected.url))
    ? sources
    : sources.filter((source) => source.url !== selected.url);
}
