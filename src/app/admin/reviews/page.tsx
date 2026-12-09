"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, Trash2, ArrowLeft } from "lucide-react";

interface AdminReview {
  id: string;
  mediaSlug: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  userId: string;
  userName: string;
  userEmail: string;
}

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch("/api/admin/reviews");
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Erreur");
      setReviews(data.reviews || []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    }
  };

  useEffect(() => {
    // Initial data fetch — standard pattern for client-side data loading
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  const remove = async (id: string) => {
    if (!confirm("Supprimer cet avis ?")) return;
    try {
      const res = await fetch("/api/admin/reviews", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Suppression impossible");
      await load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Erreur");
    }
  };

  return (
    <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[radial-gradient(70%_100%_at_50%_0%,rgba(124,58,237,0.18),transparent_70%)]"
      />
      <div className="dash-rise mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
            Administration
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Avis des utilisateurs</h1>
          <p className="mt-1 text-xs text-zinc-500">
            {reviews.length} avis publié{reviews.length > 1 ? "s" : ""} sur le catalogue
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121829] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour au dashboard
        </Link>
      </div>

      {error ? (
        <p className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-400">{error}</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 px-6 py-14 text-center text-sm text-zinc-500">
          Aucun avis pour le moment.
        </div>
      ) : (
        <ul className="space-y-4">
          {reviews.map((r) => (
            <li key={r.id} className="dash-rise rounded-3xl border border-white/10 bg-[#121829]/90 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-white">{r.userName}</span>
                  <span className="ml-2 text-xs text-zinc-500">{r.userEmail}</span>
                  <span className="ml-2 text-xs text-zinc-500">· {r.mediaSlug}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-zinc-600"}`}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => remove(r.id)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-400"
                    aria-label="Supprimer l'avis"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {r.comment && <p className="mt-2 text-sm text-zinc-300">{r.comment}</p>}
              <p className="mt-2 text-[10px] text-zinc-500">
                {new Date(r.createdAt).toLocaleString("fr-FR")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
