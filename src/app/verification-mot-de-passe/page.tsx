"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mail, RefreshCw } from "lucide-react";
import { OtpInput } from "@/components/OtpInput";
import {
  getPasswordResetClientSnapshot,
  getPasswordResetEmailSnapshot,
  getPasswordResetServerClientSnapshot,
  getPasswordResetSessionServerSnapshot,
  PASSWORD_RESET_CODE_KEY,
  PASSWORD_RESET_EMAIL_KEY,
  subscribeToPasswordResetSession,
} from "@/lib/password-reset-session";

function maskEmailAddress(address: string) {
  const [localPart, domain] = address.split("@");
  if (!localPart || !domain) return address;
  return `${localPart[0]}${"•".repeat(Math.min(Math.max(localPart.length - 1, 3), 6))}@${domain}`;
}

export default function PasswordResetVerificationPage() {
  const router = useRouter();
  const email = useSyncExternalStore(
    subscribeToPasswordResetSession,
    getPasswordResetEmailSnapshot,
    getPasswordResetSessionServerSnapshot,
  );
  const isClientReady = useSyncExternalStore(
    subscribeToPasswordResetSession,
    getPasswordResetClientSnapshot,
    getPasswordResetServerClientSnapshot,
  );
  const [code, setCode] = useState<string>("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);


  useEffect(() => {
    if (isClientReady && !email) router.replace("/mot-de-passe-oublie");
  }, [email, isClientReady, router]);

  useEffect(() => {
    if (isClientReady && email) {
      // Focus initial géré par OtpInput au montage.
    }
  }, [email, isClientReady]);

  const verifyCode = useCallback(async (completeCode: string) => {
    if (!email || !/^\d{6}$/.test(completeCode)) return;
    setError("");
    setNotice("");
    setVerifying(true);

    try {
      const response = await fetch("/api/auth/reset-password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: completeCode }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Code invalide ou expiré. Vérifiez le code reçu.");
        return;
      }

      window.sessionStorage.setItem(PASSWORD_RESET_CODE_KEY, completeCode);
      router.push("/nouveau-mot-de-passe");
    } catch {
      setError("Une erreur réseau est survenue. Réessayez dans un instant.");
    } finally {
      setVerifying(false);
    }
  }, [email, router]);

  const handleResendCode = async () => {
    setError("");
    setNotice("");
    setResending(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible d’envoyer un nouveau code.");
        return;
      }

      window.sessionStorage.removeItem(PASSWORD_RESET_CODE_KEY);
      setCode("");
      setNotice("Si un compte est associé à cette adresse, un nouveau code a été envoyé.");
    } catch {
      setError("Une erreur réseau est survenue. Réessayez dans un instant.");
    } finally {
      setResending(false);
    }
  };

  const handleChangeEmail = () => {
    window.sessionStorage.removeItem(PASSWORD_RESET_CODE_KEY);
    window.sessionStorage.removeItem(PASSWORD_RESET_EMAIL_KEY);
    router.push("/mot-de-passe-oublie");
  };

  if (!isClientReady || !email) return null;

  return (
    <main className="relative isolate mx-auto flex min-h-[calc(100vh-4rem)] w-full flex-1 items-center justify-center overflow-hidden bg-[#0b1120] px-4 py-10 sm:px-6 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,rgba(124,58,237,0.22),transparent_38%),radial-gradient(ellipse_at_12%_52%,rgba(49,46,129,0.48),transparent_42%),radial-gradient(ellipse_at_88%_45%,rgba(76,29,149,0.32),transparent_40%),linear-gradient(135deg,#0b1120_0%,#171327_52%,#0b1120_100%)]">
        <div className="absolute left-[5%] top-[16%] h-40 w-[28%] border-y border-violet-200/10 bg-[linear-gradient(180deg,rgba(124,58,237,0.12),rgba(11,17,32,0.28))] opacity-60 blur-[2px]" />
        <div className="absolute right-[4%] top-[20%] h-52 w-[24%] border-y border-violet-200/10 bg-[linear-gradient(180deg,rgba(124,58,237,0.1),rgba(11,17,32,0.32))] opacity-50 blur-[2px]" />
        <div className="absolute inset-x-0 bottom-[18%] h-px bg-gradient-to-r from-transparent via-violet-200/20 to-transparent" />
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-700/10 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="mb-5 text-center">
          <p className="text-lg font-black tracking-[0.22em] text-white">CINÉMAX</p>
          <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.28em] text-violet-200/70">Sécurité du compte</p>
        </div>

        {/* Carte de vérification glassmorphism */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/80 backdrop-blur-xl p-6 sm:p-8 shadow-[0_0_60px_rgba(0,0,0,0.4)]">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(124,58,237,0.25),transparent_55%),radial-gradient(90%_90%_at_100%_0%,rgba(245,158,11,0.12),transparent_60%)]"
          />
          <div className="relative text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-violet-200 shadow-[0_0_28px_rgba(124,58,237,0.16)]">
              <Mail className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-tight text-white">Vérifiez votre boîte mail</h1>
            <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-zinc-300">
              Saisissez le code à 6 chiffres envoyé à{" "}
              <span className="font-medium text-white">{maskEmailAddress(email)}</span>.
            </p>
            <p className="mt-2 text-[11px] leading-5 text-zinc-400">
              Si un compte est associé à cette adresse, le code est valable 10 minutes.
            </p>

            {error && (
              <div role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-left text-xs text-red-200">
                {error}
              </div>
            )}
            {notice && (
              <p role="status" className="mt-4 rounded-xl border border-violet-300/20 bg-violet-500/10 p-3 text-left text-xs leading-5 text-violet-100">
                {notice}
              </p>
            )}

            <OtpInput
              length={6}
              value={code}
              onChange={setCode}
              onComplete={verifyCode}
              disabled={verifying || resending}
              status={error ? "error" : "idle"}
              errorMessage={error}
            />

            <p role="status" aria-live="polite" className="mt-5 flex min-h-6 items-center justify-center gap-2 text-xs text-zinc-400">
              {verifying ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-violet-300 motion-reduce:animate-none" /> : null}
              {verifying ? "Vérification du code…" : "La vérification démarre automatiquement à la saisie complète."}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-xs">
              <button
                type="button"
                onClick={handleResendCode}
                disabled={resending || verifying}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin motion-reduce:animate-none" : ""}`} />
                {resending ? "Envoi en cours…" : "Renvoyer le code"}
              </button>
              <button
                type="button"
                onClick={handleChangeEmail}
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:border-violet-500/40 hover:text-white"
              >
                <ArrowLeft className="h-3 w-3" />
                Modifier l’adresse
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
