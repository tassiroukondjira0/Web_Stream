import { NextResponse } from "next/server";
import { normalizeContactMessage } from "@/lib/contact-message";
import { sendContactMessageNotifications } from "@/lib/emailjs";
import { prisma } from "@/lib/prisma";
import { readRequestBodyLimited } from "@/lib/request-body";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { isHoneypotTriggered } from "@/lib/anti-spam";

export async function POST(request: Request) {
  const retryAfter = await rateLimit(request, "contact", 5, 15 * 60_000);
  if (retryAfter) return tooManyRequests(retryAfter);

  const body = await readRequestBodyLimited(request, 16_000);
  if (!body) {
    return NextResponse.json({ error: "Le message est trop volumineux." }, { status: 413 });
  }

  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  if (isHoneypotTriggered(input)) {
    return NextResponse.json({ success: true }, { status: 201 });
  }

  const contactMessage = normalizeContactMessage(input);
  if (!contactMessage) {
    return NextResponse.json(
      { error: "Vérifiez les champs du formulaire et réessayez." },
      { status: 400 },
    );
  }

  try {
    await prisma.contactMessage.create({ data: contactMessage });

    try {
      const admins = await prisma.user.findMany({
        where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } },
        select: { email: true },
      });
      if (admins.length === 0) {
        console.warn("Message de contact enregistré, mais aucun administrateur n'a été trouvé.");
      } else {
        const result = await sendContactMessageNotifications(
          admins.map((admin) => admin.email),
          contactMessage,
        );
        if (result.failed > 0 || result.error) {
          console.error("Échec de notification des administrateurs pour un message de contact :", {
            failed: result.failed,
            error: result.error,
          });
        }
      }
    } catch (error) {
      console.error("Message de contact enregistré, mais notification des administrateurs échouée :", error);
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error("Erreur d'enregistrement du message de contact :", error);
    return NextResponse.json(
      { error: "Impossible d'enregistrer votre message pour le moment. Réessayez plus tard." },
      { status: 500 },
    );
  }
}