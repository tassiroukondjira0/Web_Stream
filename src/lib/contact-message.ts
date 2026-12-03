export const CONTACT_SUBJECTS = [
  "general",
  "account",
  "payment",
  "player",
  "premium",
  "suggestion",
  "other",
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

export const CONTACT_SUBJECT_LABELS: Record<ContactSubject, string> = {
  general: "Question générale",
  account: "Problème de compte",
  payment: "Problème de paiement",
  player: "Problème de lecture",
  premium: "Abonnement Premium",
  suggestion: "Suggestion",
  other: "Autre",
};

export interface ContactMessageInput {
  name: string;
  email: string;
  subject: ContactSubject;
  message: string;
}

export interface ContactReplyInput {
  messageId: string;
  reply: string;
}

export function buildContactNotificationTemplateParams(
  recipient: string,
  contact: ContactMessageInput,
  siteUrl: string,
) {
  return {
    email: recipient,
    from_name: contact.name,
    from_email: contact.email,
    reply_to: contact.email,
    contact_subject: CONTACT_SUBJECT_LABELS[contact.subject],
    message: contact.message,
    site_url: siteUrl,
  };
}

export function buildContactReplyTemplateParams(
  contact: ContactMessageInput,
  reply: string,
  siteUrl: string,
) {
  return {
    email: contact.email,
    to_name: contact.name,
    contact_subject: CONTACT_SUBJECT_LABELS[contact.subject],
    original_message: contact.message,
    reply_message: reply,
    site_url: siteUrl,
  };
}

export function normalizeContactReply(value: unknown): ContactReplyInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const fields = value as Record<string, unknown>;
  const messageId = typeof fields.messageId === "string" ? fields.messageId.trim() : "";
  const reply = typeof fields.reply === "string" ? fields.reply.trim() : "";

  if (messageId.length === 0 || messageId.length > 191) return null;
  if (reply.length === 0 || reply.length > 5000) return null;

  return { messageId, reply };
}

export function normalizeContactMessage(value: unknown): ContactMessageInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const fields = value as Record<string, unknown>;
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const email = typeof fields.email === "string" ? fields.email.trim().toLowerCase() : "";
  const subject = typeof fields.subject === "string" ? fields.subject : "";
  const message = typeof fields.message === "string" ? fields.message.trim() : "";

  if (name.length < 2 || name.length > 100) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (!CONTACT_SUBJECTS.includes(subject as ContactSubject)) return null;
  if (message.length === 0 || message.length > 5000) return null;

  return { name, email, subject: subject as ContactSubject, message };
}