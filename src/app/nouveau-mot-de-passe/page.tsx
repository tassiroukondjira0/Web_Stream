"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, RefreshCw } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";
import {
  getPasswordResetClientSnapshot,
  getPasswordResetCodeSnapshot,
  getPasswordResetEmailSnapshot,
  getPasswordResetServerClientSnapshot,
  getPasswordResetSessionServerSnapshot,
  PASSWORD_RESET_CODE_KEY,
  PASSWORD_RESET_EMAIL_KEY,
  subscribeToPasswordResetSession,
} from "@/lib/password-reset-session";

const inputClassName = "w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-12 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70";

export default function NewPasswordPage() {
  const router = useRouter();
  const email = useSyncExternalStore(
    subscribeToPasswordResetSession,
    getPasswordResetEmailSnapshot,
    getPasswordResetSessionServerSnapshot,
  );
  const code = useSyncExternalStore(
    subscribeToPasswordResetSession,
    getPasswordResetCodeSnapshot,
    getPasswordResetSessionServerSnapshot,
  );
  const isClientReady = useSyncExternalStore(
    subscribeToPasswordResetSession,
    getPasswordResetClientSnapshot,
    getPasswordResetServerClientSnapshot,
  );
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isRedirectingRef = useRef(false);

  useEffect(() => {
    if (isClientReady && !isRedirectingRef.current && (!email || !code)) {
      router.replace(email ? "/verification-mot-de-passe" : "/mot-de-passe-oublie");
    }
  }, [code, email, isClientReady, router]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!email || !code) return;

    if (password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, newPassword: password }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible de réinitialiser le mot de passe.");
        return;
      }

      isRedirectingRef.current = true;
      window.sessionStorage.removeItem(PASSWORD_RESET_CODE_KEY);
      window.sessionStorage.removeItem(PASSWORD_RESET_EMAIL_KEY);
      router.replace("/connexion");
    } catch {
      setError("Une erreur réseau est survenue. Réessayez dans un instant.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      mode="login"
      title="Nouveau mot de passe"
      description="Choisissez un nouveau mot de passe pour votre compte."
    >
      {!isClientReady || !email || !code ? (
        <p role="status" className="mt-5 text-center text-xs text-zinc-400">Préparation de la réinitialisation…</p>
      ) : (
        <div>
          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div>
              <label htmlFor="new-password" className="sr-only">Nouveau mot de passe</label>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Nouveau mot de passe"
                  className={inputClassName}
                />
                <PasswordVisibilityToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((visible) => !visible)}
                />
              </div>
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="sr-only">Confirmer le mot de passe</label>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                <input
                  id="confirm-new-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Confirmer le mot de passe"
                  className={inputClassName}
                />
                <PasswordVisibilityToggle
                  visible={showConfirmPassword}
                  onToggle={() => setShowConfirmPassword((visible) => !visible)}
                />
              </div>
            </div>
            <p className="text-[11px] leading-4 text-zinc-400">
              Utilisez 8 à 128 caractères et au moins trois types de caractères différents.
            </p>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-violet-700 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
              {loading ? "Mise à jour…" : "Réinitialiser le mot de passe"}
              {!loading ? <ArrowRight className="h-4 w-4" /> : null}
            </button>
          </form>
          <Link
            href="/verification-mot-de-passe"
            className="mt-4 flex items-center justify-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-white"
          >
            Modifier le code de vérification
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}