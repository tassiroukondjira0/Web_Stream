/**
 * Sources de lecture — modèle unifié du « multi-lecteur ».
 *
 * Une fiche peut proposer plusieurs sources pour un même épisode : notre
 * lecteur Vidzy (résolu par identifiant TMDB) **et** les iframes bruts exposés
 * par le fournisseur (vidzy.live, luluvido, uqload, voe…). On les normalise en
 * une liste plate de `PlayerSource` puis le composant `SourcePlayer` laisse
 * l'utilisateur choisir langue / saison / épisode / hébergeur.
 */

import { vidzyMovieUrl, vidzySeriesUrl, type CatalogPlayback } from "./vidzy";
import { canSignExternalEmbeds, externalEmbedUrl, isExternalEmbedHost } from "./embed-ext";

/** Identifiant d'hébergeur de notre lecteur TMDB (distinct des slugs fournisseur). */
export const VIDZY_HOST = "vidzy-org";

/** Une source lisible : un iframe précis pour un couple (langue, saison, épisode). */
export interface PlayerSource {
  /** Identifiant stable de l'hébergeur (« vidzy-org », « ext:luluvid »…). */
  host: string;
  /** Libellé affiché (nom de domaine de l'hébergeur, ou « Vidzy »). */
  label: string;
  /** Langue normalisée : « vf », « vostfr », « vo »… */
  lang: string;
  /** Saison (≥ 1). Les catalogues « à plat » du fournisseur sont ramenés à 1. */
  season: number;
  /** Épisode (≥ 1). */
  episode: number;
  /** URL d'embed (iframe). */
  url: string;
}

/** Sélection de lecture courante, portée par l'URL. */
export interface PlayerSelection {
  host?: string | null;
  lang?: string | null;
  season?: number | null;
  episode?: number | null;
}

/** Fusionne les sources sans dupliquer un même flux sur un même épisode. */
export function mergePlayerSources(...collections: PlayerSource[][]): PlayerSource[] {
  const seen = new Set<string>();

  return collections.flat().filter((source) => {
    const key = `${source.lang.toLowerCase()}|${source.season}|${source.episode}|${source.url}`;
    if (!source.url || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Choisit la source demandée, ou un hébergeur partenaire non-Vidzy par défaut. */
export function selectPlayerSource(
  sources: PlayerSource[],
  requestedHost: string | null | undefined,
  language: string,
): PlayerSource | undefined {
  const selectedByRequest = requestedHost
    ? sources.find(
        (source) => source.host === requestedHost && source.lang.toLowerCase() === language,
      ) ?? sources.find((source) => source.host === requestedHost)
    : undefined;
  const preferredVidzySource = sources.find(
    (source) =>
      /vidzy/i.test(`${source.host} ${source.label}`) &&
      source.lang.toLowerCase() === language,
  );
  const nonVidzyProviderSource = sources.find(
    (source) =>
      source.host.startsWith("ext:") &&
      !/vidzy/i.test(`${source.host} ${source.label}`) &&
      source.lang.toLowerCase() === language,
  );
  const providerSource = sources.find(
    (source) => source.host.startsWith("ext:") && source.lang.toLowerCase() === language,
  );

  return (
    selectedByRequest ??
    (!requestedHost
      ? nonVidzyProviderSource ??
        preferredVidzySource ??
        providerSource ??
        sources.find(
          (source) => source.host === VIDZY_HOST && source.lang.toLowerCase() === language,
        ) ?? sources.find((source) => source.host === VIDZY_HOST)
      : undefined) ??
    sources.find((source) => source.lang.toLowerCase() === language) ??
    sources[0]
  );
}

export function selectPlayerFallbackSources(
  sources: PlayerSource[],
  activeHost: string,
  language: string,
  failedHosts: readonly string[] = [],
): PlayerSource[] {
  const failed = new Set(failedHosts);
  const normalizedLanguage = language.toLowerCase();

  return sources
    .filter(
      (source) =>
        source.host !== activeHost &&
        !failed.has(source.host) &&
        source.lang.toLowerCase() === normalizedLanguage,
    )
    .sort(
      (left, right) =>
        Number(/vidzy/i.test(`${left.host} ${left.label}`)) -
        Number(/vidzy/i.test(`${right.host} ${right.label}`)),
    );
}

/** Libellé lisible d'un hébergeur : son slug partenaire capitalisé, sinon son domaine. */
function hostLabel(host: string, url: string): string {
  const hostname = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  })();

  // Certains embeds de films arrivent avec le domaine en guise de slug
  // (`uqload.vc`, `fsvid.lol`) : on les ramène aux mêmes libellés que les
  // slugs du partenaire.
  if (hostname) {
    const domain = hostname.toLowerCase();
    if (/^uqload\./.test(domain)) return "Uqload";
    if (/^fsvid\./.test(domain)) return "Premium";
  }

  // Slugs sémantiques du partenaire (« premium », « voe », « uqload »…) : on
  // affiche le nom plutôt que le domaine. Le slug « vidzy » devient son
  // domaine pour le distinguer de notre lecteur Vidzy hébergé (« Vidzy »).
  if (!host.includes(".")) {
    if (host.toLowerCase().startsWith("vidzy")) return hostname ?? "Vidzy";
    // Le flux « premium » du fournisseur est servi par fsvid : même libellé
    // quel que soit le slug utilisé par la fiche (premium ou fsvid).
    if (host.toLowerCase() === "premium" || host.toLowerCase() === "fsvid") return "Premium";
    return host.charAt(0).toUpperCase() + host.slice(1);
  }
  return hostname ?? host;
}

/** Sources Vidzy (TMDB) : une entrée par langue × saison × épisode.
 *
 * Les URLs passent par notre proxy `/api/embed` qui injecte le token `gk`
 * (obtenu côté serveur avec des param whitelistés) dans le HTML d'embed.
 * Sans ce token, le CDN Vidzy rejette les segments HLS après ~90 s de grâce
 * et la lecture stalle. */
export function vidzySources(playback: CatalogPlayback): PlayerSource[] {
  const langs = playback.languages.length > 0 ? playback.languages : ["vf"];

  if (playback.kind === "movie") {
    return langs.map((lang) => ({
      host: VIDZY_HOST,
      label: "Vidzy",
      lang,
      season: 1,
      episode: 1,
      url: proxiedVidzyUrl(vidzyMovieUrl(playback.tmdbId, { lang })),
    }));
  }

  const sources: PlayerSource[] = [];
  for (const s of playback.seasons) {
    if (!Number.isSafeInteger(s.season) || s.season < 0) continue;
    const episodes = s.episodes.filter((episode) => Number.isSafeInteger(episode) && episode > 0);
    for (const lang of langs) {
      for (const episode of episodes) {
        sources.push({
          host: VIDZY_HOST,
          label: "Vidzy",
          lang,
          season: s.season,
          episode,
          url: proxiedVidzyUrl(
            vidzySeriesUrl(playback.tmdbId, s.season, episode, { lang, autonext: true }),
          ),
        });
      }
    }
  }
  return sources;
}

/**
 * Enveloppe une URL wrapper Vidzy dans notre proxy `/api/embed?src=…`.
 * Le proxy récupère le HTML d'embed et y injecte le token `gk`.
 */
function proxiedVidzyUrl(wrapperUrl: string): string {
  return `/api/embed?src=${encodeURIComponent(wrapperUrl)}`;
}

/** Sources du fournisseur (iframes bruts) → une entrée par flux.
 *
 * Les embeds Vidzy exposés par le partenaire (vidzy.cc, vidzy.live…) subissent
 * le même problème de token `gk` : ils passent aussi par `/api/embed`.
 * Les autres hébergeurs (uqload, voe, fsvid…) refusent le hotlink : ils
 * passent par `/api/embed/ext`, qui rejoue la requête avec le référent du
 * fournisseur et réécrit les appels runtime. */
export function providerSources(
  streams: { lang: string; episode: number; host: string; url: string }[],
  season = 1,
  provider?: "frenchstream" | "frenchmanga" | "fstreamtv",
): PlayerSource[] {
  return streams
    .filter((s) => Number.isSafeInteger(s.episode) && s.episode > 0)
    .map((s) => ({
      host: `ext:${provider ? `${provider}:` : ""}${s.host}`,
      label: hostLabel(s.host, s.url),
      lang: s.lang,
      season,
      episode: s.episode,
      // Vidara redirige ses embeds vers un domaine de lecture (ex. gaqghe.com).
      // Son API /api/stream doit être appelée sur ce domaine final : le proxy
      // reconstruit actuellement ce chemin sur vidara.to et reçoit un 400.
      // Laisser l'iframe suivre la redirection conserve l'origine attendue.
      url: isVidaraUrl(s.url)
        ? s.url
        : isVidzyUrl(s.url)
          ? proxiedVidzyUrl(s.url)
          : canSignExternalEmbeds() || isExternalEmbedHost(s.url)
            ? externalEmbedUrl(s.url)
            : s.url,
    }));
}

/** Vrai si l'URL pointe vers un domaine Vidzy (vidzy.org, vidzy.cc…). */
function isVidzyUrl(url: string): boolean {
  try {
    return /(^|\.)vidzy\./i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function isVidaraUrl(url: string): boolean {
  try {
    return /(^|\.)vidara\./i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
