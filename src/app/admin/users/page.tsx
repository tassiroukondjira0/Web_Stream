"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Users, ArrowLeft } from "lucide-react";

interface User {
  id: string;
  name: string | null;
  email: string;
  role: "USER" | "SUBSCRIBER" | "ADMIN" | "SUPER_ADMIN";
  createdAt: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/users");
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Erreur");
        if (active) setUsers(data.users);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Erreur");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const changeRole = async (userId: string, role: string) => {
    try {
      const res = await fetch("/api/admin/users/role", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data?.error || "Erreur");
        return;
      }
      window.location.reload();
    } catch {
      alert("Erreur réseau");
    }
  };

  return (
    <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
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
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-white sm:text-3xl">
            <Users className="h-6 w-6 text-amber-400" />
            Gestion des utilisateurs
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {loading ? "Chargement…" : `${users.length} compte${users.length > 1 ? "s" : ""} enregistré${users.length > 1 ? "s" : ""}`}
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

      {error && (
        <div className="mb-4 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-white/5" />
          ))}
        </div>
      ) : (
        <div className="dash-rise overflow-x-auto rounded-3xl border border-white/10 bg-[#121829]/90" style={{ animationDelay: "80ms" }}>
          <table className="w-full text-sm">
            <thead className="bg-black/25 text-[11px] uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Nom</th>
                <th className="px-4 py-3 text-left font-medium">Email</th>
                <th className="px-4 py-3 text-left font-medium">Rôle</th>
                <th className="px-4 py-3 text-left font-medium">Inscrit le</th>
                <th className="px-4 py-3 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {users.map((u) => (
                <tr key={u.id} className="transition-colors hover:bg-white/[0.03]">
                  <td className="px-4 py-3 text-white">{u.name || "—"}</td>
                  <td className="px-4 py-3 text-zinc-300">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                      u.role === "SUPER_ADMIN" ? "bg-fuchsia-500/20 text-fuchsia-300" :
                      u.role === "ADMIN" ? "bg-amber-500/20 text-amber-300" :
                      u.role === "SUBSCRIBER" ? "bg-violet-500/20 text-violet-300" :
                      "bg-white/5 text-zinc-400"
                    }`}>
                      {u.role === "SUPER_ADMIN" && <ShieldCheck className="h-3 w-3" />}
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {new Date(u.createdAt).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="px-4 py-3">
                    {u.role !== "SUPER_ADMIN" && (
                      <select
                        value={u.role}
                        onChange={(e) => changeRole(u.id, e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#0b1120] px-2 py-1.5 text-xs text-white outline-none transition-colors focus:border-violet-500/50"
                      >
                        <option value="USER">USER</option>
                        <option value="SUBSCRIBER">SUBSCRIBER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}