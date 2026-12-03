"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, RefreshCw } from "lucide-react";
import { CONTACT_SUBJECT_LABELS, type ContactSubject } from "@/lib/contact-message";

interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: ContactSubject;
  message: string;
  createdAt: string;
}

export default function AdminContactMessagesPage() {
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = async (cursor?: string, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const response = await fetch(`/api/admin/contact-messages${query}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Impossible de charger les messages.");

      setMessages((current) => append ? [...current, ...data.messages] : data.messages);
      setNextCursor(data.nextCursor ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Erreur réseau.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    // Chargement initial des messages.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessages();
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/admin" className="text-zinc-400 hover:text-white" aria-label="Retour au tableau de bord">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Mail className="h-6 w-6 text-violet-400" />
            Messages de contact
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadMessages()}
          disabled={loading || loadingMore}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-zinc-300 hover:bg-white/5 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" />
          Actualiser
        </button>
      </div>

      <p className="mb-6 text-sm text-zinc-400">
        Les messages les plus récents apparaissent en premier. La réponse s’ouvre dans votre application e-mail.
      </p>

      {error ? <p role="alert" className="mb-4 text-sm text-rose-400">{error}</p> : null}
      {loading ? (
        <p className="text-zinc-400">Chargement des messages…</p>
      ) : messages.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-zinc-900/40 p-5 text-zinc-400">
          Aucun message de contact pour le moment.
        </p>
      ) : (
        <div className="space-y-4">
          {messages.map((message) => (
            <article key={message.id} className="rounded-xl border border-white/10 bg-zinc-900/40 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-white">{message.name}</h2>
                  <a
                    href={`mailto:${message.email}`}
                    className="text-sm text-violet-300 hover:text-violet-200"
                  >
                    {message.email}
                  </a>
                </div>
                <time dateTime={message.createdAt} className="text-xs text-zinc-500">
                  {new Date(message.createdAt).toLocaleString("fr-FR")}
                </time>
              </div>
              <p className="mt-3 text-sm font-medium text-zinc-300">
                Sujet : {CONTACT_SUBJECT_LABELS[message.subject] ?? message.subject}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-400">
                {message.message}
              </p>
            </article>
          ))}
        </div>
      )}

      {nextCursor ? (
        <button
          type="button"
          onClick={() => void loadMessages(nextCursor, true)}
          disabled={loadingMore}
          className="mt-6 w-full rounded-lg border border-white/10 px-4 py-3 text-sm font-medium text-zinc-200 hover:bg-white/5 disabled:opacity-50"
        >
          {loadingMore ? "Chargement…" : "Charger les messages précédents"}
        </button>
      ) : null}
    </main>
  );
}