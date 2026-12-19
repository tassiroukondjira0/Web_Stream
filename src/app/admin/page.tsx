"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { shouldOptimizeImage } from "@/lib/image";
import {
  ShieldCheck,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  Download,
  Pencil,
  RefreshCw,
  Database,
  Library,
  Radio,
  Users,
  Film,
  Crown,
  Settings,
  Target,
  Search,
  X,
} from "lucide-react";
import { TrafficCharts } from "@/components/admin/TrafficCharts";
import { AdminSidebar, MobileHamburger } from "@/components/admin/AdminSidebar";
import type { TabKey } from "@/components/admin/AdminSidebar";

interface SyncRunRecord {
  id: string;
  status: string;
  pagesFetched: number;
  assetsUpserted: number;
  assetsPruned: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

interface SyncStatus {
  assets: { total: number; movies: number; series: number; animes: number };
  runs: SyncRunRecord[];
}

interface CoverageDashboardJob {
  status: "IDLE" | "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED";
  runId: string | null;
  scanned: number;
  totalAssets: number;
  matchedByTitle: number;
  matchedByVidzy: number;
  markedUnavailable: number;
  availabilityUnknown: number;
  percent: number;
  error: string | null;
  updatedAt: string | null;
}

const coverageProgressWidthClasses = [
  "w-0",
  "w-[10%]",
  "w-[20%]",
  "w-[30%]",
  "w-[40%]",
  "w-1/2",
  "w-[60%]",
  "w-[70%]",
  "w-[80%]",
  "w-[90%]",
  "w-full",
];

interface MediaRecord {
  id: string;
  title: string;
  slug: string;
  posterUrl?: string | null;
  type: string;
  accessLevel: string;
  releaseYear: number;
  durationMinutes: number | null;
  isPublished: boolean;
  rightsValidUntil: string;
  videoUrl?: string;
  episodeSources?: {
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    videoUrl: string;
  }[];
}

interface TargetedProviderAsset {
  id: string;
  externalId: string;
  title: string;
  contentType: string;
  provider: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTargetedProviderAsset(value: unknown): value is TargetedProviderAsset {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.externalId === "string" &&
    typeof value.title === "string" &&
    typeof value.contentType === "string" &&
    typeof value.provider === "string"
  );
}

export default function AdminDashboardPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminIdentity, setAdminIdentity] = useState<{
    name: string;
    email: string;
    role: string;
  } | null>(null);
  const [medias, setMedias] = useState<MediaRecord[]>([]);
  const [stats, setStats] = useState({ totalMedias: 0, published: 0, premium: 0, free: 0, partnerTotal: 0 });
  const [loading, setLoading] = useState(true);

  // Dashboard layout
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Formulaire d'ajout
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [accessLevel, setAccessLevel] = useState("FREE");
  const [releaseYear] = useState(2026);
  const [durationMinutes] = useState(15);
  const [rightsValidUntil, setRightsValidUntil] = useState("2030-12-31");
  const [message, setMessage] = useState("");

  // Import TMDB
  const [showImportModal, setShowImportModal] = useState(false);
  const [importType, setImportType] = useState<"MOVIE" | "SERIES">("MOVIE");
  const [importPages, setImportPages] = useState(1);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");

  // Synchro catalogue partenaire
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncPages, setSyncPages] = useState(2);
  const [syncing, setSyncing] = useState(false);
  const [tmdbSyncing, setTmdbSyncing] = useState(false);
  const [fstreamTvSyncing, setFstreamTvSyncing] = useState(false);
  const [coverageRunning, setCoverageRunning] = useState(false);
  const [coverageJob, setCoverageJob] = useState<CoverageDashboardJob | null>(null);
  const [syncMessage, setSyncMessage] = useState("");

  // Synchro ciblée
  const [showTargetedSync, setShowTargetedSync] = useState(false);
  const [targetedSearch, setTargetedSearch] = useState("");
  const [targetedSearchQuery, setTargetedSearchQuery] = useState("");
  const [targetedResults, setTargetedResults] = useState<TargetedProviderAsset[]>([]);
  const [targetedSelected, setTargetedSelected] = useState<Set<string>>(new Set());
  const [targetedSearching, setTargetedSearching] = useState(false);
  const [targetedSyncing, setTargetedSyncing] = useState(false);
  const [targetedMessage, setTargetedMessage] = useState("");

  // Titres partenaires (ProviderAsset) — publication contrôlée par l'admin
  interface PartnerAsset {
    id: string;
    title: string;
    provider: string;
    contentType: string;
    posterUrl: string | null;
    isPublished: boolean;
    releaseYear: number | null;
  }
  const [partnerAssets, setPartnerAssets] = useState<PartnerAsset[]>([]);
  const [partnerTotal, setPartnerTotal] = useState(0);
  const [partnerFilter, setPartnerFilter] = useState(""); // texte de recherche
  const [partnerProvider, setPartnerProvider] = useState(""); // filtre fournisseur
  const [partnerPage, setPartnerPage] = useState(1);
  const [partnerPages, setPartnerPages] = useState(1);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Édition / publication d'un média
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSlug, setEditSlug] = useState("");
  const [editVideoUrl, setEditVideoUrl] = useState("");
  const [editEpisodeSources, setEditEpisodeSources] = useState<NonNullable<MediaRecord["episodeSources"]>>([]);
  const [editEpisodeSourcesLoaded, setEditEpisodeSourcesLoaded] = useState(false);
  const [editContentType, setEditContentType] = useState("");
  const [editAccessLevel, setEditAccessLevel] = useState("FREE");
  const [editRightsUntil, setEditRightsUntil] = useState("2030-12-31");
  const [editPublished, setEditPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMessage, setEditMessage] = useState("");

  const loadData = () => {
    fetch("/api/admin/medias")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        setIsAdmin(true);
        setMedias(data.medias);
        setStats(data.stats);
        setLoading(false);
      })
      .catch(() => {
        setIsAdmin(false);
        setLoading(false);
      });

    // Historique synchro + compteurs d'assets (non bloquant).
    fetch("/api/admin/sync/partner")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) setSyncStatus({ assets: data.assets, runs: data.runs });
      })
      .catch(() => {});

    fetch("/api/admin/coverage", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.job) setCoverageJob(data.job as CoverageDashboardJob);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const user = data?.user;
        if (!active || !user) return;
        setIsSuperAdmin(user.role === "SUPER_ADMIN");
        setAdminIdentity({
          name: typeof user.name === "string" && user.name.trim() ? user.name : "Administrateur",
          email: typeof user.email === "string" ? user.email : "",
          role: user.role === "SUPER_ADMIN" ? "Super administrateur" : "Administrateur",
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Chargement des titres partenaires (publication admin) — rechargé à chaque
  // changement de filtre ou de page.
  useEffect(() => {
    const params = new URLSearchParams({ page: String(partnerPage), pageSize: "12" });
    if (partnerFilter) params.set("q", partnerFilter);
    if (partnerProvider) params.set("provider", partnerProvider);
    fetch(`/api/admin/provider-assets?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setPartnerAssets(data.items || []);
          setPartnerTotal(data.totalItems || 0);
          setPartnerPages(data.totalPages || 1);
        }
      })
      .catch(() => {});
  }, [partnerFilter, partnerProvider, partnerPage]);

  const togglePartnerPublished = async (id: string) => {
    setTogglingId(id);
    try {
      const res = await fetch("/api/admin/provider-assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setPartnerAssets((prev) =>
          prev.map((a) => (a.id === id ? { ...a, isPublished: !a.isPublished } : a)),
        );
      }
    } catch {
      // silencieux
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");

    try {
      const res = await fetch("/api/admin/medias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          slug: slug || title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          synopsis,
          accessLevel,
          releaseYear,
          durationMinutes,
          rightsValidUntil,
          isPublished: true,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setShowModal(false);
        setTitle("");
        setSlug("");
        setSynopsis("");
        setMessage("Titre ajouté au catalogue !");
        loadData();
      } else {
        setMessage(data.error || "Erreur lors de l'ajout.");
      }
    } catch {
      setMessage("Erreur réseau.");
    }
  };

  const handleDelete = async (targetSlug: string) => {
    if (!confirm(`Supprimer définitivement ${targetSlug} du catalogue ?`)) return;

    try {
      const res = await fetch(`/api/admin/medias?slug=${targetSlug}`, { method: "DELETE" });
      if (res.ok) {
        loadData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const openEdit = async (media: MediaRecord) => {
    setEditSlug(media.slug);
    setEditVideoUrl(media.videoUrl || "");
    setEditEpisodeSources([]);
    setEditEpisodeSourcesLoaded(false);
    setEditContentType(media.type);
    setEditAccessLevel(media.accessLevel || "FREE");
    setEditRightsUntil(
      media.rightsValidUntil ? media.rightsValidUntil.split("T")[0] : "2030-12-31"
    );
    setEditPublished(media.isPublished);
    setEditMessage("");
    setShowEditModal(true);
    try {
      const response = await fetch(`/api/admin/medias?slug=${encodeURIComponent(media.slug)}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Impossible de charger les sources du média.");
      }
      setEditVideoUrl(data.media.videoUrl || "");
      setEditEpisodeSources(data.media.episodeSources || []);
      setEditEpisodeSourcesLoaded(true);
    } catch (error) {
      setEditMessage(
        error instanceof Error ? error.message : "Impossible de charger les sources du média."
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setEditMessage("");

    try {
      const res = await fetch("/api/admin/medias", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: editSlug,
          videoUrl: editVideoUrl.trim(),
          ...(editEpisodeSourcesLoaded ? { episodeSources: editEpisodeSources } : {}),
          accessLevel: editAccessLevel,
          rightsValidUntil: editRightsUntil,
          isPublished: editPublished,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setShowEditModal(false);
        setMessage(data.message || "Média mis à jour.");
        loadData();
      } else {
        setEditMessage(data.message || "Erreur lors de l'enregistrement.");
      }
    } catch {
      setEditMessage("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  };

  const handleImportTmdb = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setImportMessage("");

    try {
      const res = await fetch("/api/admin/import/tmdb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: importType, pages: importPages }),
      });

      const data = await res.json();
      if (res.ok) {
        setImportMessage(data.message || "Import terminé.");
        setShowImportModal(false);
        setMessage(data.message || "Import TMDB terminé.");
        loadData();
      } else {
        setImportMessage(data.message || "Erreur lors de l'import TMDB.");
      }
    } catch {
      setImportMessage("Erreur réseau lors de l'import.");
    } finally {
      setImporting(false);
    }
  };

  const handleSyncPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncing(true);
    setSyncMessage("");

    try {
      const res = await fetch("/api/admin/sync/partner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: syncPages }),
      });

      const data = await res.json();
      if (res.ok) {
        setSyncMessage(data.message || "Synchro terminée.");
        loadData();
      } else {
        setSyncMessage(data.message || "Erreur lors de la synchro.");
      }
    } catch {
      setSyncMessage("Erreur réseau lors de la synchro.");
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncTmdb = async (e: React.FormEvent) => {
    e.preventDefault();
    setTmdbSyncing(true);
    setSyncMessage("");

    try {
      const res = await fetch("/api/admin/sync/tmdb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: syncPages }),
      });

      const data = await res.json();
      if (res.ok) {
        setSyncMessage(data.message || "Synchro TMDB terminée.");
        loadData();
      } else {
        setSyncMessage(data.message || "Erreur lors de la synchro TMDB.");
      }
    } catch {
      setSyncMessage("Erreur réseau lors de la synchro TMDB.");
    } finally {
      setTmdbSyncing(false);
    }
  };

  const handleSyncFstreamTv = async () => {
    setFstreamTvSyncing(true);
    setSyncMessage("");

    try {
      const res = await fetch("/api/admin/sync/fstreamtv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: syncPages }),
      });
      const data = await res.json();
      if (res.ok) {
        setSyncMessage(data.message || "Synchronisation FSTREAMTV terminée.");
        loadData();
      } else {
        setSyncMessage(data.message || "Erreur lors de la synchronisation FSTREAMTV.");
      }
    } catch {
      setSyncMessage("Erreur réseau lors de la synchronisation FSTREAMTV.");
    } finally {
      setFstreamTvSyncing(false);
    }
  };

  // --- Synchro ciblée ---

  const searchTargetedTitles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetedSearch.trim()) return;
    setTargetedSearching(true);
    setTargetedMessage("");
    setTargetedSearchQuery(targetedSearch.trim());

    try {
      const res = await fetch(`/api/admin/provider-assets?q=${encodeURIComponent(targetedSearch.trim())}&provider=FRENCHSTREAM&pageSize=30`);
      if (res.ok) {
        const data: unknown = await res.json();
        const items = isRecord(data) && Array.isArray(data.items)
          ? data.items.filter(isTargetedProviderAsset).map(({ id, externalId, title, contentType, provider }) => ({
              id,
              externalId,
              title,
              contentType,
              provider,
            }))
          : [];
        setTargetedResults(items);
        if (items.length === 0) {
          setTargetedMessage("Aucun titre trouvé pour cette recherche.");
        } else {
          setTargetedMessage(`${items.length} titre(s) trouvé(s). Sélectionnez les titres à synchroniser.`);
        }
      }
    } catch {
      setTargetedMessage("Erreur lors de la recherche.");
    } finally {
      setTargetedSearching(false);
    }
  };

  const toggleTargetedSelection = (externalId: string) => {
    setTargetedSelected((prev) => {
      const next = new Set(prev);
      if (next.has(externalId)) next.delete(externalId);
      else next.add(externalId);
      return next;
    });
  };

  const selectAllTargeted = () => {
    if (targetedSelected.size === targetedResults.length) {
      setTargetedSelected(new Set());
    } else {
      setTargetedSelected(new Set(targetedResults.map((r) => r.externalId)));
    }
  };

  const handleTargetedSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetedSelected.size === 0) {
      setTargetedMessage("Sélectionnez au moins un titre.");
      return;
    }
    setTargetedSyncing(true);
    setTargetedMessage("");

    try {
      const res = await fetch("/api/admin/sync/targeted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ externalIds: Array.from(targetedSelected) }),
      });
      const data = await res.json();
      if (res.ok) {
        setTargetedMessage(data.message || "Synchro ciblée terminée.");
        setTargetedSelected(new Set());
        loadData();
      } else {
        setTargetedMessage(data.message || "Erreur lors de la synchro ciblée.");
      }
    } catch {
      setTargetedMessage("Erreur réseau lors de la synchro ciblée.");
    } finally {
      setTargetedSyncing(false);
    }
  };

  const closeTargetedSync = () => {
    setShowTargetedSync(false);
    setTargetedSearch("");
    setTargetedSearchQuery("");
    setTargetedResults([]);
    setTargetedSelected(new Set());
    setTargetedMessage("");
  };

  const handleCoverage = async () => {
    setCoverageRunning(true);
    setSyncMessage("Lancement ou reprise de la couverture Vidzy...");

    try {
      let job = coverageJob;
      for (;;) {
        const res = await fetch("/api/admin/coverage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkVidzy: true }),
        });
        const data = await res.json();
        if (data?.job) {
          job = data.job as CoverageDashboardJob;
          setCoverageJob(job);
        }
        if (!res.ok && job?.status !== "FAILED") {
          setSyncMessage(data.message || "Erreur lors de la passe de couverture.");
          break;
        }

        while (job?.status === "RUNNING") {
          setSyncMessage(
            `Couverture Vidzy en cours : ${job.scanned.toLocaleString("fr-FR")} / ${job.totalAssets.toLocaleString("fr-FR")} titres.`,
          );
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const statusResponse = await fetch("/api/admin/coverage", { cache: "no-store" });
          const statusData = await statusResponse.json();
          if (!statusResponse.ok || !statusData?.job) throw new Error("État du scan inaccessible.");
          job = statusData.job as CoverageDashboardJob;
          setCoverageJob(job);
        }

        if (job?.status === "COMPLETED") {
          setSyncMessage("Couverture Vidzy terminée.");
          loadData();
          break;
        }
        if (job?.status === "FAILED") {
          setSyncMessage(job.error || "La tranche a échoué; relancez pour reprendre.");
          break;
        }
        if (job?.status !== "PAUSED") {
          setSyncMessage(data.message || "Le scan n'a pas démarré.");
          break;
        }
      }
    } catch {
      setSyncMessage("Connexion interrompue; le checkpoint est conservé. Relancez pour reprendre.");
    } finally {
      setCoverageRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-24 text-center text-sm text-zinc-400">
        Vérification des permissions administratives...
      </div>
    );
  }

  if (isAdmin === false) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/10 border border-violet-500/20 text-violet-400 mb-4">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-white">Accès Refusé</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Cette zone est strictement réservée aux administrateurs de la plateforme (Rôle ADMIN requis).
        </p>
        <div className="mt-6">
          <Link
            href="/connexion"
            className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-purple-600/30 hover:bg-purple-500"
          >
            Se connecter en tant qu&apos;Administrateur
          </Link>
        </div>
      </div>
    );
  }

  const sidebarWidth = sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-[260px]";

  return (
    <div className="relative min-h-screen bg-[#0b1120]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-48 top-0 h-[34rem] w-[34rem] rounded-full bg-violet-600/12 blur-[140px]" />
        <div className="absolute -right-48 top-[28rem] h-[30rem] w-[30rem] rounded-full bg-amber-500/[0.06] blur-[140px]" />
      </div>
      {/* Sidebar */}
      <AdminSidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        isSuperAdmin={isSuperAdmin}
      />

      {/* Main content area */}
      <div className={`relative z-10 transition-all duration-300 ${sidebarWidth}`}>
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/10 bg-[#0b1120]/80 px-4 backdrop-blur-2xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <MobileHamburger onClick={() => setMobileMenuOpen(true)} />
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
                <ShieldCheck className="h-3 w-3" />
                Administration
              </p>
              <h1 className="text-base font-bold leading-tight text-white">
                {activeTab === "overview" && "Vue d'ensemble"}
                {activeTab === "medias" && "Catalogue"}
                {activeTab === "partners" && "Partenaires"}
                {activeTab === "sync" && "Synchronisation"}
                {activeTab === "users" && "Utilisateurs"}
                {activeTab === "reviews" && "Avis"}
                {activeTab === "notifications" && "Notifications"}
                {activeTab === "settings" && "Paramètres"}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(activeTab === "overview" || activeTab === "medias") && (
              <>
                <button
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl transition-colors hover:bg-white/[0.09]"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Import TMDB</span>
                </button>
                <button
                  onClick={() => setShowModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500 transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Ajouter</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="p-4 sm:p-6 lg:p-8">
          {message && (
            <div className="mb-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-400">
              {message}
            </div>
          )}

          {/* ===== OVERVIEW TAB ===== */}
          {(activeTab === "overview") && (
            <>
              <div className="dash-rise relative mb-6 overflow-hidden rounded-3xl border border-white/10 bg-[#121829] p-5 sm:p-6">
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(124,58,237,0.28),transparent_55%),radial-gradient(90%_90%_at_100%_0%,rgba(245,158,11,0.14),transparent_60%)]"
                />
                <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                      Vue d&apos;ensemble
                    </span>
                    <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                      Bonjour, {adminIdentity?.name.split(/\s+/)[0] ?? "Administrateur"}.
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-zinc-400">
                      Suivez votre catalogue, votre audience et vos abonnements en un coup d&apos;œil.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/25 p-3 sm:min-w-[230px]">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-amber-500 text-base font-black text-white ring-2 ring-white/10">
                      {adminIdentity?.name.trim().charAt(0).toUpperCase() || "A"}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-white">
                        {adminIdentity?.name || "Administrateur"}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-zinc-400">
                        {adminIdentity?.role || "Espace administrateur"}
                      </span>
                      {adminIdentity?.email && (
                        <span className="mt-0.5 block truncate text-[10px] text-zinc-500">
                          {adminIdentity.email}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div
                  className="dash-rise group relative overflow-hidden rounded-2xl border border-white/10 bg-[#121829]/90 p-5 transition-all hover:-translate-y-0.5 hover:border-violet-500/30"
                  style={{ animationDelay: "60ms" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/20">
                      <Film className="h-5 w-5" />
                    </span>
                    <span className="text-right text-[10px] uppercase tracking-wider text-zinc-600">
                      {stats.free.toLocaleString("fr-FR")} gratuits
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums text-white">
                    {stats.totalMedias.toLocaleString("fr-FR")}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Total catalogue</p>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 -bottom-10 h-16 bg-gradient-to-t from-violet-600/10 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </div>
                <div
                  className="dash-rise group relative overflow-hidden rounded-2xl border border-white/10 bg-[#121829]/90 p-5 transition-all hover:-translate-y-0.5 hover:border-emerald-500/30"
                  style={{ animationDelay: "120ms" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/20">
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <span className="text-right text-[10px] uppercase tracking-wider text-zinc-600">
                      {stats.totalMedias > 0
                        ? Math.round((stats.published / stats.totalMedias) * 100)
                        : 0}
                      % du catalogue
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums text-white">
                    {stats.published.toLocaleString("fr-FR")}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Publications</p>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 -bottom-10 h-16 bg-gradient-to-t from-emerald-600/10 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </div>
                <div
                  className="dash-rise group relative overflow-hidden rounded-2xl border border-white/10 bg-[#121829]/90 p-5 transition-all hover:-translate-y-0.5 hover:border-fuchsia-500/30"
                  style={{ animationDelay: "180ms" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300 ring-1 ring-fuchsia-500/20">
                      <Users className="h-5 w-5" />
                    </span>
                    <span className="text-right text-[10px] uppercase tracking-wider text-zinc-600">
                      partenaires
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums text-white">
                    {stats.partnerTotal.toLocaleString("fr-FR")}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Titres partenaires</p>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 -bottom-10 h-16 bg-gradient-to-t from-fuchsia-600/10 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </div>
                <div
                  className="dash-rise group relative overflow-hidden rounded-2xl border border-white/10 bg-[#121829]/90 p-5 transition-all hover:-translate-y-0.5 hover:border-amber-500/30"
                  style={{ animationDelay: "240ms" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/20">
                      <Crown className="h-5 w-5" />
                    </span>
                    <span className="text-right text-[10px] uppercase tracking-wider text-zinc-600">
                      abonnés
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums text-white">
                    {stats.premium.toLocaleString("fr-FR")}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">Premium</p>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 -bottom-10 h-16 bg-gradient-to-t from-amber-600/10 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </div>
              </div>

              <div className="mt-5 grid gap-4 xl:grid-cols-12">
                <section
                  className="dash-rise rounded-3xl border border-white/10 bg-[#121829]/90 p-5 sm:p-6 xl:col-span-8"
                  style={{ animationDelay: "300ms" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white">Statistiques du catalogue</h3>
                      <p className="mt-1 text-[11px] text-zinc-500">État des œuvres disponibles sur CinéMax</p>
                    </div>
                    <button
                      onClick={() => setActiveTab("medias")}
                      className="shrink-0 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                    >
                      Voir le catalogue
                    </button>
                  </div>
                  <div className="mt-5 space-y-4">
                    {[
                      { label: "Œuvres publiées", value: stats.published, color: "bg-emerald-400", text: "text-emerald-300" },
                      { label: "Accès gratuit", value: stats.free, color: "bg-sky-400", text: "text-sky-300" },
                      { label: "Accès premium", value: stats.premium, color: "bg-amber-400", text: "text-amber-300" },
                    ].map((item) => {
                      const percentage = stats.totalMedias > 0
                        ? Math.round((item.value / stats.totalMedias) * 100)
                        : 0;
                      return (
                        <div key={item.label}>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="text-zinc-400">{item.label}</span>
                            <span className={`font-semibold ${item.text}`}>
                              {item.value.toLocaleString("fr-FR")}
                              <span className="ml-1 text-[10px] font-normal text-zinc-500">{percentage}%</span>
                            </span>
                          </div>
                          <div
                            className="h-2 overflow-hidden rounded-full bg-white/[0.07]"
                            role="progressbar"
                            aria-label={item.label}
                            aria-valuenow={percentage}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div className={`h-full rounded-full ${item.color} transition-[width]`} style={{ width: `${percentage}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.07] pt-4">
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-400">
                      {stats.totalMedias.toLocaleString("fr-FR")} œuvres au total
                    </span>
                    <span className="rounded-full border border-violet-400/15 bg-violet-400/[0.06] px-3 py-1.5 text-[11px] text-violet-300">
                      {stats.partnerTotal.toLocaleString("fr-FR")} titres partenaires
                    </span>
                  </div>
                </section>

                <section
                  className="dash-rise overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/90 xl:col-span-4"
                  style={{ animationDelay: "360ms" }}
                >
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-4 sm:px-5">
                    <div>
                      <h3 className="text-sm font-bold text-white">Dernières œuvres</h3>
                      <p className="mt-1 text-[11px] text-zinc-500">Ajouts récents au catalogue</p>
                    </div>
                    <button
                      onClick={() => setActiveTab("medias")}
                      className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                      aria-label="Ouvrir le catalogue"
                    >
                      <Library className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1 p-3">
                    {medias.length === 0 ? (
                      <p className="px-2 py-6 text-center text-xs text-zinc-500">Aucune œuvre dans le catalogue.</p>
                    ) : medias.slice(0, 4).map((media) => (
                      <Link
                        key={media.id}
                        href={`/films/${media.slug}`}
                        className="flex min-w-0 items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/[0.045]"
                      >
                        <Image
                          src={media.posterUrl || "/placeholder-poster.svg"}
                          alt=""
                          width={40}
                          height={56}
                          unoptimized={!shouldOptimizeImage(media.posterUrl || "/placeholder-poster.svg")}
                          className="h-14 w-10 shrink-0 rounded-lg bg-zinc-800 object-cover"
                          loading="lazy"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-zinc-100">{media.title}</span>
                          <span className="mt-1 block text-[10px] text-zinc-500">
                            {media.type === "SERIES" ? "Série" : media.type === "ANIME" ? "Animé" : "Film"}
                            {media.releaseYear ? ` · ${media.releaseYear}` : ""}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold ${
                          media.isPublished ? "bg-emerald-400/10 text-emerald-300" : "bg-white/[0.06] text-zinc-500"
                        }`}>
                          {media.isPublished ? "Publié" : "Brouillon"}
                        </span>
                      </Link>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-t border-white/[0.07] p-3">
                    <button
                      onClick={() => setShowModal(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-violet-500"
                    >
                      <Plus className="h-3.5 w-3.5" /> Ajouter
                    </button>
                    <button
                      onClick={() => setShowImportModal(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.09] bg-white/[0.035] px-3 py-2.5 text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" /> Importer
                    </button>
                  </div>
                </section>
              </div>

              <div className="mt-8">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-white">Trafic & audience</h2>
                    <p className="mt-1 text-xs text-zinc-500">Les tendances de fréquentation et d’abonnement</p>
                  </div>
                </div>
                <TrafficCharts />
              </div>
            </>
          )}

          {/* ===== MEDIAS TAB ===== */}
          {(activeTab === "medias") && (
            <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/90">
              <div className="border-b border-white/[0.06] px-5 py-4">
                <h2 className="text-base font-bold text-white">Œuvres sous gestion légale</h2>
                <p className="mt-0.5 text-[11px] text-zinc-500">{medias.length} titre(s) dans le catalogue local</p>
              </div>

        <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
          <table className="w-full min-w-[720px] text-left text-xs text-zinc-300">
            <thead className="bg-black/30 text-zinc-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3.5">Titre & Slug</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Accès</th>
                <th className="px-5 py-3.5">Statut</th>
                <th className="px-5 py-3.5">Droits jusqu&apos;au</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {medias.map((m) => (
                <tr key={m.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-5 py-4 font-medium text-white">
                    <div>{m.title}</div>
                    <div className="text-[11px] text-zinc-500 font-mono break-all">/films/{m.slug}</div>
                  </td>
                  <td className="px-5 py-4">{m.type}</td>
                  <td className="px-5 py-4">
                    {m.accessLevel === "PREMIUM" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-400">
                        PREMIUM
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                        GRATUIT
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {m.isPublished ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Publié
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        Brouillon
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 font-mono text-[11px] text-zinc-400">
                    {new Date(m.rightsValidUntil) < new Date() ? (
                      <span className="text-violet-400 font-semibold flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Expiré
                      </span>
                    ) : (
                      m.rightsValidUntil.split("T")[0]
                    )}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/films/${m.slug}`}
                        className="inline-flex p-1.5 rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white"
                        title="Voir la fiche"
                      >
                        <Eye className="h-4 w-4" />
                      </Link>
                      <button
                        onClick={() => openEdit(m)}
                        className="inline-flex p-1.5 rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white"
                        title="Éditer / Publier"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(m.slug)}
                        className="inline-flex p-1.5 rounded-lg text-zinc-400 hover:bg-violet-500/10 hover:text-violet-400"
                        title="Supprimer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
          )}

          {/* ===== SYNC TAB ===== */}
          {(activeTab === "sync" && isSuperAdmin) && (
            <div className="space-y-6">
              {/* Sync controls */}
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/90">
                <div className="flex flex-col gap-3 border-b border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Database className="h-4 w-4 text-purple-400" />
                      Synchronisation catalogue
                    </h2>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {syncStatus
                        ? `${syncStatus.assets.total} asset(s) — ${syncStatus.assets.movies} films, ${syncStatus.assets.series} séries, ${syncStatus.assets.animes} animés`
                        : "Chargement..."}
                    </p>
                  </div>
                  <form onSubmit={handleSyncPartner} className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="text-zinc-400">
                      Pages
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={syncPages}
                        onChange={(e) => setSyncPages(Math.min(Math.max(Number(e.target.value) || 1, 1), 20))}
                        className="ml-2 w-16 rounded-xl border border-white/10 bg-black/50 p-2 text-white"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={syncing}
                      className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 font-semibold text-white hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                      {syncing ? "En cours..." : "Synchro"}
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncTmdb}
                      disabled={tmdbSyncing}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-800 px-4 py-2 font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`h-4 w-4 ${tmdbSyncing ? "animate-spin" : ""}`} />
                      {tmdbSyncing ? "En cours…" : "TMDB"}
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncFstreamTv}
                      disabled={fstreamTvSyncing}
                      className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`h-4 w-4 ${fstreamTvSyncing ? "animate-spin" : ""}`} />
                      {fstreamTvSyncing ? "En cours…" : "FSTREAMTV"}
                    </button>
                    <button
                      type="button"
                      onClick={handleCoverage}
                      disabled={coverageRunning}
                      className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 font-semibold text-amber-400 hover:bg-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Radio className={`h-4 w-4 ${coverageRunning ? "animate-spin" : ""}`} />
                      {coverageRunning
                        ? "Vérif..."
                        : coverageJob?.status === "COMPLETED"
                          ? "Relancer Vidzy"
                          : coverageJob?.scanned
                            ? "Reprendre Vidzy"
                            : "Vidzy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTargetedSync(true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2 font-semibold text-violet-300 hover:bg-violet-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Target className="h-4 w-4" />
                      Ciblée
                    </button>
                  </form>
                </div>

                {syncMessage && (
                  <div className="mx-5 mt-4 rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-zinc-300">
                    {syncMessage}
                  </div>
                )}
                {coverageJob && coverageJob.totalAssets > 0 && (
                  <div className="mx-5 mt-3 rounded-xl border border-amber-500/15 bg-amber-500/[0.04] p-3 text-xs text-zinc-300">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Couverture Vidzy : {coverageJob.scanned.toLocaleString("fr-FR")} / {coverageJob.totalAssets.toLocaleString("fr-FR")} ({coverageJob.percent} %)
                      </span>
                      <span className="text-zinc-500">
                        {coverageJob.matchedByVidzy.toLocaleString("fr-FR")} trouvés · {coverageJob.availabilityUnknown.toLocaleString("fr-FR")} à vérifier
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full bg-amber-400 transition-[width] ${coverageProgressWidthClasses[Math.min(10, Math.floor(coverageJob.percent / 10))]}`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sync history table */}
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/90">
                <div className="border-b border-white/[0.06] px-5 py-4">
                  <h2 className="text-base font-bold text-white">Historique des synchronisations</h2>
                </div>
                <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
                  <table className="w-full min-w-[640px] text-left text-xs text-zinc-300">
                    <thead className="bg-black/30 text-zinc-400 uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="px-5 py-3.5">Démarré le</th>
                        <th className="px-5 py-3.5">Statut</th>
                        <th className="px-5 py-3.5">Pages</th>
                        <th className="px-5 py-3.5">À jour</th>
                        <th className="px-5 py-3.5">Purgés</th>
                        <th className="px-5 py-3.5">Erreur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {!syncStatus || syncStatus.runs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-5 py-4 text-zinc-500">
                            Aucune synchronisation enregistrée.
                          </td>
                        </tr>
                      ) : (
                        syncStatus.runs.map((r) => (
                          <tr key={r.id} className="hover:bg-white/[0.02] transition-colors">
                            <td className="px-5 py-3 font-mono text-[11px] text-zinc-400">
                              {new Date(r.startedAt).toLocaleString("fr-FR")}
                            </td>
                            <td className="px-5 py-3">
                              {r.status === "SUCCESS" ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Succès
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-violet-400">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  {r.status}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3">{r.pagesFetched}</td>
                            <td className="px-5 py-3">{r.assetsUpserted}</td>
                            <td className="px-5 py-3">{r.assetsPruned}</td>
                            <td className="px-5 py-3 max-w-xs truncate text-zinc-500" title={r.error || ""}>
                              {r.error || "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ===== PARTNERS TAB ===== */}
          {(activeTab === "partners" && isSuperAdmin) && (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                    <Library className="h-5 w-5 text-violet-400" />
                    Titres partenaires
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    {partnerTotal.toLocaleString("fr-FR")} titre(s). Masquer un titre le retire des grilles publiques.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={partnerFilter}
                    onChange={(e) => {
                      setPartnerFilter(e.target.value);
                      setPartnerPage(1);
                    }}
                    placeholder="Rechercher…"
                    className="w-44 rounded-xl border border-white/10 bg-black/50 p-2 text-xs text-white placeholder:text-zinc-500"
                  />
                  <select
                    value={partnerProvider}
                    onChange={(e) => {
                      setPartnerProvider(e.target.value);
                      setPartnerPage(1);
                    }}
                    className="rounded-xl border border-white/10 bg-black/50 p-2 text-xs text-white"
                  >
                    <option value="">Tous</option>
                    <option value="FRENCHSTREAM">Partenaire</option>
                    <option value="FRENCHMANGA">French-Manga</option>
                    <option value="FSTREAMTV">FSTREAMTV</option>
                    <option value="TMDB">TMDB</option>
                  </select>
                </div>
              </div>

              {partnerAssets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-xs text-zinc-500">
                  Aucun titre partenaire. Lancez une synchro.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {partnerAssets.map((a) => (
                    <div
                      key={a.id}
                      className={`flex items-center gap-3 rounded-2xl border p-3 ${
                        a.isPublished
                          ? "border-white/10 bg-[#121829]/90"
                          : "border-amber-500/20 bg-amber-500/5"
                      }`}
                    >
                      <Image
                        src={a.posterUrl || "/placeholder-poster.svg"}
                        alt=""
                        width={44}
                        height={64}
                        unoptimized={!shouldOptimizeImage(a.posterUrl || "/placeholder-poster.svg")}
                        className="h-16 w-11 flex-shrink-0 rounded-lg object-cover bg-zinc-800"
                        loading="lazy"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white" title={a.title}>
                          {a.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {a.provider} · {a.contentType}
                          {a.releaseYear ? ` · ${a.releaseYear}` : ""}
                        </p>
                        <span
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            a.isPublished
                              ? "bg-emerald-500/10 text-emerald-400"
                              : "bg-amber-500/10 text-amber-400"
                          }`}
                        >
                          {a.isPublished ? "Publié" : "Masqué"}
                        </span>
                      </div>
                      <button
                        onClick={() => togglePartnerPublished(a.id)}
                        disabled={togglingId === a.id}
                        title={a.isPublished ? "Masquer" : "Publier"}
                        className={`flex-shrink-0 rounded-lg p-2 transition-colors disabled:opacity-50 ${
                          a.isPublished
                            ? "text-zinc-400 hover:bg-white/5 hover:text-amber-400"
                            : "text-amber-400 hover:bg-emerald-500/10 hover:text-emerald-400"
                        }`}
                      >
                        {togglingId === a.id ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : a.isPublished ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {partnerPages > 1 && (
                <div className="mt-4 flex items-center justify-center gap-3">
                  <button
                    onClick={() => setPartnerPage((p) => Math.max(1, p - 1))}
                    disabled={partnerPage <= 1}
                    className="rounded-lg border border-white/10 bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Précédent
                  </button>
                  <span className="text-xs text-zinc-500">
                    Page {partnerPage} / {partnerPages}
                  </span>
                  <button
                    onClick={() => setPartnerPage((p) => Math.min(partnerPages, p + 1))}
                    disabled={partnerPage >= partnerPages}
                    className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Suivant
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ===== PLACEHOLDER TABS ===== */}
          {(activeTab === "users" || activeTab === "reviews" || activeTab === "notifications" || activeTab === "settings") && (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-black/20 p-16 text-center">
              <Settings className="mb-4 h-12 w-12 text-zinc-600" />
              <h3 className="text-lg font-bold text-zinc-400">
                {activeTab === "users" && "Gestion des utilisateurs"}
                {activeTab === "reviews" && "Gestion des avis"}
                {activeTab === "notifications" && "Notifications"}
                {activeTab === "settings" && "Paramètres"}
              </h3>
              <p className="mt-2 max-w-sm text-xs text-zinc-600">
                Cette section est accessible via le menu latéral ou directement à l&#39;URL correspondante.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* Modal d'édition / publication */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#121829] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-1">Éditer &amp; publier</h3>
            <p className="text-xs text-zinc-400 mb-4 font-mono">/{editSlug}</p>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              {editContentType !== "SERIES" && (
                <div>
                  <label className="block text-zinc-300 mb-1">URL de lecture du média</label>
                  <input
                    type="url"
                    value={editVideoUrl}
                    onChange={(e) => setEditVideoUrl(e.target.value)}
                    placeholder="https://votre-domaine/film.m3u8"
                    className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                  />
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Fichier vidéo direct (MP4/WebM) ou playlist HLS (.m3u8), dont vous détenez les droits.
                  </p>
                </div>
              )}

              {editEpisodeSources.length > 0 && (
                <fieldset className="max-h-64 space-y-3 overflow-y-auto rounded-xl border border-white/10 p-3">
                  <legend className="px-1 text-zinc-300">Sources des épisodes</legend>
                  {editEpisodeSources.map((episode, index) => (
                    <label
                      key={`${episode.seasonNumber}-${episode.episodeNumber}`}
                      className="block"
                    >
                      <span className="mb-1 block text-zinc-400">
                        Saison {episode.seasonNumber}, épisode {episode.episodeNumber} — {episode.title}
                      </span>
                      <input
                        type="url"
                        value={episode.videoUrl}
                        onChange={(event) =>
                          setEditEpisodeSources((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, videoUrl: event.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="https://votre-domaine/episode.m3u8"
                        className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                      />
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300 mb-1">Niveau d&apos;accès</label>
                  <select
                    value={editAccessLevel}
                    onChange={(e) => setEditAccessLevel(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                  >
                    <option value="FREE">Gratuit</option>
                    <option value="PREMIUM">Premium</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-300 mb-1">Validité des droits</label>
                  <input
                    type="date"
                    value={editRightsUntil}
                    onChange={(e) => setEditRightsUntil(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-3 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editPublished}
                  onChange={(e) => setEditPublished(e.target.checked)}
                  className="h-4 w-4 accent-violet-600"
                />
                Publier cette fiche (visible publiquement)
              </label>

              {editMessage && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-300">
                  {editMessage}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300 hover:bg-zinc-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving || !editEpisodeSourcesLoaded}
                  className="rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal d'import TMDB */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#121829] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-1">Importer depuis TMDB</h3>
            <p className="text-xs text-zinc-400 mb-4">
              Récupère les métadonnées et affiches officielles. Les fiches sont créées en <span className="text-amber-400 font-semibold">brouillon</span> : vous devrez ajouter une vidéo licenciée puis publier.
            </p>
            <form onSubmit={handleImportTmdb} className="space-y-4 text-xs">
              <div>
                <label className="block text-zinc-300 mb-1">Type de contenu</label>
                <select
                  value={importType}
                  onChange={(e) => setImportType(e.target.value as "MOVIE" | "SERIES")}
                  className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                >
                  <option value="MOVIE">Films populaires</option>
                  <option value="SERIES">Séries (avec saisons &amp; épisodes)</option>
                </select>
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Nombre de pages (20 titres/page)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={importPages}
                  onChange={(e) => setImportPages(Math.min(Math.max(Number(e.target.value) || 1, 1), 5))}
                  className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                />
                <p className="mt-1 text-[11px] text-zinc-500">Maximum 5 pages. Pour les séries, chaque fiche déclenche aussi l&apos;import des saisons/épisodes.</p>
              </div>

              {importMessage && (
                <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-zinc-300">
                  {importMessage}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300 hover:bg-zinc-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={importing}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download className="h-4 w-4" />
                  {importing ? "Import en cours..." : "Lancer l'import"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de synchro ciblée */}
      {showTargetedSync && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-3xl border border-white/10 bg-[#121829] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Target className="h-5 w-5 text-violet-400" />
                  Synchronisation ciblée
                </h3>
                <p className="mt-1 text-xs text-zinc-500">
                  Recherchez un ou plusieurs titres et lancez la synchro uniquement pour ceux-ci.
                </p>
              </div>
              <button
                onClick={closeTargetedSync}
                className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Recherche */}
            <form onSubmit={searchTargetedTitles} className="mb-4 flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={targetedSearch}
                  onChange={(e) => setTargetedSearch(e.target.value)}
                  placeholder="Rechercher un titre (ex: Oppenheimer, Avatar...)"
                  className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500/50 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={targetedSearching || !targetedSearch.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {targetedSearching ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Rechercher
              </button>
            </form>

            {/* Message */}
            {targetedMessage && (
              <div className={`mb-4 rounded-xl border p-3 text-xs ${
                targetedSyncing
                  ? "border-violet-500/30 bg-violet-500/10 text-violet-300"
                  : targetedMessage.includes("terminée")
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-white/10 bg-black/40 text-zinc-300"
              }`}>
                {targetedSyncing && "Synchronisation en cours..."}
                {!targetedSyncing && targetedMessage}
              </div>
            )}

            {/* Résultats */}
            {targetedResults.length > 0 && (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">
                    {targetedSelected.size} / {targetedResults.length} sélectionné(s)
                  </span>
                  <button
                    type="button"
                    onClick={selectAllTargeted}
                    className="text-xs text-violet-400 hover:text-violet-300"
                  >
                    {targetedSelected.size === targetedResults.length ? "Tout désélectionner" : "Tout sélectionner"}
                  </button>
                </div>

                <div className="max-h-60 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] p-2">
                  {targetedResults.map((item) => {
                    const isSelected = targetedSelected.has(item.externalId);
                    return (
                      <button
                        key={item.externalId}
                        type="button"
                        onClick={() => toggleTargetedSelection(item.externalId)}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? "bg-violet-600/20 text-violet-200"
                            : "text-zinc-300 hover:bg-white/5"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border ${
                            isSelected
                              ? "border-violet-400 bg-violet-500 text-white"
                              : "border-zinc-600"
                          }`}
                        >
                          {isSelected && <CheckCircle2 className="h-3 w-3" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm">{item.title}</span>
                        <span className="flex-shrink-0 rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-zinc-500">
                          {item.contentType}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Bouton de synchro */}
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeTargetedSync}
                    className="rounded-xl border border-white/10 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleTargetedSync}
                    disabled={targetedSyncing || targetedSelected.size === 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RefreshCw className={`h-4 w-4 ${targetedSyncing ? "animate-spin" : ""}`} />
                    {targetedSyncing
                      ? "Synchro en cours..."
                      : `Synchroniser (${targetedSelected.size})`}
                  </button>
                </div>
              </>
            )}

            {/* Pas encore recherché */}
            {!targetedSearchQuery && targetedResults.length === 0 && !targetedMessage && (
              <div className="py-10 text-center">
                <Search className="mx-auto h-8 w-8 text-zinc-700" />
                <p className="mt-3 text-sm text-zinc-500">
                  Tapez le nom d&apos;un titre pour commencer la recherche.
                </p>
                <p className="mt-1 text-xs text-zinc-600">
                  Vous pouvez aussi entrer un ID numérique directement.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal d'ajout */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#121829] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-4">Ajouter un nouveau média</h3>
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div>
                <label className="block text-zinc-300 mb-1">Titre de l&apos;œuvre</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Le Chant de la Forêt"
                  className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Slug URL (laisser vide pour auto)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="le-chant-de-la-foret"
                  className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Synopsis</label>
                <textarea
                  required
                  rows={3}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder="Court résumé de l'œuvre..."
                  className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300 mb-1">Niveau d&apos;accès</label>
                  <select
                    value={accessLevel}
                    onChange={(e) => setAccessLevel(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                  >
                    <option value="FREE">Gratuit</option>
                    <option value="PREMIUM">Premium (Abonnés)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-300 mb-1">Validité des droits</label>
                  <input
                    type="date"
                    value={rightsValidUntil}
                    onChange={(e) => setRightsValidUntil(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300 hover:bg-zinc-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
