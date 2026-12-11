import { NextResponse } from "next/server";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getProfileImageExtension } from "@/lib/profile-image";

/**
 * PUT /api/auth/profile/image
 * Met à jour la photo de profil de l'utilisateur connecté.
 * Accepte un multipart/form-data avec un champ "image" (fichier image).
 * L'image est stockée dans PostgreSQL pour survivre aux redéploiements Render.
 * Son URL publique est enregistrée sur User.image.
 */
export async function PUT(request: Request) {
  try {
    const retryAfter = await rateLimit(request, "auth-profile-image", 5, 5 * 60_000);
    if (retryAfter) return tooManyRequests(retryAfter);

    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("image") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Aucune image fournie." }, { status: 400 });
    }

    const ext = getProfileImageExtension(file.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Format d'image non supporté (JPEG, PNG, WEBP, GIF)." },
        { status: 400 }
      );
    }

    const maxSize = 5 * 1024 * 1024; // 5 Mo
    if (file.size > maxSize) {
      return NextResponse.json({ error: "L'image ne doit pas dépasser 5 Mo." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const imageUrl = `/uploads/avatars/avatar-${user.id}.${ext}?v=${Date.now()}`;

    await prisma.$transaction([
      prisma.profileImage.upsert({
        where: { userId: user.id },
        update: { contentType: file.type, data: buffer },
        create: { userId: user.id, contentType: file.type, data: buffer },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { image: imageUrl },
      }),
    ]);

    return NextResponse.json({
      success: true,
      image: imageUrl,
      message: "Photo de profil mise à jour.",
    });
  } catch (error) {
    console.error("Erreur upload photo de profil :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * DELETE /api/auth/profile/image
 * Supprime la photo de profil de l'utilisateur connecté.
 */
export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    await prisma.$transaction([
      prisma.profileImage.deleteMany({ where: { userId: user.id } }),
      prisma.user.update({ where: { id: user.id }, data: { image: null } }),
    ]);

    return NextResponse.json({ success: true, message: "Photo de profil supprimée." });
  } catch (error) {
    console.error("Erreur suppression photo de profil :", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
