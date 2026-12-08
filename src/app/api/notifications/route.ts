import { NextResponse } from "next/server";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) return NextResponse.json({ notifications: [], unread: 0 }, { status: 401 });

    const notifications = await prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const unread = await prisma.notification.count({
      where: { userId: user.id, read: false },
    });

    return NextResponse.json({ notifications, unread });
  } catch (error) {
    console.error("notifications list error:", error);
    return NextResponse.json({ notifications: [], unread: 0 }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id : null;
    await prisma.notification.deleteMany({
      where: id ? { id, userId: user.id } : { userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("notifications delete error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
