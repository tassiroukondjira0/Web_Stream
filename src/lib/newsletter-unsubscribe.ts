import { getAppUrl } from "@/lib/env";

export function buildNewsletterUnsubscribeUrl(token: string, appUrl = getAppUrl()): string {
  const url = new URL("/api/newsletter/unsubscribe", appUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

export function isNewsletterUnsubscribeRequest(body: string): boolean {
  const parameters = new URLSearchParams(body);
  return parameters.get("List-Unsubscribe") === "One-Click" || parameters.get("unsubscribe") === "confirm";
}

export function renderNewsletterUnsubscribePage(actionUrl: string, alreadyUnsubscribed = false): string {
  if (alreadyUnsubscribed) {
    return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Désinscription effectuée</title><body style="margin:0;padding:48px 20px;background:#f2f4f7;font-family:Arial,Helvetica,sans-serif;color:#202124"><main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:12px"><h1>Désinscription effectuée</h1><p>Cette adresse ne recevra plus la newsletter.</p></main></body></html>`;
  }

  const safeActionUrl = actionUrl
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Se désinscrire</title><body style="margin:0;padding:48px 20px;background:#f2f4f7;font-family:Arial,Helvetica,sans-serif;color:#202124"><main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:12px"><h1>Se désinscrire de la newsletter</h1><p>Confirmez votre choix pour ne plus recevoir nos e-mails d’actualité.</p><form method="post" action="${safeActionUrl}"><input type="hidden" name="unsubscribe" value="confirm"><button type="submit" style="padding:12px 20px;border:0;border-radius:6px;background:#2563eb;color:#fff;font-size:15px;cursor:pointer">Confirmer ma désinscription</button></form></main></body></html>`;
}