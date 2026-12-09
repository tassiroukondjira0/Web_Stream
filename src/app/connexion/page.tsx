"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, ArrowRight, RefreshCw, CheckCircle2, ShieldCheck } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { OtpInput } from "@/components/OtpInput";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";

function maskEmailAddress(address: string) {
  const [localPart, domain] = address.split("@");
  if (!localPart || !domain) return address;
  return `${localPart[0]}${"•".repeat(Math.min(Math.max(localPart.length - 1, 3), 6))}@${domain}`;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // État pour le flux de vérification email
  const [emailUnverified, setEmailUnverified] = useState(false);
  const [verifyCode, setVerifyCode] = useState<string>("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResending, setVerifyResending] = useState(false);
  const [verifySuccess, setVerifySuccess] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  // État pour le flux 2FA (authentification à deux facteurs)
  const [twoFactorPending, setTwoFactorPending] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState<string>("");
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [twoFactorResending, setTwoFactorResending] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState("");

  // État pour le rate limiting (erreur 429)
  const [rateLimitRemaining, setRateLimitRemaining] = useState(0);
  const rateLimitTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Nettoyer le timer au démontage
  useEffect(() => {
    return () => {
      if (rateLimitTimerRef.current) {
        clearInterval(rateLimitTimerRef.current);
      }
    };
  }, []);

  // Mettre à jour le compte à rebours du rate limiting
  const updateRateLimitTimer = useCallback(() => {
    if (rateLimitRemaining <= 0) return;
    if (rateLimitTimerRef.current) {
      clearInterval(rateLimitTimerRef.current);
    }
    rateLimitTimerRef.current = setInterval(() => {
      setRateLimitRemaining((prev) => {
        if (prev <= 1) {
          if (rateLimitTimerRef.current) {
            clearInterval(rateLimitTimerRef.current);
            rateLimitTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [rateLimitRemaining]);

  useEffect(() => {
    if (rateLimitRemaining > 0) {
      updateRateLimitTimer();
    }
  }, [rateLimitRemaining, updateRateLimitTimer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setEmailUnverified(false);
    setVerifyError("");
    setVerifyCode("");
    setVerifySuccess(false);
    setRateLimitRemaining(0);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      // Rate limiting côté serveur — afficher le compte à rebours
      if (res.status === 429) {
        const retryAfter = res.headers.get("Retry-After");
        const seconds = retryAfter ? parseInt(retryAfter, 10) : 60;
        setRateLimitRemaining(seconds);
        setError(`Trop de tentatives. Veuillez réessayer dans ${seconds} seconde${seconds > 1 ? "s" : ""}.`);
        setLoading(false);
        setPassword("");
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        // Email non vérifié — afficher le formulaire de vérification
        if (res.status === 403 && data.emailVerified === false) {
          setEmailUnverified(true);
          setLoading(false);
          // Effacer le mot de passe de la mémoire
          setPassword("");
          return;
        }

        // 2FA requise — afficher le formulaire de vérification à deux facteurs
        if (data.twoFactorRequired === true) {
          setTwoFactorPending(true);
          setTwoFactorEmail(data.email || email);
          setLoading(false);
          setPassword("");
          return;
        }

        setError(data.error || "Identifiants invalides.");
        setLoading(false);
        // Effacer le mot de passe de la mémoire après un échec
        setPassword("");
        return;
      }

      // Connexion réussie — effacer le mot de passe de la mémoire
      setPassword("");
      router.push("/mon-compte");
      router.refresh();
    } catch {
      setError("Une erreur réseau est survenue.");
      setLoading(false);
      setPassword("");
    }
  };

  // Renvoyer un nouveau code de vérification email
  const handleResendCode = async () => {
    setVerifyError("");
    setVerifyResending(true);
    try {
      const res = await fetch("/api/auth/verify", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVerifyError(data.error || "Impossible d'envoyer le code.");
      } else {
        setVerifyError("");
      }
    } catch {
      setVerifyError("Une erreur réseau est survenue.");
    } finally {
      setVerifyResending(false);
    }
  };

  // Renvoyer un nouveau code 2FA
  const handleResendTwoFactorCode = async () => {
    setTwoFactorError("");
    setTwoFactorResending(true);
    try {
      const res = await fetch("/api/auth/verify/2fa/resend", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: twoFactorEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTwoFactorError(data.error || "Impossible d'envoyer le code 2FA.");
      } else {
        setTwoFactorError("");
      }
    } catch {
      setTwoFactorError("Une erreur réseau est survenue.");
    } finally {
      setTwoFactorResending(false);
    }
  };

  // Vérifier le code 2FA et ouvrir la session
  const handleVerifyTwoFactorCode = async () => {
    setTwoFactorError("");
    setTwoFactorLoading(true);

    try {
      const res = await fetch("/api/auth/verify/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: twoFactorEmail, code: twoFactorCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTwoFactorError(data.error || "Code 2FA incorrect.");
        setTwoFactorLoading(false);
        return;
      }

      // Connexion 2FA réussie — session ouverte par le cookie serveur
      setTwoFactorLoading(false);
      router.push("/mon-compte");
      router.refresh();
    } catch {
      setTwoFactorError("Une erreur réseau est survenue.");
      setTwoFactorLoading(false);
    }
  };

  // Vérifier le code email saisi (auto-déclenché quand les 6 cases sont remplies)
  const handleVerifyCode = async () => {
    setVerifyError("");
    setVerifyLoading(true);

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: verifyCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVerifyError(data.error || "Code incorrect.");
        setVerifyLoading(false);
        return;
      }

      // Email vérifié — se connecter automatiquement
      setVerifySuccess(true);
      setVerifyLoading(false);

      // Re-tenter la connexion après vérification
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      // Effacer le mot de passe de la mémoire après utilisation
      setPassword("");
      await loginRes.json();
      if (loginRes.ok) {
        router.push("/mon-compte");
        router.refresh();
      } else {
        // Si la connexion automatique échoue, rester sur le succès de vérification
        setVerifySuccess(true);
      }
    } catch {
      setVerifyError("Une erreur réseau est survenue.");
      setVerifyLoading(false);
    }
  };

  /* ========================================================================
   * MODE 2FA — retour anticipé (évite les ternaires JSX imbriqués)
   * ======================================================================== */
  if (twoFactorPending) {
    return (
      <AuthLayout
        mode="login"
        title="Authentification à deux facteurs"
        description="Saisissez le code 2FA à 6 chiffres envoyé à votre adresse e-mail."
        verification
      >
        <div>
          <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/80 backdrop-blur-xl p-6 sm:p-8 shadow-[0_0_60px_rgba(0,0,0,0.4)]">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(124,58,237,0.25),transparent_55%),radial-gradient(90%_90%_at_100%_0%,rgba(245,158,11,0.12),transparent_60%)]"
            />
            <div className="relative text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-violet-200 shadow-[0_0_28px_rgba(124,58,237,0.16)]">
                <Mail className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight text-white">
                Authentification à deux facteurs
              </h2>
              <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-zinc-300">
                Saisissez le code à 6 chiffres envoyé à{" "}
                <span className="font-medium text-white">{maskEmailAddress(twoFactorEmail)}</span>.
              </p>

              {twoFactorError && (
                <div role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-left text-xs text-red-200">
                  {twoFactorError}
                </div>
              )}

              <OtpInput
                length={6}
                value={twoFactorCode}
                onChange={setTwoFactorCode}
                onComplete={handleVerifyTwoFactorCode}
                disabled={twoFactorLoading}
                status={twoFactorError ? "error" : "idle"}
                errorMessage={twoFactorError}
              />

              <p role="status" aria-live="polite" className="mt-5 flex min-h-6 items-center justify-center gap-2 text-xs text-zinc-400">
                {twoFactorLoading ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-violet-300 motion-reduce:animate-none" />
                ) : null}
                {twoFactorLoading
                  ? "Vérification du code 2FA…"
                  : "La vérification démarre automatiquement à la saisie complète."}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-xs">
                <button
                  type="button"
                  onClick={handleResendTwoFactorCode}
                  disabled={twoFactorResending || twoFactorLoading}
                  className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${twoFactorResending ? "animate-spin" : ""}`} />
                  {twoFactorResending ? "Envoi en cours…" : "Renvoyer le code"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorPending(false);
                    setTwoFactorEmail("");
                    setTwoFactorCode("");
                    setTwoFactorError("");
                  }}
                  className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:border-violet-500/40 hover:text-white"
                >
                  Retour à la connexion
                </button>
              </div>
            </div>
          </section>
        </div>
      </AuthLayout>
    );
  }

  /* ========================================================================
   * MODE CONNEXION NORMALE / VÉRIFICATION EMAIL
   * ======================================================================== */
  return (
    <AuthLayout
      mode="login"
      title={emailUnverified ? "Vérifiez votre adresse e-mail" : "Connexion"}
      description={emailUnverified
        ? "Confirmez votre adresse pour activer votre compte et continuer."
        : "Accédez à vos favoris, votre historique et vos contenus exclusifs."}
      verification={emailUnverified}
    >
      <div>
        {/* Mode vérification email — style glassmorphism inspiré de "Glassy OTP V15" */}
        {emailUnverified ? (
          <>
            {verifySuccess ? (
              <div className="verification-success-enter text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-300/30 bg-emerald-400/15 shadow-[0_0_34px_rgba(52,211,153,0.22)]">
                  <CheckCircle2 className="verification-success-icon h-9 w-9 text-emerald-300" />
                </div>
                <h2 className="mt-5 text-xl font-bold text-white">Adresse vérifiée !</h2>
                <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-zinc-300">
                  Votre adresse e-mail est confirmée. Votre compte est prêt à être utilisé.
                </p>
                <div className="mt-7 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 text-left">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-violet-200">
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-white">E-mail confirmé</span>
                    <span className="block truncate text-[11px] text-zinc-400">{maskEmailAddress(email)}</span>
                  </span>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                </div>
                <div className="mt-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  Connexion en cours…
                </div>
              </div>
            ) : (
              <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/80 backdrop-blur-xl p-6 sm:p-8 shadow-[0_0_60px_rgba(0,0,0,0.4)]">
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(124,58,237,0.25),transparent_55%),radial-gradient(90%_90%_at_100%_0%,rgba(245,158,11,0.12),transparent_60%)]"
                />
                <div className="relative text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-violet-200 shadow-[0_0_28px_rgba(124,58,237,0.16)]">
                    <Mail className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 text-xl font-bold tracking-tight text-white">
                    Vérifiez votre boîte mail
                  </h2>
                  <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-zinc-300">
                    Saisissez le code à 6 chiffres envoyé à{" "}
                    <span className="font-medium text-white">{maskEmailAddress(email)}</span>.
                  </p>

                  {verifyError && (
                    <div role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-left text-xs text-red-200">
                      {verifyError}
                    </div>
                  )}

                  <OtpInput
                    length={6}
                    value={verifyCode}
                    onChange={(value) => setVerifyCode(value)}
                    onComplete={() => handleVerifyCode()}
                    disabled={verifyLoading || verifySuccess}
                    status={verifyError ? "error" : (verifySuccess ? "verified" : "idle")}
                    errorMessage={verifyError}
                  />

                  <p role="status" aria-live="polite" className="mt-5 flex min-h-6 items-center justify-center gap-2 text-xs text-zinc-400">
                    {verifyLoading ? (
                      <RefreshCw className="h-4 w-4 animate-spin text-violet-300 motion-reduce:animate-none" />
                    ) : null}
                    {verifyLoading
                      ? "Vérification du code…"
                      : "La vérification démarre automatiquement à la saisie complète."}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-xs">
                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={verifyResending || verifyLoading}
                      className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${verifyResending ? "animate-spin" : ""}`} />
                      {verifyResending ? "Envoi en cours…" : "Renvoyer le code"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailUnverified(false);
                        setVerifyError("");
                        setVerifyCode("");
                      }}
                      className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:border-violet-500/40 hover:text-white"
                    >
                      Modifier l&apos;adresse
                    </button>
                  </div>
                </div>
              </section>
            )}
          </>
        ) : (
          /* Mode connexion normale */
          <>
            {error && (
              <div className="mt-6 rounded-xl border border-violet-500/20 bg-violet-500/10 p-3 text-xs text-violet-400">
                {error}
              </div>
            )}

            {rateLimitRemaining > 0 && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs text-amber-300">
                Formulaire verrouillé — réessayez dans {rateLimitRemaining}s
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3">
              <div>
                <label htmlFor="login-email" className="sr-only">Adresse e-mail</label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@exemple.com"
                    className="w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="sr-only">Mot de passe</label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-12 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
                  />
                  <PasswordVisibilityToggle
                    visible={showPassword}
                    onToggle={() => setShowPassword((visible) => !visible)}
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Link
                  href="/mot-de-passe-oublie"
                  className="text-xs font-medium text-violet-300 transition-colors hover:text-violet-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                >
                  Mot de passe oublié ?
                </Link>
              </div>

              <button
                type="submit"
                disabled={loading || rateLimitRemaining > 0}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-violet-700 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition-all hover:brightness-110 disabled:opacity-50"
              >
                {loading ? "Connexion..." : rateLimitRemaining > 0 ? `Verrouillé (${rateLimitRemaining}s)` : "Se connecter"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

          </>
        )}
      </div>
    </AuthLayout>
  );
}
