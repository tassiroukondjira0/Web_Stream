import { Resend } from "resend";
import { getAppUrl } from "@/lib/env";
import { buildNewsletterUnsubscribeUrl } from "@/lib/newsletter-unsubscribe";

export interface NewsletterEmailContent {
  title: string;
  message: string;
  link: string | null;
}

export interface NewsletterEmailMessage {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

export interface NewsletterRecipient {
  email: string;
  unsubscribeToken: string;
}

type NewsletterEmailSender = (
  recipient: string,
  message: NewsletterEmailMessage,
  from: string,
) => Promise<void>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderNewsletterBody(message: string): string {
  return message
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const rendered: string[] = [];
      let textLines: string[] = [];
      let bulletLines: string[] = [];
      const flushText = () => {
        if (textLines.length > 0) {
          rendered.push(`<p style="margin:0 0 16px;color:#344054;font-size:15px;line-height:1.8">${textLines
            .map(escapeHtml)
            .join("<br />")}</p>`);
          textLines = [];
        }
      };
      const flushBullets = () => {
        if (bulletLines.length > 0) {
          rendered.push(`<ul style="margin:0;padding:0 0 0 22px;color:#344054;font-size:15px;line-height:1.8">${bulletLines
            .map((line) => `<li style="padding-left:4px">${escapeHtml(line.slice(2))}</li>`)
            .join("")}</ul>`);
          bulletLines = [];
        }
      };

      for (const line of block.split(/\r?\n/).map((value) => value.trim())) {
        if (/^(TENDANCES|DERNIERS AJOUTS)$/i.test(line)) {
          flushText();
          flushBullets();
          rendered.push(`<h2 style="margin:28px 0 12px;color:#172554;font-size:18px;line-height:1.4">${escapeHtml(line)}</h2>`);
        } else if (line.startsWith("• ")) {
          flushText();
          bulletLines.push(line);
        } else {
          flushBullets();
          textLines.push(line);
        }
      }

      flushText();
      flushBullets();
      return rendered.join("");
    })
    .join("");
}

export function buildNewsletterEmailMessage(
  content: NewsletterEmailContent,
  options: { appUrl?: string; unsubscribeUrl: string },
): NewsletterEmailMessage {
  const appUrl = options.appUrl ?? getAppUrl();
  const parsedNewsletterLink = content.link ? new URL(content.link, appUrl) : null;
  if (parsedNewsletterLink && !["http:", "https:"].includes(parsedNewsletterLink.protocol)) {
    throw new Error("Le lien de la newsletter doit utiliser HTTP ou HTTPS.");
  }
  const newsletterLink = parsedNewsletterLink?.toString() ?? null;
  const unsubscribeUrl = new URL(options.unsubscribeUrl, appUrl).toString();
  const escapedTitle = escapeHtml(content.title);
  const newsletterBody = renderNewsletterBody(content.message);
  const linkHtml = newsletterLink
    ? `<tr><td align="center" style="padding:12px 0 8px"><a href="${escapeHtml(newsletterLink)}" style="display:inline-block;background:#2563eb;border-radius:6px;color:#ffffff;font-size:15px;font-weight:700;padding:14px 24px;text-decoration:none">Découvrir les nouveautés</a></td></tr>`
    : "";
  const linkText = newsletterLink ? `\n\nDécouvrir les nouveautés : ${newsletterLink}` : "";
  const unsubscribeHtml = `<p style="margin:16px 0 0;text-align:center"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#667085;font-size:12px">Se désinscrire de la newsletter</a></p>`;
  const html = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escapedTitle}</title>
  </head>
  <body style="margin:0;background:#f2f4f7;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f2f4f7">
      <tr>
        <td align="center" style="padding:32px 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;border-collapse:collapse;background:#ffffff;border-radius:12px;overflow:hidden">
            <tr>
              <td style="padding:24px 32px;background:#111827;color:#ffffff">
                <div style="font-size:20px;font-weight:700;letter-spacing:1px">Web_Stream</div>
                <div style="margin-top:6px;color:#cbd5e1;font-size:13px">Votre sélection de la semaine</div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px">
                <p style="margin:0 0 10px;color:#2563eb;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase">La newsletter</p>
                <h1 style="margin:0 0 24px;color:#111827;font-size:26px;line-height:1.3">${escapedTitle}</h1>
                ${newsletterBody}
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
                  ${linkHtml}
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;border-top:1px solid #e5e7eb;color:#667085;font-size:12px;line-height:1.6">L’actualité de votre catalogue Web_Stream.${unsubscribeHtml}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject: content.title,
    text: `${content.message}${linkText}\n\nSe désinscrire de la newsletter : ${unsubscribeUrl}`,
    html,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export async function deliverNewsletterCampaign(
  recipients: NewsletterRecipient[],
  content: NewsletterEmailContent,
  from: string,
  sendEmail: NewsletterEmailSender,
  appUrl = getAppUrl(),
): Promise<{ sent: number; failed: number; error?: string }> {
  let sent = 0;
  let failed = 0;
  let firstError: string | undefined;

  for (let index = 0; index < recipients.length; index += 10) {
    const batch = recipients.slice(index, index + 10);
    const results = await Promise.allSettled(batch.map(async (recipient) => {
      const unsubscribeUrl = buildNewsletterUnsubscribeUrl(recipient.unsubscribeToken, appUrl);
      const message = buildNewsletterEmailMessage(content, { appUrl, unsubscribeUrl });
      await sendEmail(recipient.email, message, from);
    }));

    for (const result of results) {
      if (result.status === "fulfilled") {
        sent++;
      } else {
        failed++;
        firstError ??= result.reason instanceof Error ? result.reason.message : String(result.reason);
      }
    }
  }

  return { sent, failed, error: firstError };
}

export async function sendNewsletterCampaign(
  recipients: NewsletterRecipient[],
  content: NewsletterEmailContent,
): Promise<{ sent: number; failed: number; error?: string }> {
  if (recipients.length === 0) return { sent: 0, failed: 0 };

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey) {
    return {
      sent: 0,
      failed: recipients.length,
      error: "Variable d'environnement RESEND_API_KEY non configurée.",
    };
  }
  if (!from) {
    return {
      sent: 0,
      failed: recipients.length,
      error: "Variable d'environnement RESEND_FROM_EMAIL non configurée.",
    };
  }

  let appUrl: string;
  try {
    appUrl = getAppUrl();
  } catch (error) {
    return {
      sent: 0,
      failed: recipients.length,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const resend = new Resend(apiKey);
  return deliverNewsletterCampaign(recipients, content, from, async (recipient, email, sender) => {
    const { error } = await resend.emails.send({
      from: sender,
      to: recipient,
      subject: email.subject,
      text: email.text,
      html: email.html,
      headers: email.headers,
    });
    if (error) throw new Error(error.message);
  }, appUrl);
}