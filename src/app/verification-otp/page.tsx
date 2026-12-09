"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { OtpInput } from "@/components/OtpInput";

/**
 * Page de vérification OTP à 6 chiffres.
 *
 * Langage visuel : glassmorphism inspiré de "Glassy OTP V15", palette CinéMax
 * (#0b1120, #121829, violet #7c3aéd, ambre pour le premium).
 *
 * NOTE : la logique de vérification métier n'est pas modifiée ici. Cette page
 * illustre l'interface et simule la vérification (codes démo 123456 / 246810).
 * Elle peut être reliée à /api/auth/verify ou à un flux 2FA existant.
 */
export default function VerificationOtpPage() {
  const [status, setStatus] = useState<"idle" | "entering" | "verifying" | "verified" | "error">("idle");
  const [code, setCode] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [countdown, setCountdown] = useState(25);
  const countdownRef = useRef<number | null>(null);

  useEffect(() => {
    if (countdown > 0 && status !== "verified") {
      countdownRef.current = window.setInterval(() => {
        setCountdown((c) => (c > 0 ? c - 1 : 0));
      }, 1000);
    }
    return () => {
      if (countdownRef.current) window.clearInterval(countdownRef.current);
    };
  }, [countdown, status]);

  const minutes = Math.floor(countdown / 60);
  const seconds = countdown % 60;
  const countdownLabel = `${minutes}:${String(seconds).padStart(2, "0")}`;

  const startVerify = useCallback((value: string) => {
    setStatus("verifying");
    setErrorMessage("");
    // Simule un appel réseau de vérification (à remplacer par l'API réelle).
    setTimeout(() => {
      if (value === "123456" || value === "246810") {
        setStatus("verified");
        setErrorMessage("");
        if (countdownRef.current) window.clearInterval(countdownRef.current);
      } else {
        setStatus("error");
        setErrorMessage("Code incorrect. Essayez à nouveau.");
        setCode("");
      }
    }, 1200);
  }, []);

  const handleChange = useCallback(
    (value: string) => {
      setCode(value);
      if (status === "error") setStatus("idle");
      if (errorMessage) setErrorMessage("");
    },
    [status, errorMessage]
  );

  const handleComplete = useCallback((value: string) => {
    startVerify(value);
  }, [startVerify]);

  const handleVerify = useCallback(() => {
    if (code.length !== 6) return;
    startVerify(code);
  }, [code, startVerify]);

  const handleResend = useCallback(() => {
    setCountdown(25);
    setStatus("idle");
    setCode("");
    setErrorMessage("");
  }, []);

  const handleDemo = useCallback(() => {
    setCode("123456");
    setStatus("verified");
    if (countdownRef.current) window.clearInterval(countdownRef.current);
  }, []);

  const handleWrong = useCallback(() => {
    setCode("000000");
    setTimeout(() => {
      setStatus("error");
      setErrorMessage("Code incorrect. Essayez à nouveau.");
      setCode("");
    }, 100);
  }, []);

  const isFilled = code.length === 6;
  const canResend = countdown === 0;

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0b1120] text-white">
      {/* Halo d'ambiance (comme le dashboard /mon-compte et l'admin) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="absolute -left-48 top-0 h-[34rem] w-[34rem] rounded-full bg-violet-600/10 blur-[140px]" />
        <div className="absolute -right-48 top-[28rem] h-[30rem] w-[30rem] rounded-full bg-amber-500/[0.06] blur-[140px]" />
      </div>

      <div className="mx-auto max-w-md px-6 py-12 flex-1 sm:px-8">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-violet-600/20 border border-violet-500/30 mb-4">
            <Mail className="h-6 w-6 text-violet-400" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Vérification</h1>
          <p className="mt-3 text-zinc-400 max-w-sm mx-auto leading-relaxed">
            Entrez le code à 6 chiffres que nous avons envoyé à{" "}
            <span className="text-violet-300 font-medium">al----@example.com</span>
          </p>
        </div>

        {/* Carte glass */}
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121829]/80 backdrop-blur-xl p-8 shadow-[0_0_60px_rgba(0,0,0,0.4)]">
          <div className="flex items-center gap-2 mb-6">
            <div
              className={`h-3 w-3 rounded-full ${
                status === "verified"
                  ? "bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.8)]"
                  : status === "error"
                    ? "bg-red-400 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
                    : "bg-white/10"
              }`}
            />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Code à usage unique
            </h2>
          </div>
          <p className="mb-6 text-sm text-zinc-300">Saisissez le code reçu par e-mail</p>

          <OtpInput
            length={6}
            value={code}
            onChange={handleChange}
            onComplete={handleComplete}
            disabled={status === "verifying" || status === "verified"}
            status={status}
            errorMessage={errorMessage}
          />

          {/* Bouton vérifier */}
          <div className="mt-6">
            <button
              disabled={!isFilled || status === "verifying" || status === "verified"}
              onClick={handleVerify}
              className={`w-full flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                status === "verifying"
                  ? "bg-white/10 text-zinc-400 cursor-not-allowed"
                  : isFilled
                    ? "bg-violet-600 text-white shadow-lg shadow-violet-600/30 hover:bg-violet-500 disabled:opacity-50"
                    : "bg-white/5 text-zinc-500 border border-white/10 hover:border-white/20"
              }`}
            >
              {status === "verifying" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Vérification...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Vérifier le code
                </>
              )}
            </button>
          </div>

          {/* État vérifié */}
          {status === "verified" && (
            <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <h3 className="text-sm font-bold text-emerald-200">Compte vérifié</h3>
              <p className="text-xs text-emerald-300/80">
                Votre adresse e-mail est confirmée et cet appareil est approuvé.
              </p>
              <Link
                href="/mon-compte"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-[11px] font-bold text-white transition-colors hover:bg-emerald-500"
              >
                Continuer <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {/* Compte à rebours renvoi */}
          <div className="mt-6 text-center">
            <p className="text-xs text-zinc-500">
              Vous n&apos;avez pas reçu le code ?{" "}
              <span
                className={`cursor-pointer select-none text-violet-400 hover:underline transition-colors ${
                  canResend ? "" : "opacity-50 pointer-events-none"
                }`}
                onClick={handleResend}
              >
                Renvoyer dans {countdownLabel}
              </span>
            </p>
          </div>

          {/* Barre de démo (comme la vidéo) */}
          <div className="mt-8 flex flex-col gap-2">
            <p className="text-[10px] uppercase tracking-wider text-zinc-600">Mode démo</p>
            <div className="flex gap-2">
              <button
                onClick={handleDemo}
                disabled={status === "verified"}
                className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
              >
                Code démo 123456
              </button>
              <button
                onClick={handleWrong}
                className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:text-rose-400"
              >
                Code erroné
              </button>
              <button className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white">
                Remplissage auto
              </button>
            </div>
          </div>
        </div>

        {/* Bloc de code décoratif, comme dans la vidéo */}
        <div className="mt-10 rounded-2xl border border-white/10 bg-black/40 p-4 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-white/5 bg-black/20">
            <div className="h-1.5 w-1.5 rounded-full bg-red-500" />
            <div className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            <div className="h-1.5 w-1.5 rounded-full bg-green-500" />
            <div className="ml-auto text-[10px] text-zinc-600">tsx</div>
          </div>
          <pre className="p-3 overflow-x-auto text-xs font-mono text-zinc-400 leading-relaxed">
<code>{`import { OtpInput } from "@/components/OtpInput";

export default function OtpPage() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "verified" | "error">("idle");

  return (
    <OtpInput
      length={6}
      value={code}
      onChange={setCode}
      onComplete={(value) => verify(value)}
      status={status}
    />
  );
}`}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
