"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, Send, Users, Star, Smartphone, Mail, History } from "lucide-react";

type Target = "ALL" | "SUBSCRIBERS" | "MOBILE_APP" | "NEWSLETTER";
type AnnouncementType = "NOUVEAUTE" | "ANNONCE";

interface NotificationBroadcast {
  id: string;
  senderName: string;
  senderEmail: string;
  title: string;
  message: string;
  target: Target;
  type: AnnouncementType;
  recipientCount: number;
  pushCount: number;
  newsletterSentCount: number;
  newsletterFailedCount: number;
  createdAt: string;
}

export function AdminNotifications() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [target, setTarget] = useState<Target>("ALL");
  const [announcementType, setAnnouncementType] = useState<AnnouncementType>("NOUVEAUTE");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<NotificationBroadcast[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/admin/notifications", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Historique indisponible.");
      setHistory(data.broadcasts || []);
      setHistoryError(null);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Historique indisponible.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/notifications", { credentials: "include" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Historique indisponible.");
        return data;
      })
      .then((data) => {
        if (active) setHistory(data.broadcasts || []);
      })
      .catch((err) => {
        if (active) setHistoryError(err instanceof Error ? err.message : "Historique indisponible.");
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  // Pré-remplir au chargement initial (type Nouveautés par défaut)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnnouncementType("NOUVEAUTE");
    setTitle("Nouveaux titres disponibles");
    setMessage("De nouveaux films et series ont ete ajoutes au catalogue. Venez les decouvrir !");
    setLink("/nouveautes");
  }, []);



  // Quand le type d'annonce change, pré-remplir les champs avec des valeurs par défaut
  const handleTypeChange = (newType: AnnouncementType) => {
    setAnnouncementType(newType);
    if (newType === "NOUVEAUTE") {
      setTitle("Nouveaux titres disponibles");
      setMessage("De nouveaux films et séries ont été ajoutés au catalogue. Venez les découvrir !");
      setLink("/nouveautes");
    } else {
      setTitle("");
      setMessage("");
      setLink("");
    }
  };
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          link: link.trim() || undefined,
          target,
          type: announcementType,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erreur lors de l'envoi");
      }

      setResult(data.message || `${data.count} notification(s) envoyée(s)`);
      setTitle("");
      setMessage("");
      setLink("");
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'envoi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dash-rise rounded-3xl border border-white/10 bg-[#121829]/90 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-white/10 px-6 py-4">
        <Bell className="h-5 w-5 text-violet-400" />
        <h2 className="text-lg font-semibold text-white">Notifications &amp; campagnes</h2>
        <span className="ml-auto text-xs text-zinc-500">Envoyer aux utilisateurs</span>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm text-zinc-300 mb-1">
              {announcementType === "NOUVEAUTE" ? "Titre de la nouveauté" : "Titre de l'annonce"}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={120}
              placeholder={announcementType === "NOUVEAUTE" ? "Ex: Nouveau film ajouté" : "Ex: Maintenance prévue"}
              className="w-full rounded-xl border border-white/10 bg-[#0b1120]/60 px-3 py-2 text-white outline-none transition-colors focus:border-violet-500/60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm text-zinc-300 mb-1">
              {announcementType === "NOUVEAUTE" ? "Message de la nouveauté" : "Message de l'annonce"}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              rows={3}
              maxLength={500}
              placeholder={announcementType === "NOUVEAUTE" ? "Message à afficher dans la cloche de notification" : "Message à afficher aux utilisateurs"}
              className="w-full rounded-xl border border-white/10 bg-[#0b1120]/60 px-3 py-2 text-white outline-none transition-colors focus:border-violet-500/60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm text-zinc-300 mb-1">
              {announcementType === "NOUVEAUTE" ? "Lien vers la nouveauté" : "Lien (optionnel)"}
            </label>
            <input
              type="text"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={announcementType === "NOUVEAUTE" ? "Ex: /nouveautes ou /film/123" : "Ex: /premium ou /aide"}
              className="w-full rounded-xl border border-white/10 bg-[#0b1120]/60 px-3 py-2 text-white outline-none transition-colors focus:border-violet-500/60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm text-zinc-300 mb-2">Type d&apos;annonce</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleTypeChange("NOUVEAUTE")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  announcementType === "NOUVEAUTE"
                    ? "bg-emerald-600 text-white"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                🎬 Nouveautés
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("ANNONCE")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  announcementType === "ANNONCE"
                    ? "bg-violet-600 text-white"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                📢 Autre annonce
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {announcementType === "NOUVEAUTE"
                ? "Annonce de nouveaux titres ajoutés au catalogue"
                : "Annonce générale (maintenance, événement, etc.)"}
            </p>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm text-zinc-300 mb-2">Destinataires</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTarget("ALL")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  target === "ALL"
                    ? "bg-violet-600 text-white"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Users className="h-4 w-4" />
                Tous les utilisateurs
              </button>
              <button
                type="button"
                onClick={() => setTarget("SUBSCRIBERS")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  target === "SUBSCRIBERS"
                    ? "bg-amber-500 text-black"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Star className="h-4 w-4" />
                Abonnés Premium uniquement
              </button>
              <button
                type="button"
                onClick={() => setTarget("MOBILE_APP")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  target === "MOBILE_APP"
                    ? "bg-sky-600 text-white"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Smartphone className="h-4 w-4" />
                Utilisateurs Appli mobile
              </button>
              <button
                type="button"
                onClick={() => setTarget("NEWSLETTER")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm ${
                  target === "NEWSLETTER"
                    ? "bg-emerald-600 text-white"
                    : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Mail className="h-4 w-4" />
                Newsletter
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {target === "ALL"
                ? "Tous les comptes (admins inclus), sauf vous. Un digest newsletter indépendant est envoyé chaque semaine."
                : target === "SUBSCRIBERS"
                ? "Seuls les abonnés Premium (site web + appli mobile)"
                : target === "MOBILE_APP"
                ? "Tous les appareils mobiles enregistrés, sauf le vôtre (push uniquement)"
                : "E-mail envoyé aux personnes inscrites à la newsletter."}
            </p>
          </div>
        </div>

        {result && <div className="rounded-xl bg-emerald-500/10 text-emerald-400 px-4 py-2 text-sm">{result}</div>}
        {error && <div className="rounded-xl bg-rose-500/10 text-rose-400 px-4 py-2 text-sm">{error}</div>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || !title.trim() || !message.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? "Envoi en cours..." : "Envoyer la notification"}
          </button>
        </div>
      </form>

      <section className="border-t border-white/10 px-6 py-5">
        <div className="mb-4 flex items-center gap-2">
          <History className="h-5 w-5 text-violet-400" />
          <h3 className="text-base font-semibold text-white">Historique des envois</h3>
        </div>
        {historyLoading ? (
          <p className="text-sm text-zinc-400">Chargement de l&apos;historique…</p>
        ) : historyError ? (
          <p className="text-sm text-rose-400">{historyError}</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-zinc-400">Aucune annonce envoyée pour le moment.</p>
        ) : (
          <ul className="space-y-3">
            {history.map((item) => (
              <li key={item.id} className="rounded-xl border border-white/10 bg-black/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{item.title}</p>
                    <p className="mt-1 text-xs text-zinc-400">{item.message}</p>
                  </div>
                  <time className="text-xs text-zinc-500">
                    {new Date(item.createdAt).toLocaleString("fr-FR")}
                  </time>
                </div>
                <p className="mt-3 text-xs text-zinc-500">
                  Par {item.senderName} · {item.recipientCount} compte(s) ciblé(s) · {item.pushCount} push · {item.newsletterSentCount} e-mail(s) newsletter envoyé(s)
                  {item.newsletterFailedCount > 0 ? ` · ${item.newsletterFailedCount} échec(s) e-mail` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
