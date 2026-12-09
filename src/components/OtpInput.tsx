"use client";

import { useCallback, useEffect, useRef } from "react";

export type OtpStatus = "idle" | "entering" | "verifying" | "verified" | "error";

interface OtpInputProps {
  length?: number;
  value?: string;
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  status?: OtpStatus;
  errorMessage?: string;
}

/**
 * Saisie OTP à N cases (6 par défaut), entièrement contrôlée par le parent.
 *
 * Comportement calqué sur la démo "Glassy OTP V15" :
 * - une case par chiffre, remplissage automatique à la volée
 * - Tab / flèches pour naviguer, Backspace pour effacer
 * - collage reconnu sur toute la longueur
 * - états visuels : vide, saisi, vérifié (vert), erreur (rouge)
 */
export function OtpInput({
  length = 6,
  value = "",
  onChange,
  onComplete,
  disabled = false,
  status = "idle",
  errorMessage,
}: OtpInputProps) {
  const inputsRef = useRef<HTMLInputElement[]>([]);
  const isVerified = status === "verified";
  const isError = status === "error";
  const isDisabled = disabled || status === "verifying" || status === "verified";
  const focusInitializedRef = useRef(false);

  const digits = value.split("").slice(0, length);

  // Focus initial : première case vide au montage seulement (DOM uniquement, pas de setState).
  // L'auto-avancement entre les cases est déjà géré dans handleInput.
  useEffect(() => {
    if (focusInitializedRef.current) return;
    focusInitializedRef.current = true;

    const emptyIndex = digits.findIndex((d) => !d);
    const idx = emptyIndex === -1 ? 0 : emptyIndex;
    inputsRef.current[idx]?.focus();
  }, [digits, length]);

  const isComplete = digits.every(Boolean);

  const handleInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
      const digit = e.target.value.replace(/\D/g, "").slice(0, 1);
      if (!digit) return;

      const next = digits.concat(digit);
      onChange?.(next.join(""));

      if (index < length - 1) {
        inputsRef.current[index + 1]?.focus();
      } else if (next.length === length) {
        onComplete?.(next.join(""));
      }
    },
    [digits, length, onChange, onComplete]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
      if (e.key === "Backspace") {
        e.preventDefault();
        const next = digits.filter((_, i) => i !== index);
        onChange?.(next.join(""));
        if (index > 0) {
          inputsRef.current[index - 1]?.focus();
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (index > 0) {
          inputsRef.current[index - 1]?.focus();
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (index < length - 1) {
          inputsRef.current[index + 1]?.focus();
        }
      }
    },
    [digits, length, onChange]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      e.preventDefault();
      const pasted = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, length);
      if (!pasted) return;

      const digitsArr = pasted.split("");
      onChange?.(digitsArr.join(""));

      const lastIdx = digitsArr.length - 1;
      inputsRef.current[lastIdx]?.focus();

      if (digitsArr.length === length) {
        onComplete?.(digitsArr.join(""));
      }
    },
    [length, onChange, onComplete]
  );

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex gap-2" role="group" aria-label="Saisie du code OTP">
        {Array.from({ length }).map((_, i) => {
          const digit = digits[i] || "";
          const isFilled = Boolean(digit);

          return (
            <input
              key={i}
              ref={(el) => {
                inputsRef.current[i] = el!;
              }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e) => handleInput(e, i)}
              onKeyDown={(e) => handleKeyDown(e, i)}
              onPaste={handlePaste}
              disabled={isDisabled}
              autoComplete="one-time-code"
              className={`w-10 h-12 rounded-xl text-center text-lg font-mono font-bold transition-all duration-200 outline-none ${
                isVerified
                  ? "bg-emerald-500 text-white border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.4)]"
                  : isError
                    ? "bg-red-500/10 text-red-400 border-red-400/50 shadow-[0_0_15px_rgba(239,68,68,0.2)]"
                    : isFilled
                      ? "bg-white/10 text-white border-violet-400/50"
                      : "bg-white/5 text-zinc-500 border-white/10 hover:border-white/20"
              } focus:bg-white/5 focus:text-zinc-200 focus:border-violet-400 focus:ring-1 focus:ring-violet-400 focus:shadow-[0_0_10px_rgba(124,58,237,0.3)] disabled:text-zinc-700`}
              aria-label={`Chiffre ${i + 1} du code`}
              autoCapitalize="none"
              spellCheck={false}
            />
          );
        })}
      </div>

      {isComplete && status === "error" && errorMessage && (
        <p className="text-sm text-red-400 animate-pulse">{errorMessage}</p>
      )}
    </div>
  );
}
