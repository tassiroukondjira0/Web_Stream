"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, ArrowRight, RefreshCw, CheckCircle2, ShieldCheck } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";

const emptyVerificationCode = () => Array.from({ length: 6 }, () => "");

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
  const [verifyCode, setVerifyCode] = useState<string[]>(emptyVerificationCode);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResending, setVerifyResending] = useState(false);
  const [verifySuccess, setVerifySuccess] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const verifyInputRefs = useRef<Array<HTMLInputElement | null>>([]);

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

  useEffect(() => {
    if (emailUnverified && !verifySuccess) {
      verifyInputRefs.current[0]?.focus();
    }
  }, [emailUnverified, verifySuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setEmailUnverified(false);
    setVerifyError("");
    setVerifyCode(emptyVerificationCode());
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
        const retryAfter = res.headers.get('Retry-After');
        const seconds = retryAfter ? parseInt(retryAfter, 10) : 60;
        setRateLimitRemaining(seconds);
        setError(`Trop de tentatives. Veuillez réessayer dans ${seconds} seconde${seconds > 1 ? 's' : ''}.`);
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

  const handleVerificationDigitChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "");
    const nextCode = [...verifyCode];

    if (digits.length > 1) {
      const pastedDigits = digits.slice(0, 6 - index).split("");
      pastedDigits.forEach((digit, offset) => {
        nextCode[index + offset] = digit;
      });
      setVerifyCode(nextCode);
      verifyInputRefs.current[Math.min(index + pastedDigits.length, 5)]?.focus();
      return;
    }

    nextCode[index] = digits.slice(-1);
    setVerifyCode(nextCode);
    if (digits && index < 5) verifyInputRefs.current[index + 1]?.focus();
  };

  const handleVerificationDigitKeyDown = (index: number, key: string) => {
    if (key === "Backspace" && !verifyCode[index] && index > 0) {
      verifyInputRefs.current[index - 1]?.focus();
    }
    if (key === "ArrowLeft" && index > 0) verifyInputRefs.current[index - 1]?.focus();
    if (key === "ArrowRight" && index < 5) verifyInputRefs.current[index + 1]?.focus();
  };

  // Renvoyer un nouveau code de vérification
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

  // Vérifier le code saisi
  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError("");
    setVerifyLoading(true);

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: verifyCode.join("") }),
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
        {/* Mode vérification email */}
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
              <div className="verification-form-enter text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] text-violet-200 shadow-[0_0_28px_rgba(167,139,250,0.16)]">
                  <Mail className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-xl font-bold tracking-tight text-white">Vérifiez votre boîte mail</h2>
                <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-zinc-300">
                  Saisissez le code à 6 chiffres envoyé à <span className="font-medium text-white">{maskEmailAddress(email)}</span>.
                </p>

                {verifyError && (
                  <div role="alert" className="verification-error-enter mt-4 rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-left text-xs text-rose-200">
                    {verifyError}
                  </div>
                )}

                <form onSubmit={handleVerifyCode} className="mt-7">
                  <fieldset aria-describedby="verification-code-help">
                    <legend className="sr-only">Code de vérification à 6 chiffres</legend>
                    <div className="mx-auto flex max-w-[19rem] justify-between gap-2 sm:gap-2.5">
                      {verifyCode.map((digit, index) => (
                        <input
                          key={index}
                          ref={(element) => { verifyInputRefs.current[index] = element; }}
                          id={`login-verify-code-${index + 1}`}
                          type="text"
                          maxLength={6}
                          inputMode="numeric"
                          autoComplete={index === 0 ? "one-time-code" : "off"}
                          pattern="[0-9]*"
                          value={digit}
                          onChange={(event) => handleVerificationDigitChange(index, event.target.value)}
                          onKeyDown={(event) => handleVerificationDigitKeyDown(index, event.key)}
                          aria-label={`Chiffre ${index + 1} sur 6`}
                          aria-invalid={Boolean(verifyError)}
                          className={`h-12 min-w-0 flex-1 rounded-xl border text-center font-mono text-lg font-semibold text-white outline-none transition-all duration-200 focus:border-violet-300 focus:bg-violet-400/15 focus:ring-2 focus:ring-violet-400/30 sm:h-14 ${digit ? "verification-code-digit-filled border-violet-300/50 bg-violet-400/10" : "border-white/15 bg-black/20"}`}
                        />
                      ))}
                    </div>
                    <p id="verification-code-help" className="sr-only">Le code contient six chiffres. Vous pouvez également le coller dans une case.</p>
                  </fieldset>

                  <button
                    type="submit"
                    disabled={verifyLoading || verifyCode.some((digit) => !digit)}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-violet-700 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition-all duration-200 hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {verifyLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : null}
                    {verifyLoading ? "Vérification…" : "Vérifier le code"}
                    {!verifyLoading ? <ArrowRight className="h-4 w-4" /> : null}
                  </button>
                </form>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-xs">
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={verifyResending}
                    className="flex items-center gap-1.5 text-violet-200 transition-colors hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${verifyResending ? "animate-spin" : ""}`} />
                    {verifyResending ? "Envoi en cours…" : "Renvoyer le code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailUnverified(false);
                      setVerifyError("");
                      setVerifyCode(emptyVerificationCode());
                    }}
                    className="text-zinc-400 transition-colors hover:text-white"
                  >
                    Modifier l&apos;adresse
                  </button>
                </div>
              </div>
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
