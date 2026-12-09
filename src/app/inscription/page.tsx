"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, User, ArrowRight, MapPin, Phone } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";

const COUNTRIES = [
  { code: "CI", name: "Côte d'Ivoire", prefix: "+225" },
  { code: "SN", name: "Sénégal", prefix: "+221" },
  { code: "ML", name: "Mali", prefix: "+223" },
  { code: "BF", name: "Burkina Faso", prefix: "+226" },
  { code: "GN", name: "Guinée", prefix: "+224" },
  { code: "CM", name: "Cameroun", prefix: "+237" },
  { code: "FR", name: "France", prefix: "+33" },
  { code: "BE", name: "Belgique", prefix: "+32" },
  { code: "CA", name: "Canada", prefix: "+1" },
  { code: "CD", name: "RD Congo", prefix: "+243" },
  { code: "CG", name: "Congo", prefix: "+242" },
  { code: "TG", name: "Togo", prefix: "+228" },
  { code: "BJ", name: "Bénin", prefix: "+229" },
  { code: "NE", name: "Niger", prefix: "+227" },
  { code: "GA", name: "Gabon", prefix: "+241" },
  { code: "GQ", name: "Guinée équatoriale", prefix: "+240" },
  { code: "CF", name: "Centrafrique", prefix: "+236" },
  { code: "MC", name: "Mauritanie", prefix: "+222" },
  { code: "OTHER", name: "Autre", prefix: "" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [country, setCountry] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const selectedCountry = COUNTRIES.find((c) => c.code === country);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, country, phoneNumber, website }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Une erreur est survenue lors de l'inscription.");
        setLoading(false);
        return;
      }

      // Compte créé — l'utilisateur est connecté (cookie de session défini).
      // Rediriger vers la vérification du code OTP à 6 chiffres avant d'accéder au compte.
      sessionStorage.setItem("inscription_pending_email", email.trim().toLowerCase());
      router.push("/inscription/verifier");
      router.refresh();
    } catch {
      setError("Une erreur réseau est survenue.");
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      mode="register"
      title="Créer un compte"
      description="Rejoignez CinéMax pour suivre vos séries et accéder aux contenus gratuits."
    >
      <div>
        {error && (
          <div className="mt-6 rounded-xl border border-violet-500/20 bg-violet-500/10 p-3 text-xs text-violet-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 min-w-0 space-y-3">
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="register-website">Ne pas remplir</label>
            <input id="register-website" name="website" type="text" autoComplete="off" tabIndex={-1} />
          </div>
          <div className="min-w-0">
            <label htmlFor="register-name" className="sr-only">Nom complet ou pseudonyme</label>
            <div className="relative mt-1">
              <User className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                id="register-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nom complet ou pseudonyme"
                className="min-w-0 w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor="register-email" className="sr-only">Adresse e-mail</label>
            <div className="relative mt-1">
              <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                id="register-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nom@exemple.com"
                className="min-w-0 w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor="register-password" className="sr-only">Mot de passe</label>
            <div className="relative mt-1">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8 caractères minimum"
                className="min-w-0 w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-12 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
              />
              <PasswordVisibilityToggle
                visible={showPassword}
                onToggle={() => setShowPassword((visible) => !visible)}
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3">
            <div className="min-w-0">
              <label htmlFor="register-country" className="sr-only">Pays</label>
              <div className="relative mt-1">
                <MapPin className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                <select
                  id="register-country"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="min-w-0 w-full appearance-none rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
                >
                  <option value="" className="bg-zinc-900 text-zinc-500">Sélectionnez votre pays</option>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-zinc-900 text-white">
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="min-w-0">
              <label htmlFor="register-phone" className="sr-only">Numéro de téléphone</label>
              <div className="relative mt-1">
                <Phone className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                <input
                  id="register-phone"
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder={selectedCountry ? `${selectedCountry.prefix} XX XX XX XX` : "Votre numéro"}
                  className="min-w-0 w-full rounded-xl border border-white/10 bg-[#0b0913]/75 py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition-colors focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-500/70"
                />
              </div>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-violet-700 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition-all hover:brightness-110 disabled:opacity-50"
            >
              {loading ? "Création en cours..." : "Créer mon compte"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
