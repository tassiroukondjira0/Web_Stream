import { randomInt } from 'crypto';
import emailjs from '@emailjs/nodejs';
import {
  buildContactNotificationTemplateParams,
  buildContactReplyTemplateParams,
  type ContactMessageInput,
} from './contact-message';

/**
 * Vérifie que les variables d'environnement EmailJS sont configurées.
 * Retourne un message d'erreur si une variable manquante est détectée.
 */
export function checkEmailJSConfig(): string | null {
  const required = [
    { key: 'EMAILJS_SERVICE_ID', label: 'Service ID' },
    { key: 'EMAILJS_TEMPLATE_ID', label: 'Template ID' },
    { key: 'EMAILJS_PUBLIC_KEY', label: 'Public Key' },
    { key: 'EMAILJS_SECRET_KEY', label: 'Secret Key' },
  ];

  for (const { key, label } of required) {
    if (!process.env[key]) {
      return `Variable d'environnement ${key} (${label}) non configurée. Configurez EmailJS dans votre fichier .env.local.`;
    }
  }
  return null;
}

/**
 * Envoie un code de vérification par email à l'utilisateur.
 * Le template OTP attend les variables :
 *   - passcode : le code à 6 chiffres
 *   - time : la durée d'expiration en minutes
 *   - email : l'email du destinataire (via template)
 */
export async function sendVerificationEmail(to: string, code: string) {
  // Vérifier la configuration
  const configError = checkEmailJSConfig();
  if (configError) {
    console.error('[EmailJS Configuration Error] Missing required configuration.');
    throw new Error(`Email non configuré : ${configError}`);
  }

  try {
    return await emailjs.send(
      process.env.EMAILJS_SERVICE_ID!,
      process.env.EMAILJS_TEMPLATE_ID!,
      {
        email: to,
        passcode: code,
        time: '10',
      },
      {
        publicKey: process.env.EMAILJS_PUBLIC_KEY!,
        privateKey: process.env.EMAILJS_SECRET_KEY!,
      }
    );

  } catch (error: unknown) {
    console.error('[EmailJS] Échec de l\'envoi du code de vérification.', error instanceof Error ? error.name : 'UnknownError');
    throw error;
  }
}

/**
 * Envoie un code de réinitialisation de mot de passe par email.
 */
export async function sendPasswordResetEmail(to: string, code: string) {
  // Vérifier la configuration
  const configError = checkEmailJSConfig();
  if (configError) {
    console.error('[EmailJS Configuration Error] Missing required configuration.');
    throw new Error(`Email non configuré : ${configError}`);
  }

  try {
    return await emailjs.send(
      process.env.EMAILJS_SERVICE_ID!,
      process.env.EMAILJS_TEMPLATE_ID!,
      {
        email: to,
        passcode: code,
        time: '10',
      },
      {
        publicKey: process.env.EMAILJS_PUBLIC_KEY!,
        privateKey: process.env.EMAILJS_SECRET_KEY!,
      }
    );

  } catch (error: unknown) {
    console.error('[EmailJS] Échec de l\'envoi du code de réinitialisation.', error instanceof Error ? error.name : 'UnknownError');
    throw error;
  }
}

export async function sendContactMessageNotifications(
  recipients: string[],
  contact: ContactMessageInput,
): Promise<{ sent: number; failed: number; error?: string }> {
  if (recipients.length === 0) return { sent: 0, failed: 0 };

  const required = [
    "EMAILJS_SERVICE_ID",
    "EMAILJS_PUBLIC_KEY",
    "EMAILJS_SECRET_KEY",
    "EMAILJS_CONTACT_TEMPLATE_ID",
  ];
  const missing = required.find((key) => !process.env[key]);
  if (missing) {
    return {
      sent: 0,
      failed: recipients.length,
      error: `Variable d'environnement ${missing} non configurée.`,
    };
  }

  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
  let sent = 0;
  let failed = 0;

  for (let index = 0; index < recipients.length; index += 10) {
    const batch = recipients.slice(index, index + 10);
    const results = await Promise.allSettled(batch.map((recipient) =>
      emailjs.send(
        process.env.EMAILJS_SERVICE_ID!,
        process.env.EMAILJS_CONTACT_TEMPLATE_ID!,
        buildContactNotificationTemplateParams(recipient, contact, siteUrl),
        {
          publicKey: process.env.EMAILJS_PUBLIC_KEY!,
          privateKey: process.env.EMAILJS_SECRET_KEY!,
        },
      ),
    ));

    sent += results.filter((result) => result.status === "fulfilled").length;
    failed += results.filter((result) => result.status === "rejected").length;
  }

  return { sent, failed };
}

export async function sendContactMessageReply(
  contact: ContactMessageInput,
  reply: string,
): Promise<{ sent: boolean; error?: string }> {
  const required = [
    "EMAILJS_SERVICE_ID",
    "EMAILJS_PUBLIC_KEY",
    "EMAILJS_SECRET_KEY",
    "EMAILJS_CONTACT_REPLY_TEMPLATE_ID",
  ];
  const missing = required.find((key) => !process.env[key]);
  if (missing) {
    return { sent: false, error: "L'envoi des réponses e-mail n'est pas configuré." };
  }

  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
  try {
    await emailjs.send(
      process.env.EMAILJS_SERVICE_ID!,
      process.env.EMAILJS_CONTACT_REPLY_TEMPLATE_ID!,
      buildContactReplyTemplateParams(contact, reply, siteUrl),
      {
        publicKey: process.env.EMAILJS_PUBLIC_KEY!,
        privateKey: process.env.EMAILJS_SECRET_KEY!,
      },
    );
    return { sent: true };
  } catch (error) {
    console.error("Échec de l'envoi d'une réponse à un message de contact.", error instanceof Error ? error.name : "UnknownError");
    return { sent: false, error: "Le fournisseur e-mail n'a pas pu envoyer la réponse." };
  }
}

export async function sendSecurityNotificationEmail(to: string, event: string): Promise<boolean> {
  const templateId = process.env.EMAILJS_SECURITY_TEMPLATE_ID;
  if (!templateId || !process.env.EMAILJS_SERVICE_ID || !process.env.EMAILJS_PUBLIC_KEY || !process.env.EMAILJS_SECRET_KEY) {
    console.warn("[EmailJS] Modèle de notification de sécurité non configuré.");
    return false;
  }

  try {
    await emailjs.send(
      process.env.EMAILJS_SERVICE_ID,
      templateId,
      { email: to, event, time: new Date().toISOString() },
      {
        publicKey: process.env.EMAILJS_PUBLIC_KEY,
        privateKey: process.env.EMAILJS_SECRET_KEY,
      },
    );
    return true;
  } catch (error) {
    console.error("[EmailJS] Échec de l'envoi d'une notification de sécurité.", error instanceof Error ? error.name : "UnknownError");
    return false;
  }
}

/**
 * Génère un code aléatoire à 6 chiffres de manière cryptographiquement sûre.
 */
export function generateVerificationCode(): string {
  return String(randomInt(100_000, 1_000_000));
}
