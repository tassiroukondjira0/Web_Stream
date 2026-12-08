import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest, hasAdminAccess } from "@/lib/auth";
import { sendNewsletterCampaign } from "@/lib/resend-newsletter";
import { buildNotificationRecipientWhere, type NotificationTarget } from "@/lib/notification-target";
import { publishNotificationUpdates } from "@/lib/notification-socket";

async function requireAdmin(request: Request) {
  const user = await getCurrentUserFromRequest(request);
  if (!user || !hasAdminAccess(user.role)) return null;
  return user;
}

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }
    if (process.env.DATABASE_READY !== "true") {
      return NextResponse.json({ broadcasts: [] });
    }

    const broadcasts = await prisma.notificationBroadcast.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ broadcasts });
  } catch (error) {
    console.error("admin notification history error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const link = typeof body?.link === "string" ? body.link.trim() : null;
    const target: NotificationTarget =
      body?.target === "SUBSCRIBERS" ? "SUBSCRIBERS"
      : body?.target === "MOBILE_APP" ? "MOBILE_APP"
      : body?.target === "NEWSLETTER" ? "NEWSLETTER"
      : "ALL";
    const type = body?.type === "ANNONCE" ? "ANNONCE" : "NOUVEAUTE";

    if (!title || !message) {
      return NextResponse.json({ error: "Titre et message requis" }, { status: 400 });
    }

    const recipientWhere = buildNotificationRecipientWhere(target, admin.id);
    const users = recipientWhere
      ? await prisma.user.findMany({
          where: recipientWhere,
          select: { id: true, pushToken: true },
        })
      : [];
    const shouldSendNewsletter = target === "NEWSLETTER";
    const newsletterSubscribers = shouldSendNewsletter
      ? await prisma.newsletterSubscriber.findMany({
          where: { unsubscribedAt: null },
          select: { email: true, unsubscribeToken: true },
        })
      : [];

    if (users.length === 0 && newsletterSubscribers.length === 0) {
      return NextResponse.json({ error: "Aucun utilisateur ciblé" }, { status: 400 });
    }

    // Les nouveautés préviennent tous les inscrits à la newsletter, en plus de la cible choisie.
    const notificationIdsByUserId = new Map<string, string>();
    if (target !== "NEWSLETTER" && users.length > 0) {
      const createdNotifications = await prisma.notification.createManyAndReturn({
        data: users.map((u) => ({
          userId: u.id,
          title,
          message,
          link,
          type,
        })),
        select: { id: true, userId: true },
      });
      createdNotifications.forEach((notification) => {
        notificationIdsByUserId.set(notification.userId, notification.id);
      });
      await publishNotificationUpdates(createdNotifications.map((notification) => notification.userId));
    }

    // Envoyer les push notifications Expo aux appareils mobiles
    const recipientsByToken = new Map<string, { token: string; notificationId?: string }>();
    users.forEach((user) => {
      const token = user.pushToken?.trim();
      if (!token || recipientsByToken.has(token)) return;
      const notificationId = notificationIdsByUserId.get(user.id);
      recipientsByToken.set(token, {
        token,
        ...(notificationId ? { notificationId } : {}),
      });
    });
    const pushRecipients = Array.from(recipientsByToken.values());
    let pushSent = 0;

    for (let offset = 0; offset < pushRecipients.length; offset += 100) {
      const messages = pushRecipients.slice(offset, offset + 100).map(({ token, notificationId }) => ({
        to: token,
        sound: "default",
        title,
        body: message,
        data: notificationId || link
          ? {
              ...(notificationId ? { notificationId } : {}),
              ...(link ? { link } : {}),
            }
          : undefined,
        channelId: "default",
        priority: "high",
        ttl: 86400,
      }));
      try {
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(`Expo Push Service a répondu HTTP ${response.status}.`);

        const tickets = Array.isArray(result?.data)
          ? result.data
          : result?.data
            ? [result.data]
            : [];
        pushSent += tickets.filter((ticket: { status?: string }) => ticket.status === "ok").length;
        const failedTickets = tickets.length - tickets.filter((ticket: { status?: string }) => ticket.status === "ok").length;
        if (failedTickets > 0) console.warn(`${failedTickets} notification(s) push Expo n'ont pas été acceptées.`);
      } catch (pushError) {
        console.error('Erreur push Expo:', pushError);
      }
    }

    const newsletterResult = shouldSendNewsletter
      ? await sendNewsletterCampaign(
          newsletterSubscribers,
          { title, message, link },
        )
      : { sent: 0, failed: 0 };
    const inAppCount = target === "NEWSLETTER" ? 0 : users.length;
    const broadcast = await prisma.notificationBroadcast.create({
      data: {
        senderId: admin.id,
        senderName: admin.name,
        senderEmail: admin.email,
        title,
        message,
        link,
        target,
        type,
        recipientCount: users.length,
        pushCount: pushSent,
        newsletterSentCount: newsletterResult.sent,
        newsletterFailedCount: newsletterResult.failed,
      },
    });

    const newsletterSummary = shouldSendNewsletter
      ? `, ${newsletterResult.sent} email(s) newsletter envoyé(s)${newsletterResult.failed ? `, ${newsletterResult.failed} en échec` : ""}`
      : "";
    return NextResponse.json({
      success: true,
      count: inAppCount,
      pushSent,
      newsletterSent: newsletterResult.sent,
      newsletterFailed: newsletterResult.failed,
      broadcastId: broadcast.id,
      message: `${inAppCount} notification(s) in-app, ${pushSent} push acceptée(s)${newsletterSummary}${newsletterResult.error ? `. ${newsletterResult.error}` : ""}`,
    });
  } catch (error) {
    console.error("admin notifications error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
