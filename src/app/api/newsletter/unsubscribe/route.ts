import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import {
  isNewsletterUnsubscribeRequest,
  renderNewsletterUnsubscribePage,
} from "@/lib/newsletter-unsubscribe";

function htmlResponse(html: string, status = 200) {
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function getToken(request: Request): string | null {
  const token = new URL(request.url).searchParams.get("token");
  return token && token.length <= 128 ? token : null;
}

function unavailableResponse() {
  return htmlResponse("<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><title>Service indisponible</title><body><p>Le service est temporairement indisponible. Réessayez plus tard.</p></body></html>", 503);
}

function invalidLinkResponse(status: number) {
  return htmlResponse("<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><title>Lien invalide</title><body><p>Ce lien de désinscription est invalide ou expiré.</p></body></html>", status);
}

export async function GET(request: Request) {
  if (process.env.DATABASE_READY !== "true") return unavailableResponse();

  const token = getToken(request);
  if (!token) {
    return invalidLinkResponse(400);
  }

  try {
    const subscriber = await prisma.newsletterSubscriber.findUnique({
      where: { unsubscribeToken: token },
      select: { unsubscribedAt: true },
    });
    if (!subscriber) return invalidLinkResponse(404);

    const actionUrl = `/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
    return htmlResponse(renderNewsletterUnsubscribePage(actionUrl, !!subscriber.unsubscribedAt));
  } catch (error) {
    console.error("newsletter unsubscribe page error:", error);
    return unavailableResponse();
  }
}

export async function POST(request: Request) {
  if (process.env.DATABASE_READY !== "true") return unavailableResponse();

  const token = getToken(request);
  if (!token) return invalidLinkResponse(400);

  const body = await readRequestBodyLimited(request, 1024);
  if (!body) return htmlResponse("<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><title>Requête invalide</title><body><p>Requête trop volumineuse.</p></body></html>", 413);
  if (!isNewsletterUnsubscribeRequest(new TextDecoder().decode(body))) {
    return invalidLinkResponse(400);
  }

  try {
    const update = await prisma.newsletterSubscriber.updateMany({
      where: { unsubscribeToken: token, unsubscribedAt: null },
      data: { unsubscribedAt: new Date() },
    });
    if (update.count === 0) {
      const subscriber = await prisma.newsletterSubscriber.findUnique({
        where: { unsubscribeToken: token },
        select: { id: true },
      });
      if (!subscriber) return invalidLinkResponse(404);
    }

    return htmlResponse(renderNewsletterUnsubscribePage("#", true));
  } catch (error) {
    console.error("newsletter unsubscribe error:", error);
    return unavailableResponse();
  }
}