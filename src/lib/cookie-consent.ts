export const COOKIE_CONSENT_COOKIE_NAME = "cinemax_consent";
export const COOKIE_CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export interface CookiePreferences {
  analytics: boolean;
  advertising: boolean;
}

export function parseCookieConsent(cookieHeader: string): CookiePreferences | null {
  const prefix = `${COOKIE_CONSENT_COOKIE_NAME}=`;
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!cookie) return null;

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(cookie.slice(prefix.length)));
    if (!parsed || typeof parsed !== "object") return null;

    const value = parsed as Record<string, unknown>;
    if (value.version !== 1 || typeof value.analytics !== "boolean" || typeof value.advertising !== "boolean") {
      return null;
    }

    return { analytics: value.analytics, advertising: value.advertising };
  } catch {
    return null;
  }
}

export function serializeCookieConsent(preferences: CookiePreferences): string {
  return encodeURIComponent(JSON.stringify({ version: 1, ...preferences }));
}