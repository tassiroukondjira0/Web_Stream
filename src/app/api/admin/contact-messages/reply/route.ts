import { NextResponse } from "next/server";
import { getCurrentUserFromRequest, hasAdminAccess } from "@/lib/auth";
import { sendContactMessageReply } from "@/lib/emailjs";
import { normalizeContactMessage, normalizeContactReply } from "@/lib/contact-message";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !hasAdminAccess(user.role)) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }

    const body = await readRequestBodyLimited(request, 24_000);
    if (!body) {
      return NextResponse.json({ error: "La réponse est trop volumineuse." }, { status: 413 });
    }

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const reply = normalizeContactReply(input);
    if (!reply) {
      return NextResponse.json(
        { error: "Le message de réponse est requis et ne doit pas dépasser 5 000 caractères." },
        { status: 400 },
      );
    }

    const contact = await prisma.contactMessage.findUnique({
      where: { id: reply.messageId },
      select: { name: true, email: true, subject: true, message: true },
    });
    if (!contact) {
      return NextResponse.json({ error: "Ce message de contact est introuvable." }, { status: 404 });
    }

    const validatedContact = normalizeContactMessage(contact);
    if (!validatedContact) {
      return NextResponse.json({ error: "Les informations de ce message sont invalides." }, { status: 500 });
    }

    const result = await sendContactMessageReply(validatedContact, reply.reply);
    if (!result.sent) {
      return NextResponse.json(
        { error: result.error || "Impossible d'envoyer la réponse." },
        { status: 503 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur lors de la réponse à un message de contact :", error);
    return NextResponse.json({ error: "Impossible d'envoyer la réponse pour le moment." }, { status: 500 });
  }
}