"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, RefreshCw, Send } from "lucide-react";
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
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [sendingMessageId, setSendingMessageId] = useState<string | null>(null);
  const [sentMessageIds, setSentMessageIds] = useState<string[]>([]);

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

  const sendReply = async (message: ContactMessageRecord) => {
    const reply = (replyDrafts[message.id] || "").trim();
    if (!reply || sendingMessageId) return;

    setSendingMessageId(message.id);
    setReplyErrors((current) => ({ ...current, [message.id]: "" }));
    try {
      const response = await fetch("/api/admin/contact-messages/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: message.id, reply }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Impossible d'envoyer la réponse.");

      setReplyDrafts((current) => ({ ...current, [message.id]: "" }));
      setSentMessageIds((current) => current.includes(message.id) ? current : [...current, message.id]);
    } catch (replyError) {
      setReplyErrors((current) => ({
        ...current,
        [message.id]: replyError instanceof Error ? replyError.message : "Erreur réseau.",
      }));
    } finally {
      setSendingMessageId(null);
    }
  };

  useEffect(() => {
    // Chargement initial des messages.
    void loadMessages();
  }, []);

  return (
    <main className="relative mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[radial-gradient(70%_100%_at_50%_0%,rgba(124,58,237,0.18),transparent_70%)]"
      />
      <div className="dash-rise mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
            Administration
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-white sm:text-3xl">
            <Mail className="h-6 w-6 text-violet-400" />
            Messages de contact
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {loading ? "Chargement…" : `${messages.length} message${messages.length > 1 ? "s" : ""} affiché${messages.length > 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMessages()}
            disabled={loading || loadingMore}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121829] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Actualiser
          </button>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121829] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-violet-500/40 hover:text-white"
            aria-label="Retour au tableau de bord"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour
          </Link>
        </div>
      </div>

      <p className="mb-6 text-sm text-zinc-400">
        Les messages les plus récents apparaissent en premier. Répondez ici : votre message sera envoyé par e-mail.
      </p>

      {error ? <p role="alert" className="mb-4 text-sm text-rose-400">{error}</p> : null}
      {loading ? (
        <p className="text-zinc-400">Chargement des messages…</p>
      ) : messages.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-white/10 px-6 py-12 text-center text-sm text-zinc-500">
          Aucun message de contact pour le moment.
        </p>
      ) : (
        <div className="space-y-4">
          {messages.map((message) => (
            <article key={message.id} className="dash-rise rounded-3xl border border-white/10 bg-[#121829]/90 p-5">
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
              <div className="mt-4 border-t border-white/10 pt-4">
                <label htmlFor={`reply-${message.id}`} className="mb-2 block text-sm font-medium text-zinc-300">
                  Votre réponse
                </label>
                <textarea
                  id={`reply-${message.id}`}
                  value={replyDrafts[message.id] || ""}
                  onChange={(event) => setReplyDrafts((current) => ({ ...current, [message.id]: event.target.value }))}
                  maxLength={5000}
                  rows={4}
                  placeholder={`Écrivez votre réponse à ${message.name}…`}
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#0b1120]/60 px-3 py-2 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-violet-500/60"
                />
                {replyErrors[message.id] ? (
                  <p role="alert" className="mt-2 text-sm text-rose-400">{replyErrors[message.id]}</p>
                ) : null}
                {sentMessageIds.includes(message.id) ? (
                  <p role="status" className="mt-2 text-sm text-emerald-400">Réponse envoyée par e-mail.</p>
                ) : null}
                <button
                  type="button"
                  onClick={() => void sendReply(message)}
                  disabled={!replyDrafts[message.id]?.trim() || sendingMessageId !== null}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {sendingMessageId === message.id ? "Envoi…" : "Envoyer la réponse"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {nextCursor ? (
        <button
          type="button"
          onClick={() => void loadMessages(nextCursor, true)}
          disabled={loadingMore}
          className="mt-6 w-full rounded-xl border border-white/10 bg-[#121829] px-4 py-3 text-sm font-medium text-zinc-200 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
        >
          {loadingMore ? "Chargement…" : "Charger les messages précédents"}
        </button>
      ) : null}
    </main>
  );
}