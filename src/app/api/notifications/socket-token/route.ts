import { NextResponse } from "next/server";
import {
  getBearerTokenFromRequest,
  getCurrentUser,
  getCurrentUserFromRequest,
} from "@/lib/auth";
import {
  createNotificationSocketTicket,
  getNotificationSocketSecret,
  getNotificationSocketUrl,
} from "@/lib/notification-socket";

const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: Request) {
  const bearerToken = getBearerTokenFromRequest(request);
  const user = bearerToken
    ? await getCurrentUserFromRequest(request)
    : await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401, headers: noStoreHeaders });
  }

  const socketUrl = getNotificationSocketUrl();
  try {
    getNotificationSocketSecret();
  } catch {
    return NextResponse.json(
      { error: "Le service de notifications en temps réel n'est pas configuré." },
      { status: 503, headers: noStoreHeaders },
    );
  }
  if (!socketUrl) {
    return NextResponse.json(
      { error: "Le service de notifications en temps réel n'est pas configuré." },
      { status: 503, headers: noStoreHeaders },
    );
  }

  const ticket = await createNotificationSocketTicket(user.id);
  return NextResponse.json({ socketUrl, ticket }, { headers: noStoreHeaders });
}