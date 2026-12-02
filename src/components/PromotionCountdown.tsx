"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import {
  PREMIUM_PROMOTION_END_AT,
  PREMIUM_PROMOTION_START_AT,
} from "@/lib/premium-promotion";

const DISMISSAL_KEY = "premium-promotion-dismissed-2026-12";
const DISMISSAL_EVENT = "premium-promotion-dismissed";

function getDismissalSnapshot() {
  try {
    return window.localStorage.getItem(DISMISSAL_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeToDismissal(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(DISMISSAL_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(DISMISSAL_EVENT, callback);
  };
}

export function PromotionCountdown() {
  const [now, setNow] = useState<number | null>(null);
  const [dismissedInSession, setDismissedInSession] = useState(false);
  const dismissedInStorage = useSyncExternalStore(
    subscribeToDismissal,
    getDismissalSnapshot,
    () => false,
  );
  const dismissed = dismissedInSession || dismissedInStorage;

  useEffect(() => {
    if (dismissed) return;

    let timer: number | null = null;
    const updateTime = () => setNow(Date.now());
    updateTime();
    timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (timestamp >= Date.parse(PREMIUM_PROMOTION_END_AT) && timer !== null) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => {
      if (timer !== null) window.clearInterval(timer);
    };
  }, [dismissed]);

  if (now === null || dismissed) return null;

  const startsAt = Date.parse(PREMIUM_PROMOTION_START_AT);
  const endsAt = Date.parse(PREMIUM_PROMOTION_END_AT);
  if (now >= endsAt) return null;

  const promotionActive = now >= startsAt;
  const remainingSeconds = Math.max(0, Math.floor(((promotionActive ? endsAt : startsAt) - now) / 1000));
  const countdown = [
    { value: Math.floor(remainingSeconds / 86400), label: "j" },
    { value: Math.floor((remainingSeconds % 86400) / 3600), label: "h" },
    { value: Math.floor((remainingSeconds % 3600) / 60), label: "min" },
    { value: remainingSeconds % 60, label: "s" },
  ];

  const dismiss = () => {
    setDismissedInSession(true);
    try {
      window.localStorage.setItem(DISMISSAL_KEY, "1");
    } catch {
      // La fermeture reste effective pour la page courante.
    }
    window.dispatchEvent(new Event(DISMISSAL_EVENT));
  };

  return (
    <aside
      aria-label="Promotion de fin d'année du Pass Premium"
      className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-4 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-950/80 via-zinc-900 to-zinc-900 p-4 pr-12 shadow-lg shadow-amber-950/20 sm:flex-row sm:items-center sm:justify-between sm:p-5 sm:pr-14">
        <div className="flex min-w-0 items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold text-white">
              {promotionActive ? "Les offres Premium de fin d'année se terminent dans" : "La promotion Premium commence dans"}
            </p>
            <div className="mt-2 flex gap-2" aria-live="off">
              {countdown.map(({ value, label }) => (
                <span key={label} className="rounded-md bg-black/30 px-2 py-1 text-sm font-bold tabular-nums text-amber-200">
                  {String(value).padStart(2, "0")} <span className="text-[10px] font-medium">{label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
        <Link
          href="/premium"
          className="w-fit rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-amber-300"
        >
          Découvrir les offres 1, 3, 6, 9 et 12 mois
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Fermer la promotion"
          className="absolute right-3 top-3 rounded-lg p-2 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white sm:right-4 sm:top-1/2 sm:-translate-y-1/2"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}