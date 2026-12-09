"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { AdminNotifications } from "@/components/admin/AdminNotifications";

interface SessionUser {
  role: "USER" | "SUBSCRIBER" | "ADMIN" | "SUPER_ADMIN";
}

export default function AdminNotificationsPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted) setUser(data?.user ?? null);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && (!user || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN"))) {
      router.replace("/connexion");
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="text-zinc-400">Chargement…</p>
      </div>
    );
  }

  return (
    <div className="relative mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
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
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
            Centre de notifications
          </h1>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-500">
            Envoyez une notification in-app à tous vos utilisateurs, aux abonnés Premium,
            ou une push notification uniquement aux appareils mobiles.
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
      <AdminNotifications />
    </div>
  );
}



