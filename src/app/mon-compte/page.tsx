"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Bell,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Clock,
  Film,
  KeyRound,
  LayoutDashboard,
  ListPlus,
  LogOut,
  Play,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Timer,
  UserRound,
  X,
} from "lucide-react";
import { providerSlugHref } from "@/lib/provider-catalog.types";
import { cleanTitle } from "@/lib/title-clean";
import { shouldOptimizeImage } from "@/lib/image";
import { PosterPlaceholder } from "@/components/PosterPlaceholder";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";

/* ─── Types ──────────────────────────────────────────────────────────── */

interface UserProfile {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: "USER" | "SUBSCRIBER" | "ADMIN" | "SUPER_ADMIN";
  emailVerifiedAt?: string | null;
  twoFactorEnabled?: boolean;
}

interface PlaybackEntry {
  mediaSlug: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  progressSeconds: number;
  totalSeconds: number;
  completed: boolean;
  updatedAt: string;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link: string | null;
  read: boolean;
  type: string;
  createdAt: string;
}

interface MediaMetaMaps {
  posterMap: Record<string, string | null>;
  titleMap: Record<string, string>;
}

const EMPTY_META: MediaMetaMaps = { posterMap: {}, titleMap: {} };

const SECTIONS = [
  { id: "vue", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "reprise", label: "Reprendre", icon: PlayCircle },
  { id: "favoris", label: "Favoris", icon: Bookmark },
  { id: "souhaits", label: "Ma liste", icon: ListPlus },
  { id: "activite", label: "Activité", icon: Clock },
  { id: "compte", label: "Mon compte", icon: UserRound },
] as const;

/* ─── Page ───────────────────────────────────────────────────────────── */

export default function AccountPage() {
  const router = useRouter();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [memberSince, setMemberSince] = useState<string | null>(null);
  const [subscriptionEnd, setSubscriptionEnd] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [bookmarkMeta, setBookmarkMeta] = useState<MediaMetaMaps>(EMPTY_META);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [wishlistMeta, setWishlistMeta] = useState<MediaMetaMaps>(EMPTY_META);
  const [history, setHistory] = useState<PlaybackEntry[]>([]);
  const [historyMeta, setHistoryMeta] = useState<MediaMetaMaps>(EMPTY_META);
  const [listsLoading, setListsLoading] = useState(true);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);

  // État pour l'authentification à deux facteurs (2FA)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [errorTwoFactor, setErrorTwoFactor] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [monthLabel, setMonthLabel] = useState("");
  const [activeSection, setActiveSection] = useState<string>("vue");
  const observerRef = useRef<IntersectionObserver | null>(null);

  /* Chargement du profil -------------------------------------------------- */
  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("unauthorized");
        return res.json();
      })
      .then((data) => {
        setUser(data.user);
        setTwoFactorEnabled(data.user?.twoFactorEnabled === true);
        setMemberSince(data.memberSince ?? null);
        setSubscriptionEnd(data.subscriptionEnd ?? null);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  /* Listes, progression et notifications ---------------------------------- */
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    Promise.all([
      fetch("/api/bookmarks", { credentials: "include" }).then((r) =>
        r.ok ? r.json() : { bookmarks: [] }
      ),
      fetch("/api/wishlist", { credentials: "include" }).then((r) =>
        r.ok ? r.json() : { wishlist: [] }
      ),
      fetch("/api/history", { credentials: "include" }).then((r) =>
        r.ok ? r.json() : { history: [] }
      ),
    ])
      .then(([b, w, h]) => {
        if (cancelled) return;
        setBookmarks(Array.isArray(b.bookmarks) ? b.bookmarks : []);
        setBookmarkMeta({
          posterMap: b.posterMap ?? {},
          titleMap: b.titleMap ?? {},
        });
        setWishlist(Array.isArray(w.wishlist) ? w.wishlist : []);
        setWishlistMeta({
          posterMap: w.posterMap ?? {},
          titleMap: w.titleMap ?? {},
        });
        setHistory(Array.isArray(h.history) ? h.history : []);
        setHistoryMeta({
          posterMap: h.posterMap ?? {},
          titleMap: h.titleMap ?? {},
        });
      })
      .catch(() => {
        if (cancelled) return;
        setBookmarks([]);
        setWishlist([]);
        setHistory([]);
      })
      .finally(() => {
        if (!cancelled) setListsLoading(false);
      });

    fetch("/api/notifications", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((data) => {
        if (cancelled) return;
        setNotifications(
          Array.isArray(data.notifications) ? data.notifications : []
        );
      })
      .catch(() => setNotifications([]))
      .finally(() => {
        if (!cancelled) setNotificationsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  /* Libellé du mois : calculé après montage (la date courante ne doit pas être
     lue pendant le prérendu) et appliqué de façon asynchrone. */
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const label = new Date().toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
      });
      setMonthLabel(label.charAt(0).toUpperCase() + label.slice(1));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  /* Section active dans la sidebar ---------------------------------------- */
  useEffect(() => {
    if (!user) return;
    const sections = SECTIONS.map((section) =>
      document.getElementById(section.id)
    ).filter((el): el is HTMLElement => Boolean(el));
    if (sections.length === 0) return;

    observerRef.current?.disconnect();
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.25, 0.5, 1] }
    );
    sections.forEach((section) => observer.observe(section));
    observerRef.current = observer;

    return () => observer.disconnect();
  }, [user]);

  /* Actions ---------------------------------------------------------------- */

  const handleLogout = async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
    sessionStorage.removeItem("inscription_pending_email");
    sessionStorage.removeItem("PASSWORD_RESET_EMAIL_KEY");
    sessionStorage.removeItem("PASSWORD_RESET_CODE_KEY");
    router.push("/");
    router.refresh();
  };

  // Activer ou désactiver l'authentification à deux facteurs (2FA)
  const handleToggleTwoFactor = async () => {
    const currentPassword = window.prompt("Confirmez votre mot de passe actuel :");
    if (!currentPassword) return;

    setTwoFactorLoading(true);
    setErrorTwoFactor(null);
    try {
      const enabled = !twoFactorEnabled;
      const updateTwoFactor = (twoFactorCode?: string) => fetch("/api/auth/two-factor", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ enabled, currentPassword, ...(twoFactorCode ? { twoFactorCode } : {}) }),
      });

      let res = await updateTwoFactor();
      let data = await res.json();
      if (res.ok && data.requiresTwoFactorCode) {
        const code = window.prompt("Saisissez le code de confirmation envoyé par e-mail :");
        if (!code) {
          setErrorTwoFactor("La désactivation de la 2FA a été annulée.");
          return;
        }
        res = await updateTwoFactor(code.trim());
        data = await res.json();
      }
      if (!res.ok) {
        setErrorTwoFactor(data.error || "Impossible de modifier l'option 2FA.");
        return;
      }
      if (typeof data.twoFactorEnabled !== "boolean") {
        setErrorTwoFactor("La confirmation 2FA est requise pour terminer cette modification.");
        return;
      }
      setTwoFactorEnabled(data.twoFactorEnabled);
      await handleLogout();
    } catch {
      setErrorTwoFactor("Une erreur réseau est survenue.");
    } finally {
      setTwoFactorLoading(false);
    }
  };

  // Mettre à jour la photo de profil
  const handleProfileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/auth/profile/image", {
        method: "PUT",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorTwoFactor(data.error || "Impossible de mettre à jour la photo.");
        return;
      }
      // Rafraîchir le profil pour refléter la nouvelle image
      router.refresh();
    } catch {
      setErrorTwoFactor("Une erreur réseau est survenue.");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const removeBookmark = useCallback(async (slug: string) => {
    const res = await fetch("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ mediaSlug: slug }),
    });
    if (res.ok) setBookmarks((prev) => prev.filter((item) => item !== slug));
  }, []);

  const removeWishlist = useCallback(async (slug: string) => {
    const res = await fetch("/api/wishlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ mediaSlug: slug }),
    });
    if (res.ok) setWishlist((prev) => prev.filter((item) => item !== slug));
  }, []);

  const markAllRead = async () => {
    setMarkingRead(true);
    try {
      const res = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
      }
    } finally {
      setMarkingRead(false);
    }
  };

  const submitChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);
    if (newPassword !== confirmPassword) {
      setPwdError("La confirmation ne correspond pas.");
      return;
    }
    setPwdLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwdError(data.error || "Erreur lors du changement de mot de passe.");
        return;
      }
      setPwdSuccess(data.message || "Mot de passe modifié avec succès.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      window.setTimeout(() => void handleLogout(), 1200);
    } catch {
      setPwdError("Erreur réseau.");
    } finally {
      setPwdLoading(false);
    }
  };

  /* Données dérivées ------------------------------------------------------- */

  const stats = useMemo(() => {
    const totalWatchSeconds = history.reduce(
      (sum, entry) => sum + Math.max(0, entry.progressSeconds),
      0
    );
    const uniqueTitles = new Set(history.map((entry) => entry.mediaSlug)).size;
    const completedCount = history.filter((entry) => entry.completed).length;
    return {
      totalWatchSeconds,
      uniqueTitles,
      completedCount,
      inProgressCount: history.length - completedCount,
    };
  }, [history]);

  const continueWatching = useMemo(
    () => history.filter((entry) => !entry.completed).slice(0, 5),
    [history]
  );

  const recentActivity = useMemo(() => history.slice(0, 6), [history]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const isPremium =
    user?.role === "SUBSCRIBER" ||
    user?.role === "ADMIN" ||
    user?.role === "SUPER_ADMIN";

  /* Rendu ------------------------------------------------------------------ */

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#121829] text-violet-300 shadow-lg shadow-violet-950/40">
          <UserRound className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-white">Non connecté</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Connectez-vous pour consulter votre espace, vos favoris et votre
          progression de lecture.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/connexion"
            className="rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:bg-violet-500"
          >
            Se connecter
          </Link>
          <Link
            href="/inscription"
            className="rounded-xl border border-white/10 bg-[#121829] px-5 py-2.5 text-xs font-medium text-zinc-300 transition hover:bg-[#1a2338]"
          >
            Créer un compte
          </Link>
        </div>
      </div>
    );
  }

  const firstName = user.name.trim().split(/\s+/)[0] || "vous";

  return (
    <div className="relative mx-auto w-full min-w-0 max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      {/* Halo violet d’ambiance, comme le fond du dashboard de référence. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(70%_100%_at_50%_0%,rgba(124,58,237,0.22),transparent_70%)]"
      />

      <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start">
        {/* ─── Sidebar ───────────────────────────────────────────────── */}
        <aside className="min-w-0 lg:sticky lg:top-24">
          <div className="hidden rounded-3xl border border-white/10 bg-[#121829]/80 p-4 backdrop-blur lg:block">
            <div className="flex items-center gap-2 px-2 pb-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-[11px] font-black text-white shadow-lg shadow-violet-600/30">
                CM
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  Mon espace
                </p>
                <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
              </div>
            </div>

            <nav className="space-y-1" aria-label="Navigation du compte">
              {SECTIONS.map((section) => {
                const Icon = section.icon;
                const active = activeSection === section.id;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    aria-current={active ? "true" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                      active
                        ? "bg-violet-500/15 text-white"
                        : "text-zinc-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-violet-300" : "text-zinc-500"
                      }`}
                    />
                    <span className="truncate">{section.label}</span>
                  </a>
                );
              })}
            </nav>

            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="rounded-2xl bg-gradient-to-br from-violet-600/20 to-amber-500/10 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  {isPremium ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                      {user.role === "SUPER_ADMIN"
                        ? "Super Admin"
                        : user.role === "ADMIN"
                          ? "Administrateur"
                          : "Premium actif"}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      Compte gratuit
                    </>
                  )}
                </p>
                {!isPremium && (
                  <Link
                    href="/premium"
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-[11px] font-bold text-black transition hover:bg-amber-400"
                  >
                    Passer Premium
                  </Link>
                )}
                {isPremium && subscriptionEnd && (
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Jusqu’au {formatLongDate(subscriptionEnd)}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-violet-500/10 hover:text-violet-300"
              >
                <LogOut className="h-4 w-4" />
                Déconnexion
              </button>
            </div>
          </div>

          {/* Sidebar mobile : pastilles horizontales */}
          <nav
            aria-label="Navigation du compte"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden"
          >
            {SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = activeSection === section.id;
              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  aria-current={active ? "true" : undefined}
                  className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? "border-violet-500/40 bg-violet-500/15 text-white"
                      : "border-white/10 bg-[#121829]/80 text-zinc-400"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {section.label}
                </a>
              );
            })}
          </nav>
        </aside>

        {/* ─── Contenu ───────────────────────────────────────────────── */}
        <div className="w-full max-w-full min-w-0 space-y-6">
          {/* Barre de titre */}
          <div
            id="vue"
            className="dash-rise flex flex-col gap-4 scroll-mt-28 sm:flex-row sm:items-end sm:justify-between"
          >
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-300">
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                Dashboard
              </p>
              <h1 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">
                Mon espace
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121829] px-3 py-2 text-xs text-zinc-300">
                <CalendarDays className="h-4 w-4 text-violet-300" />
                <span suppressHydrationWarning>{monthLabel}</span>
              </span>
              <a
                href="#notifications"
                className="relative inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121829] px-3 py-2 text-xs text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white"
              >
                <Bell className="h-4 w-4 text-amber-400" />
                {unreadCount > 0 ? `${unreadCount} nouvelle${unreadCount > 1 ? "s" : ""}` : "À jour"}
              </a>
            </div>
          </div>

          {/* Hero */}
          <section className="dash-rise relative w-full min-w-0 max-w-full overflow-hidden rounded-3xl border border-white/10 bg-[#121829]">
            <div
              aria-hidden
              className="absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(124,58,237,0.30),transparent_55%),radial-gradient(90%_90%_at_100%_0%,rgba(245,158,11,0.16),transparent_60%)]"
            />
            <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <p className="text-xs text-zinc-400">
                  Bon retour sur CinéMax
                </p>
                <h2 className="mt-1 truncate text-2xl font-bold text-white sm:text-3xl">
                  Bonjour, {firstName}
                </h2>
                <p className="mt-2 max-w-lg text-sm text-zinc-400">
                  {isPremium
                    ? "Votre accès illimité est actif. Reprenez vos lectures là où vous les avez laissées."
                    : "Retrouvez votre progression, vos favoris et votre liste de souhaits en un seul endroit."}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <PlanBadge role={user.role} />
                  {memberSince && (
                    <span className="text-[11px] text-zinc-500">
                      Membre depuis {formatLongDate(memberSince)}
                    </span>
                  )}
                  {isPremium && subscriptionEnd && (
                    <span className="text-[11px] text-zinc-500">
                      · Abonnement jusqu’au {formatLongDate(subscriptionEnd)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex flex-col items-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-amber-500 text-3xl font-black text-white shadow-2xl shadow-violet-950/60 ring-4 ring-white/10">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <p className="mt-2 max-w-[130px] truncate text-center text-xs font-medium text-zinc-300">
                    {user.name}
                  </p>
                </div>
                <div className="hidden h-16 w-px bg-white/10 sm:block" />
                <div className="hidden sm:block">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Temps de visionnage
                  </p>
                  <p className="mt-1 text-2xl font-bold text-white">
                    <AnimatedNumber value={stats.totalWatchSeconds / 3600} decimals={1} />
                    <span className="ml-1 text-sm font-medium text-zinc-400">h</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    sur {stats.uniqueTitles} titre{stats.uniqueTitles > 1 ? "s" : ""}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Statistiques */}
          <section className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
            <StatCard
              index={0}
              icon={<Timer className="h-5 w-5" />}
              label="Temps de visionnage"
              value={<AnimatedNumber value={stats.totalWatchSeconds / 3600} decimals={1} />}
              suffix="h"
              hint="cumulé"
              tone="violet"
            />
            <StatCard
              index={1}
              icon={<PlayCircle className="h-5 w-5" />}
              label="Reprises en cours"
              value={<AnimatedNumber value={stats.inProgressCount} />}
              hint={`${stats.completedCount} terminé${stats.completedCount > 1 ? "s" : ""}`}
              tone="violet"
            />
            <StatCard
              index={2}
              icon={<Bookmark className="h-5 w-5" />}
              label="Favoris"
              value={<AnimatedNumber value={bookmarks.length} />}
              hint="enregistrés"
              tone="amber"
            />
            <StatCard
              index={3}
              icon={<ListPlus className="h-5 w-5" />}
              label="Ma liste"
              value={<AnimatedNumber value={wishlist.length} />}
              hint="à regarder"
              tone="amber"
            />
          </section>

          {/* Reprise de lecture + notifications */}
          <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            <section
              id="reprise"
              className="dash-rise w-full min-w-0 max-w-full scroll-mt-28 rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-6 lg:col-span-2"
              style={{ animationDelay: "120ms" }}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <PlayCircle className="h-4 w-4 text-violet-400" />
                  Reprendre la lecture
                </h2>
                <span className="text-[11px] text-zinc-500">
                  Synchronisé automatiquement
                </span>
              </div>

              {listsLoading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-16 animate-pulse rounded-2xl bg-white/5"
                    />
                  ))}
                </div>
              ) : continueWatching.length === 0 ? (
                <EmptyState
                  icon={<Play className="h-4 w-4" />}
                  text="Aucune lecture en cours. Lancez un film ou une série depuis le catalogue pour démarrer."
                  action={{ href: "/films", label: "Parcourir le catalogue" }}
                />
              ) : (
                <ul className="space-y-2.5">
                  {continueWatching.map((entry) => {
                    const percent = progressPercent(entry);
                    return (
                      <li key={`${entry.mediaSlug}-${entry.seasonNumber ?? ""}-${entry.episodeNumber ?? ""}`}>
                        <Link
                          href={progressHref(entry)}
                          className="group flex items-center gap-3 rounded-2xl border border-white/5 bg-black/25 p-2.5 transition-colors hover:border-violet-500/40 hover:bg-violet-500/5"
                        >
                          <PosterThumb
                            slug={entry.mediaSlug}
                            title={titleFor(entry.mediaSlug, historyMeta)}
                            poster={historyMeta.posterMap[entry.mediaSlug] ?? null}
                            className="h-[72px] w-12"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-zinc-100 group-hover:text-white">
                                {titleFor(entry.mediaSlug, historyMeta)}
                              </span>
                              {entry.episodeNumber != null && (
                                <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-400">
                                  {entry.seasonNumber != null ? `S${entry.seasonNumber}` : ""}
                                  {` · Ép. ${entry.episodeNumber}`}
                                </span>
                              )}
                            </span>
                            <span className="mt-2 flex items-center gap-2">
                              <span className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                <span
                                  className="dash-progress block h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                                  style={{ width: `${Math.max(2, percent)}%` }}
                                />
                              </span>
                              <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                                {percent}%
                              </span>
                            </span>
                            <span className="mt-1 block text-[11px] text-zinc-500">
                              {formatTime(entry.progressSeconds)} /{" "}
                              {entry.totalSeconds > 0
                                ? formatTime(entry.totalSeconds)
                                : "durée inconnue"}
                            </span>
                          </span>
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-violet-300 transition-colors group-hover:bg-violet-500 group-hover:text-white">
                            <Play className="h-4 w-4 translate-x-[1px]" />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section
              id="notifications"
              className="dash-rise w-full min-w-0 max-w-full scroll-mt-28 rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-6"
              style={{ animationDelay: "180ms" }}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Bell className="h-4 w-4 text-amber-400" />
                  Notifications
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                      {unreadCount}
                    </span>
                  )}
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    disabled={markingRead}
                    className="text-[11px] font-medium text-zinc-400 transition-colors hover:text-violet-300 disabled:opacity-50"
                  >
                    Tout lire
                  </button>
                )}
              </div>

              {notificationsLoading ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-white/5" />
                  ))}
                </div>
              ) : notifications.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-zinc-500">
                  Aucune notification pour le moment.
                </div>
              ) : (
                <ul className="space-y-1">
                  {notifications.slice(0, 5).map((item) => {
                    const body = (
                      <>
                        <span className="flex items-start gap-2">
                          <span
                            className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                              item.read ? "bg-white/15" : "bg-violet-400"
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-zinc-100">
                              {item.title}
                            </span>
                            <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-zinc-400">
                              {item.message}
                            </span>
                            <span className="mt-1 block text-[10px] text-zinc-600">
                              {relativeDate(item.createdAt)}
                            </span>
                          </span>
                        </span>
                      </>
                    );

                    return (
                      <li key={item.id}>
                        {item.link ? (
                          <Link
                            href={item.link}
                            className="block rounded-xl px-2 py-2 transition-colors hover:bg-white/5"
                          >
                            {body}
                          </Link>
                        ) : (
                          <div className="block rounded-xl px-2 py-2">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Favoris */}
          <MediaGridSection
            id="favoris"
            title="Mes favoris"
            icon={<Bookmark className="h-4 w-4 text-violet-400" />}
            count={bookmarks.length}
            loading={listsLoading}
            slugs={bookmarks}
            meta={bookmarkMeta}
            emptyText="Aucun favori pour le moment. Cliquez sur « Ajouter à mes favoris » sur la fiche d’un film ou d’une série."
            emptyAction={{ href: "/films", label: "Explorer les films" }}
            onRemove={removeBookmark}
            delay={240}
          />

          {/* Liste de souhaits */}
          <MediaGridSection
            id="souhaits"
            title="Ma liste de souhaits"
            icon={<ListPlus className="h-4 w-4 text-amber-400" />}
            count={wishlist.length}
            loading={listsLoading}
            slugs={wishlist}
            meta={wishlistMeta}
            emptyText="Aucune envie enregistrée. Cliquez sur « Ajouter à ma liste de souhaits » sur la fiche d’un titre."
            emptyAction={{ href: "/series", label: "Explorer les séries" }}
            onRemove={removeWishlist}
            delay={300}
          />

          {/* Activité + compte */}
          <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            <section
              id="activite"
              className="dash-rise w-full min-w-0 max-w-full scroll-mt-28 rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-6 lg:col-span-2"
              style={{ animationDelay: "360ms" }}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Clock className="h-4 w-4 text-violet-400" />
                  Activité récente
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {history.length} lecture{history.length > 1 ? "s" : ""}
                </span>
              </div>

              {listsLoading ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />
                  ))}
                </div>
              ) : recentActivity.length === 0 ? (
                <EmptyState
                  icon={<Film className="h-4 w-4" />}
                  text="Votre historique apparaîtra ici dès votre première lecture."
                />
              ) : (
                <ol className="relative space-y-1 border-l border-white/10 pl-4">
                  {recentActivity.map((entry) => {
                    const percent = progressPercent(entry);
                    const done = entry.completed;
                    return (
                      <li key={`${entry.mediaSlug}-${entry.seasonNumber ?? ""}-${entry.episodeNumber ?? ""}`} className="relative">
                        <span
                          className={`absolute -left-[21px] top-3 flex h-3 w-3 items-center justify-center rounded-full border-2 ${
                            done
                              ? "border-violet-500 bg-violet-500"
                              : "border-white/20 bg-[#0b1120]"
                          }`}
                        />
                        <Link
                          href={progressHref(entry)}
                          className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-white/5"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            {done ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-400" />
                            ) : (
                              <Play className="h-4 w-4 shrink-0 text-zinc-500" />
                            )}
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-medium text-zinc-200">
                                {titleFor(entry.mediaSlug, historyMeta)}
                                {entry.episodeNumber != null && (
                                  <span className="text-zinc-500">
                                    {entry.seasonNumber != null ? ` · S${entry.seasonNumber}` : ""}
                                    {` · Ép. ${entry.episodeNumber}`}
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] text-zinc-500">
                                {done ? "Terminé" : `${percent}% visionné`} ·{" "}
                                {relativeDate(entry.updatedAt)}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                            {formatTime(entry.progressSeconds)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section
              id="compte"
              className="dash-rise w-full min-w-0 max-w-full scroll-mt-28 rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-6"
              style={{ animationDelay: "420ms" }}
            >
              <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
                <UserRound className="h-4 w-4 text-violet-400" />
                Mon compte
              </h2>

              {/* Photo de profil */}
              <div className="flex flex-col items-center gap-3 mb-4">
                <div className="relative group">
                  {user.image ? (
                    <Image
                      src={user.image}
                      alt="Photo de profil"
                      width={110}
                      height={110}
                      unoptimized
                      className="h-20 w-20 sm:h-28 sm:w-28 rounded-full border border-white/10 object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-20 w-20 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-white/10 bg-white/5 text-zinc-500 text-sm sm:text-2xl font-semibold">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <label
                    htmlFor="profile-image-upload"
                    className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border border-white bg-violet-600 text-white cursor-pointer transition-colors hover:bg-violet-500 group-hover:opacity-100"
                  >
                    <input
                      id="profile-image-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={handleProfileImageUpload}
                      disabled={uploadingImage}
                    />
                    <RefreshCw className="h-4 w-4" />
                  </label>
                </div>
                {uploadingImage && (
                  <p className="text-[11px] text-zinc-500">Mise à jour en cours…</p>
                )}
              </div>

              <dl className="space-y-3 text-xs">
                <div>
                  <dt className="text-zinc-500">Adresse e-mail</dt>
                  <dd className="mt-0.5 truncate font-medium text-zinc-200">
                    {user.email}
                  </dd>
                </div>
                {user.emailVerifiedAt && (
                  <div>
                    <dt className="text-zinc-500">Adresse vérifiée le</dt>
                    <dd className="mt-0.5 font-medium text-zinc-200">
                      {formatLongDate(user.emailVerifiedAt)}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-zinc-500">Formule</dt>
                  <dd className="mt-1">
                    <PlanBadge role={user.role} />
                  </dd>
                </div>
                {memberSince && (
                  <div>
                    <dt className="text-zinc-500">Inscrit le</dt>
                    <dd className="mt-0.5 font-medium text-zinc-200">
                      {formatLongDate(memberSince)}
                    </dd>
                  </div>
                )}
                {user.image && (
                  <div>
                    <dt className="text-zinc-500">Photo de profil</dt>
                    <dd className="mt-0.5 text-[11px] text-zinc-400">
                      Image personnalisée
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-5 space-y-2">
                <div className="flex flex-col items-stretch justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePassword((value) => !value);
                      setPwdError(null);
                      setPwdSuccess(null);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-violet-500/40 hover:text-white"
                  >
                    <KeyRound className="h-4 w-4" />
                    {showChangePassword ? "Masquer" : "Changer le mot de passe"}
                  </button>
                  <Link
                    href="/mot-de-passe-oublie"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white"
                  >
                    Mot de passe oublié ?
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-transparent px-4 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-violet-500/40 hover:bg-violet-500/10 hover:text-violet-300"
                >
                  <LogOut className="h-4 w-4" />
                  Se déconnecter
                </button>
              </div>

              {errorTwoFactor && (
                <p className="mt-2 text-xs text-red-400">{errorTwoFactor}</p>
              )}

              <div className="mt-5 min-w-0 rounded-xl border border-white/10 bg-white/5 p-3 sm:p-4">
                <div className="mb-3 flex flex-col items-stretch gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-400">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">Authentification à deux facteurs (2FA)</p>
                      <p className="text-[11px] text-zinc-500">Un code à 6 chiffres sera demandé à chaque connexion</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleTwoFactor}
                    disabled={twoFactorLoading}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                      twoFactorEnabled
                        ? "bg-violet-600 text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500"
                        : "border border-white/10 bg-white/5 text-zinc-300 hover:border-violet-500/40 hover:text-white"
                    }`}
                  >
                    {twoFactorLoading ? (
                      <span className="flex items-center gap-1">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        Activation…
                      </span>
                    ) : twoFactorEnabled ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Désactiver la 2FA
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Activer la 2FA
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  {twoFactorEnabled
                    ? "La 2FA est activée sur votre compte. Vous devrez saisir un code à chaque connexion."
                    : "Activez la 2FA pour renforcer la sécurité de votre compte."}
                </p>
              </div>

              {showChangePassword && (
                <form onSubmit={submitChangePassword} className="mt-4 space-y-3 border-t border-white/10 pt-4">
                  <p className="text-[11px] leading-relaxed text-zinc-500">
                    Minimum 8 caractères, avec au moins 3 types différents
                    (minuscules, majuscules, chiffres, symboles).
                  </p>
                  <PasswordField
                    label="Mot de passe actuel"
                    value={currentPassword}
                    onChange={setCurrentPassword}
                    visible={showCurrent}
                    onToggle={() => setShowCurrent((value) => !value)}
                  />
                  <PasswordField
                    label="Nouveau mot de passe"
                    value={newPassword}
                    onChange={setNewPassword}
                    visible={showNew}
                    onToggle={() => setShowNew((value) => !value)}
                    minLength={8}
                  />
                  <PasswordField
                    label="Confirmer le mot de passe"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    visible={showConfirm}
                    onToggle={() => setShowConfirm((value) => !value)}
                    minLength={8}
                  />
                  {pwdError && <p className="text-xs text-red-400">{pwdError}</p>}
                  {pwdSuccess && (
                    <p className="text-xs text-emerald-400">{pwdSuccess}</p>
                  )}
                  <button
                    type="submit"
                    disabled={pwdLoading}
                    className="w-full rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
                  >
                    {pwdLoading ? "Enregistrement…" : "Enregistrer"}
                  </button>
                </form>
              )}
            </section>
          </div>

          {/* Premium / abonnement */}
          <section
            className="dash-rise relative w-full min-w-0 max-w-full overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-violet-700/25 via-[#121829] to-amber-600/10 p-4 sm:p-8"
            style={{ animationDelay: "480ms" }}
          >
            <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-400">
                  {isPremium ? "Abonnement" : "Passer au niveau supérieur"}
                </p>
                <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">
                  {isPremium
                    ? user.role === "SUPER_ADMIN"
                      ? "Super Administrateur"
                      : user.role === "ADMIN"
                        ? "Accès administrateur"
                        : "Pass Premium Haute Définition"
                    : "Débloquez tout le catalogue"}
                </h2>
                <p className="mt-2 max-w-xl text-sm text-zinc-400">
                  {isPremium
                    ? "Accès illimité au catalogue, aux titres exclusifs et aux résolutions 4K, sans interruption publicitaire."
                    : "Titres exclusifs, 4K et lecture sans publicité : activez le Pass Premium quand vous le souhaitez."}
                </p>
              </div>

              <div className="shrink-0">
                {isPremium ? (
                  <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    {subscriptionEnd
                      ? `Actif jusqu’au ${formatLongDate(subscriptionEnd)}`
                      : "Accès illimité actif"}
                  </span>
                ) : (
                  <Link
                    href="/premium"
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-black shadow-lg shadow-amber-500/20 transition hover:scale-[1.02] hover:bg-amber-400"
                  >
                    <Sparkles className="h-4 w-4" />
                    Activer le Pass Premium
                  </Link>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ─── Sous-composants ────────────────────────────────────────────────── */

function PlanBadge({ role }: { role: UserProfile["role"] }) {
  if (role === "ADMIN" || role === "SUPER_ADMIN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        {role === "SUPER_ADMIN" ? "SUPER ADMIN" : "ADMIN"}
      </span>
    );
  }
  if (role === "SUBSCRIBER") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        PREMIUM
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
      Compte gratuit
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  suffix,
  hint,
  tone,
  index,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  suffix?: string;
  hint?: string;
  tone: "violet" | "amber";
  index: number;
}) {
  const toneClasses =
    tone === "violet"
      ? "bg-violet-500/15 text-violet-300 ring-violet-500/20"
      : "bg-amber-500/15 text-amber-300 ring-amber-500/20";

  return (
    <div
      className="dash-rise group relative w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/10 bg-[#121829]/90 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-500/30 sm:p-5"
      style={{ animationDelay: `${60 + index * 60}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${toneClasses}`}
        >
          {icon}
        </span>
        {hint && (
          <span className="text-right text-[10px] uppercase tracking-wider text-zinc-600">
            {hint}
          </span>
        )}
      </div>
      <p className="mt-4 text-2xl font-bold tabular-nums text-white">
        {value}
        {suffix && <span className="ml-0.5 text-sm font-medium text-zinc-400">{suffix}</span>}
      </p>
      <p className="mt-0.5 text-xs text-zinc-400">{label}</p>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -bottom-10 h-16 bg-gradient-to-t from-violet-600/10 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
    </div>
  );
}

function MediaGridSection({
  id,
  title,
  icon,
  count,
  loading,
  slugs,
  meta,
  emptyText,
  emptyAction,
  onRemove,
  delay,
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  count: number;
  loading: boolean;
  slugs: string[];
  meta: MediaMetaMaps;
  emptyText: string;
  emptyAction: { href: string; label: string };
  onRemove: (slug: string) => void;
  delay: number;
}) {
  return (
    <section
      id={id}
      className="dash-rise w-full min-w-0 max-w-full scroll-mt-28 rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-6"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-base font-semibold text-white">
          {icon}
          {title}
          {!loading && count > 0 && (
            <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
              {count}
            </span>
          )}
        </h2>
        <Link
          href={id === "favoris" ? "/films" : "/series"}
          className="shrink-0 text-[11px] text-zinc-400 transition-colors hover:text-white"
        >
          Explorer →
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-white/5" />
          ))}
        </div>
      ) : slugs.length === 0 ? (
        <EmptyState icon={<Film className="h-4 w-4" />} text={emptyText} action={emptyAction} />
      ) : (
        <ul className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {slugs.map((slug) => {
            const titleText = titleFor(slug, meta);
            const poster = meta.posterMap[slug] ?? null;
            return (
              <li key={slug} className="group relative">
                <Link
                  href={slugToHref(slug)}
                  className="block overflow-hidden rounded-xl border border-white/5 bg-black/30"
                >
                  <span className="relative block aspect-[2/3] w-full">
                    {poster ? (
                      <Image
                        src={poster}
                        alt={titleText}
                        width={300}
                        height={450}
                        unoptimized={!shouldOptimizeImage(poster)}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <PosterPlaceholder title={titleText} />
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2 pt-6 text-[11px] font-medium leading-tight text-white">
                      <span className="line-clamp-2">{titleText}</span>
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => onRemove(slug)}
                  title="Retirer"
                  aria-label={`Retirer ${titleText}`}
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/60 text-zinc-300 backdrop-blur transition-opacity hover:bg-violet-600 hover:text-white focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PosterThumb({
  title,
  poster,
  className,
}: {
  slug: string;
  title: string;
  poster: string | null;
  className?: string;
}) {
  return (
    <span
      className={`relative shrink-0 overflow-hidden rounded-lg bg-zinc-800/60 ${className ?? "h-16 w-11"}`}
    >
      {poster ? (
        <Image
          src={poster}
          alt={title}
          width={120}
          height={180}
          unoptimized={!shouldOptimizeImage(poster)}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600/40 to-indigo-900/60">
          <Film className="h-4 w-4 text-white/50" />
        </span>
      )}
    </span>
  );
}

function EmptyState({
  icon,
  text,
  action,
}: {
  icon: React.ReactNode;
  text: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center">
      <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-zinc-400">
        {icon}
      </span>
      <p className="mx-auto mt-3 max-w-sm text-xs leading-relaxed text-zinc-500">{text}</p>
      {action && (
        <Link
          href={action.href}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-violet-500"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggle,
  minLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  minLength?: number;
}) {
  return (
    <div>
      <label className="text-[11px] text-zinc-400">{label}</label>
      <div className="relative mt-1">
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 pr-10 text-sm text-white outline-none transition-colors focus:border-violet-500/50"
          required
          minLength={minLength}
        />
        <PasswordVisibilityToggle
          visible={visible}
          onToggle={onToggle}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
        />
      </div>
    </div>
  );
}

function AnimatedNumber({
  value,
  decimals = 0,
}: {
  value: number;
  decimals?: number;
}) {
  const [display, setDisplay] = useState(0);
  const safeValue = Number.isFinite(value) ? value : 0;

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduceMotion ? 0 : 700;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(safeValue * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [safeValue]);

  return (
    <>
      {display.toLocaleString("fr-FR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" aria-busy="true">
      <div className="grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)]">
        <div className="hidden h-[420px] animate-pulse rounded-3xl border border-white/10 bg-[#121829]/60 lg:block" />
        <div className="space-y-6">
          <div className="h-10 w-48 animate-pulse rounded-xl bg-white/5" />
          <div className="h-48 animate-pulse rounded-3xl border border-white/10 bg-[#121829]/60" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl border border-white/10 bg-[#121829]/60" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-3xl border border-white/10 bg-[#121829]/60" />
        </div>
      </div>
      <p className="mt-6 text-center text-xs text-zinc-500">Chargement de votre espace…</p>
    </div>
  );
}

/* ─── Helpers ────────────────────────────────────────────────────────── */

function slugToHref(slug: string): string {
  return providerSlugHref(slug);
}

function progressHref(entry: PlaybackEntry): string {
  const base = slugToHref(entry.mediaSlug);
  const query = new URLSearchParams();
  if (entry.seasonNumber != null) query.set("season", String(entry.seasonNumber));
  if (entry.episodeNumber != null) query.set("ep", String(entry.episodeNumber));
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

function progressPercent(entry: PlaybackEntry): number {
  if (entry.completed) return 100;
  if (entry.totalSeconds <= 0) return 0;
  return Math.min(100, Math.max(1, Math.round((entry.progressSeconds / entry.totalSeconds) * 100)));
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function formatLongDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function relativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (diffDays <= 0) return "aujourd’hui";
  if (diffDays === 1) return "hier";
  if (diffDays < 7) return `il y a ${diffDays} j`;
  if (diffDays < 31) return `il y a ${Math.floor(diffDays / 7)} sem.`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function titleFor(slug: string, meta: MediaMetaMaps): string {
  const known = meta.titleMap[slug];
  if (known) return cleanTitle(known);
  return prettyTitle(slug);
}

function prettyTitle(slug: string): string {
  const match = slug.match(/^(partner|frenchmanga|tmdb|fstreamtv)-(movie|series|anime)-(.+)$/);
  if (match) {
    return cleanTitle(humanize(match[3]));
  }
  return cleanTitle(humanize(slug));
}

function humanize(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}
