/**
 * Résolution centralisée de l'URL publique du site.
 *
 * Utilisé pour `metadataBase`, les URL canoniques, OpenGraph et le sitemap.
 * Une valeur incorrecte (localhost laissé en production) casse le référencement.
 *
 * Ordre de résolution :
 *   1. NEXT_PUBLIC_APP_URL          → contrôle explicite (domaine personnalisé)
 *   2. https://cinemax-stream.site  → domaine canonique en production
 *   3. VERCEL_PROJECT_PRODUCTION_URL / RENDER_EXTERNAL_URL → hôte de plateforme
 *   4. http://localhost:3000        → développement uniquement
 *
 * ⚠️ VERCEL_URL n'est volontairement PAS utilisé : c'est l'URL du déploiement
 * courant, suffixée d'un hash unique. S'en servirait à générer des URL
 * canoniques différentes pour un même contenu (duplicate content).
 */

const DEFAULT_PRODUCTION_APP_URL = "https://cinemax-stream.site";

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return undefined;
}

/** URL publique du site, sans slash final. */
export function getAppUrl(): string {
  const explicit = firstNonEmpty(process.env.NEXT_PUBLIC_APP_URL);

  if (explicit) {
    const url = new URL(explicit);
    if (url.username || url.password || (process.env.NODE_ENV === "production" && url.protocol !== "https:")) {
      throw new Error("NEXT_PUBLIC_APP_URL doit être une URL publique HTTPS en production.");
    }
    return url.origin;
  }

  if (process.env.NODE_ENV === "production") {
    return DEFAULT_PRODUCTION_APP_URL;
  }

  const vercelProd = firstNonEmpty(process.env.VERCEL_PROJECT_PRODUCTION_URL);

  if (vercelProd) {
    return `https://${vercelProd}`;
  }

  const renderUrl = firstNonEmpty(process.env.RENDER_EXTERNAL_URL);
  if (renderUrl) {
    const url = new URL(renderUrl);
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  }

  return "http://localhost:3000";
}

/**
 * `metadataBase` exige une URL absolue valide. On renvoie `undefined` plutôt
 * que de lever, pour ne pas faire échouer le rendu sur une config incomplète.
 */
export function getMetadataBase(): URL | undefined {
  try {
    return new URL(getAppUrl());
  } catch {
    return undefined;
  }
}
