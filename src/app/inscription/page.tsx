"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, User, ArrowRight, MapPin, Phone } from "lucide-react";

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

      router.push("/mon-compte");
      router.refresh();
    } catch {
      setError("Une erreur réseau est survenue.");
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-white/10 bg-zinc-900/70 p-8 shadow-2xl backdrop-blur-xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-600 font-black text-white shadow-lg shadow-violet-600/30">
            C
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">Créer un compte</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Rejoignez CinéMax pour suivre vos séries et accéder aux contenus gratuits
          </p>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-violet-500/20 bg-violet-500/10 p-3 text-xs text-violet-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="register-website">Ne pas remplir</label>
            <input id="register-website" name="website" type="text" autoComplete="off" tabIndex={-1} />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Nom complet ou pseudonyme</label>
            <div className="relative mt-1">
              <User className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Dupont"
                className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Adresse e-mail</label>
            <div className="relative mt-1">
              <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nom@exemple.com"
                className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Mot de passe</label>
            <div className="relative mt-1">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="password"
                required
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="12 caractères minimum"
                className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Pays</label>
            <div className="relative mt-1">
              <MapPin className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <select
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500 appearance-none"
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

          <div>
            <label className="block text-xs font-medium text-zinc-300">Numéro de téléphone</label>
            <div className="relative mt-1">
              <Phone className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder={selectedCountry ? `${selectedCountry.prefix} XX XX XX XX` : "Votre numéro"}
                className="w-full rounded-xl border border-white/10 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 hover:bg-violet-500 disabled:opacity-50 transition-colors"
            >
              {loading ? "Création en cours..." : "Créer mon compte"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Vous avez déjà un compte ?{" "}
          <Link href="/connexion" className="text-violet-400 hover:underline">
            Se connecter
          </Link>
        </p>
      </div>
    </div>
  );
}
