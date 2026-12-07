"use client";

import { useState, type FormEvent } from "react";

type Feedback = { type: "success" | "error"; message: string } | null;

export function ContactForm() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(formData.entries())),
      });
      const result = await response.json().catch(() => null);

      if (!response.ok) {
        setFeedback({
          type: "error",
          message: result?.error ?? "Impossible d'envoyer votre message. Réessayez plus tard.",
        });
        return;
      }

      form.reset();
      setFeedback({
        type: "success",
        message: "Votre message a bien été enregistré. Notre équipe vous répondra dès que possible.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Impossible d'envoyer votre message. Vérifiez votre connexion et réessayez.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-white/10 bg-zinc-900/50 p-6"
      >
        <h3 className="text-lg font-bold text-white">Envoyez-nous un message</h3>
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="contact-website">Ne pas remplir</label>
          <input id="contact-website" name="website" type="text" autoComplete="off" tabIndex={-1} />
        </div>

        <div>
          <label htmlFor="name" className="block text-sm font-medium text-zinc-300">
            Nom complet
          </label>
          <input
            type="text"
            id="name"
            name="name"
            required
            maxLength={100}
            autoComplete="name"
            className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
            placeholder="Votre nom"
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-zinc-300">
            Adresse e-mail
          </label>
          <input
            type="email"
            id="email"
            name="email"
            required
            maxLength={254}
            autoComplete="email"
            className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
            placeholder="votre@email.com"
          />
        </div>

        <div>
          <label htmlFor="subject" className="block text-sm font-medium text-zinc-300">
            Sujet
          </label>
          <select
            id="subject"
            name="subject"
            required
            defaultValue=""
            className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
          >
            <option value="">Sélectionnez un sujet</option>
            <option value="general">Question générale</option>
            <option value="account">Problème de compte</option>
            <option value="payment">Problème de paiement</option>
            <option value="player">Problème de lecture</option>
            <option value="premium">Abonnement Premium</option>
            <option value="suggestion">Suggestion</option>
            <option value="other">Autre</option>
          </select>
        </div>

        <div>
          <label htmlFor="message" className="block text-sm font-medium text-zinc-300">
            Message
          </label>
          <textarea
            id="message"
            name="message"
            required
            maxLength={5000}
            rows={5}
            className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
            placeholder="Décrivez votre demande en détail…"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-purple-600/20 hover:bg-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 focus:ring-offset-zinc-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Envoi en cours…" : "Envoyer le message"}
        </button>

        {feedback ? (
          <p
            role={feedback.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`text-center text-sm ${feedback.type === "error" ? "text-red-400" : "text-emerald-400"}`}
          >
            {feedback.message}
          </p>
        ) : null}

        <p className="text-center text-xs text-zinc-500">
          Les messages envoyés sont enregistrés pour permettre à l&apos;équipe de traiter votre demande. Vous pouvez aussi écrire au support :{" "}
          <a href="mailto:cinemax.app221@gmail.com" className="text-purple-400 hover:text-purple-300">
            cinemax.app221@gmail.com
          </a>
          .
        </p>
      </form>
    </div>
  );
}