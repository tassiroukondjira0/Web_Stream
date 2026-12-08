"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Mail, RefreshCw } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { PASSWORD_RESET_CODE_KEY, PASSWORD_RESET_EMAIL_KEY } from "@/lib/password-reset-session";

const inputClassName = "w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRequestCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible d’envoyer le code pour le moment.");
        return;
      }

      window.sessionStorage.setItem(PASSWORD_RESET_EMAIL_KEY, email.trim().toLowerCase());
      window.sessionStorage.removeItem(PASSWORD_RESET_CODE_KEY);
      router.push("/verification-mot-de-passe");
    } catch {
      setError("Une erreur réseau est survenue. Réessayez dans un instant.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      mode="login"
      title="Mot de passe oublié"
      description="Recevez un code par e-mail pour choisir un nouveau mot de passe."
    >
      <div>
        {error && (
          <div role="alert" className="mt-5 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleRequestCode} className="mt-5 space-y-3">
          <div>
            <label htmlFor="recovery-email" className="sr-only">Adresse e-mail</label>
            <div className="relative mt-1">
              <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                id="recovery-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nom@exemple.com"
                className={inputClassName}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-violet-700 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition-all hover:brightness-110 disabled:opacity-50"
          >
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : null}
            {loading ? "Envoi en cours…" : "Envoyer le code"}
            {!loading ? <ArrowRight className="h-4 w-4" /> : null}
          </button>
          <Link
            href="/connexion"
            className="flex items-center justify-center gap-1.5 pt-2 text-xs text-zinc-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à la connexion
          </Link>
        </form>
      </div>
    </AuthLayout>
  );
}