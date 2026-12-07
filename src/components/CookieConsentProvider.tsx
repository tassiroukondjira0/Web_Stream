"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  COOKIE_CONSENT_COOKIE_NAME,
  COOKIE_CONSENT_MAX_AGE_SECONDS,
  parseCookieConsent,
  serializeCookieConsent,
  type CookiePreferences,
} from "@/lib/cookie-consent";

interface CookieConsentContextValue {
  preferences: CookiePreferences | null;
  openPreferences: () => void;
}

const CookieConsentContext = createContext<CookieConsentContextValue | null>(null);
const NO_OPTIONAL_COOKIES: CookiePreferences = { analytics: false, advertising: false };
interface CookieConsentSnapshot {
  isReady: boolean;
  preferences: CookiePreferences | null;
}

const SERVER_CONSENT_SNAPSHOT: CookieConsentSnapshot = { isReady: false, preferences: null };
const consentListeners = new Set<() => void>();
let lastCookieHeader: string | null = null;
let consentSnapshot = SERVER_CONSENT_SNAPSHOT;

function getConsentSnapshot(): CookieConsentSnapshot {
  if (typeof document === "undefined") return SERVER_CONSENT_SNAPSHOT;

  const cookieHeader = document.cookie;
  if (cookieHeader !== lastCookieHeader || !consentSnapshot.isReady) {
    lastCookieHeader = cookieHeader;
    consentSnapshot = { isReady: true, preferences: parseCookieConsent(cookieHeader) };
  }
  return consentSnapshot;
}

function subscribeToConsent(listener: () => void) {
  consentListeners.add(listener);
  return () => consentListeners.delete(listener);
}

function updateConsentSnapshot(preferences: CookiePreferences) {
  lastCookieHeader = document.cookie;
  consentSnapshot = { isReady: true, preferences };
  consentListeners.forEach((listener) => listener());
}

export function useCookieConsent() {
  const context = useContext(CookieConsentContext);
  if (!context) throw new Error("useCookieConsent doit être utilisé dans CookieConsentProvider.");
  return context;
}

export function CookieConsentProvider({ children }: { children: ReactNode }) {
  const { isReady, preferences } = useSyncExternalStore(
    subscribeToConsent,
    getConsentSnapshot,
    () => SERVER_CONSENT_SNAPSHOT,
  );
  const [draft, setDraft] = useState<CookiePreferences | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const draftPreferences = draft ?? preferences ?? NO_OPTIONAL_COOKIES;

  const openPreferences = useCallback(() => {
    setDraft(preferences);
    setShowDetails(true);
    setIsOpen(true);
  }, [preferences]);

  const savePreferences = useCallback((next: CookiePreferences) => {
    const previous = preferences;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${COOKIE_CONSENT_COOKIE_NAME}=${serializeCookieConsent(next)}; Path=/; Max-Age=${COOKIE_CONSENT_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
    updateConsentSnapshot(next);
    setDraft(null);
    setIsOpen(false);
    setShowDetails(false);

    if (
      (previous?.analytics && !next.analytics) ||
      (previous?.advertising && !next.advertising)
    ) {
      window.location.reload();
    }
  }, [preferences]);

  return (
    <CookieConsentContext.Provider value={{ preferences, openPreferences }}>
      {children}
      {isReady && (preferences === null || isOpen) ? (
        <aside
          role="region"
          aria-label="Préférences de cookies"
          className="fixed inset-x-0 bottom-0 z-[100] mx-auto w-full max-w-4xl rounded-t-2xl border border-white/10 bg-zinc-950 p-5 text-zinc-200 shadow-2xl sm:bottom-4 sm:rounded-2xl"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-2xl">
              <h2 className="text-base font-bold text-white">Vos préférences de confidentialité</h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                Les cookies nécessaires restent actifs. Avec votre accord, nous activons les statistiques d&apos;audience
                et les annonces tierces. Vous pouvez refuser ou modifier votre choix à tout moment.
              </p>
              <Link href="/confidentialite#cookies" className="mt-2 inline-flex text-sm text-violet-300 underline underline-offset-2">
                En savoir plus sur les cookies
              </Link>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => savePreferences(NO_OPTIONAL_COOKIES)}
                className="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                Tout refuser
              </button>
              <button
                type="button"
                onClick={() => setShowDetails((current) => !current)}
                className="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                Personnaliser
              </button>
              <button
                type="button"
                onClick={() => savePreferences({ analytics: true, advertising: true })}
                className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-500"
              >
                Tout accepter
              </button>
            </div>
          </div>

          {showDetails ? (
            <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
              <label className="flex items-start gap-3 rounded-lg bg-white/5 p-3">
                <input type="checkbox" checked disabled aria-label="Cookies nécessaires toujours actifs" className="mt-1 accent-violet-500" />
                <span>
                  <span className="block text-sm font-semibold text-white">Nécessaires</span>
                  <span className="mt-1 block text-xs text-zinc-400">Connexion et mémorisation de vos choix, toujours actifs.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-lg bg-white/5 p-3">
                <input
                  type="checkbox"
                  checked={draftPreferences.analytics}
                  onChange={(event) => setDraft((current) => ({
                    ...(current ?? preferences ?? NO_OPTIONAL_COOKIES),
                    analytics: event.target.checked,
                  }))}
                  className="mt-1 accent-violet-500"
                />
                <span>
                  <span className="block text-sm font-semibold text-white">Statistiques d&apos;audience</span>
                  <span className="mt-1 block text-xs text-zinc-400">Mesure d&apos;audience avec Umami et statistiques internes.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-lg bg-white/5 p-3">
                <input
                  type="checkbox"
                  checked={draftPreferences.advertising}
                  onChange={(event) => setDraft((current) => ({
                    ...(current ?? preferences ?? NO_OPTIONAL_COOKIES),
                    advertising: event.target.checked,
                  }))}
                  className="mt-1 accent-violet-500"
                />
                <span>
                  <span className="block text-sm font-semibold text-white">Publicités tierces</span>
                  <span className="mt-1 block text-xs text-zinc-400">Autorise le chargement des scripts de nos régies publicitaires.</span>
                </span>
              </label>
              <button
                type="button"
                onClick={() => savePreferences(draftPreferences)}
                className="self-start rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 sm:justify-self-end"
              >
                Enregistrer mes choix
              </button>
            </div>
          ) : null}
        </aside>
      ) : null}
    </CookieConsentContext.Provider>
  );
}