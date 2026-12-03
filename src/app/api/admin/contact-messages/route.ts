import { connection, NextResponse } from "next/server";
import { getCurrentUserFromRequest, hasAdminAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 50;

export async function GET(request: Request) {
  await connection();

  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !hasAdminAccess(user.role)) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }

    const cursor = new URL(request.url).searchParams.get("cursor");
    const messages = await prisma.contactMessage.findMany({
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        name: true,
        email: true,
        subject: true,
        message: true,
        createdAt: true,
      },
    });
    const hasMore = messages.length > PAGE_SIZE;
    const page = hasMore ? messages.slice(0, PAGE_SIZE) : messages;

    return NextResponse.json({
      messages: page,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    });
  } catch (error) {
    console.error("Erreur liste des messages de contact :", error);
    return NextResponse.json({ error: "Impossible de charger les messages." }, { status: 500 });
  }
}