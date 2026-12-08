import { SignJWT, jwtVerify } from "jose";

const NOTIFICATION_SOCKET_AUDIENCE = "cinemax-notifications";

export function getNotificationSocketSecret(): string {
  const secret = process.env.NOTIFICATION_SOCKET_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("NOTIFICATION_SOCKET_SECRET doit contenir au moins 32 caractères.");
  }
  return secret;
}

function getNotificationSocketBaseUrl(): URL | null {
  const value = process.env.NOTIFICATION_SOCKET_URL?.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    if (!["https:", "http:", "wss:", "ws:"].includes(url.protocol)) return null;
    if (url.username || url.password || url.search || url.hash) return null;
    if (process.env.NODE_ENV === "production" && ["http:", "ws:"].includes(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

export function getNotificationSocketUrl(): string | null {
  const url = getNotificationSocketBaseUrl();
  if (!url) return null;
  url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  return url.toString();
}

export function getNotificationSocketPublishUrl(): string | null {
  const url = getNotificationSocketBaseUrl();
  if (!url) return null;
  url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "https:" : "http:";
  url.pathname = "/publish";
  return url.toString();
}

export async function createNotificationSocketTicket(
  userId: string,
  secret?: string,
): Promise<string> {
  if (!userId.trim()) throw new Error("Un identifiant utilisateur est requis.");
  const signingSecret = secret ?? getNotificationSocketSecret();

  return new SignJWT({ purpose: "notifications:socket" })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(NOTIFICATION_SOCKET_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(new TextEncoder().encode(signingSecret));
}

export async function verifyNotificationSocketTicket(
  ticket: string,
  secret?: string,
): Promise<string | null> {
  try {
    const signingSecret = secret ?? getNotificationSocketSecret();
    const { payload } = await jwtVerify(ticket, new TextEncoder().encode(signingSecret), {
      algorithms: ["HS256"],
      audience: NOTIFICATION_SOCKET_AUDIENCE,
    });
    if (payload.purpose !== "notifications:socket" || typeof payload.sub !== "string") return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export async function publishNotificationUpdates(userIds: string[]): Promise<void> {
  const publishUrl = getNotificationSocketPublishUrl();
  let secret: string;
  try {
    secret = getNotificationSocketSecret();
  } catch {
    return;
  }
  if (!publishUrl || userIds.length === 0) return;

  const uniqueUserIds = Array.from(new Set(userIds.filter((id) => typeof id === "string" && id.length > 0)));
  for (let offset = 0; offset < uniqueUserIds.length; offset += 250) {
    try {
      const response = await fetch(publishUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({ userIds: uniqueUserIds.slice(offset, offset + 250) }),
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) {
        console.warn(`Publication WebSocket des notifications refusée (HTTP ${response.status}).`);
      }
    } catch (error) {
      console.warn("Publication WebSocket des notifications indisponible:", error);
    }
  }
}