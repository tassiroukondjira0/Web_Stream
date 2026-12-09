import { NextResponse } from "next/server";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { mkdir, writeFile, unlink } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";

/**
 * PUT /api/auth/profile/image
 * Met à jour la photo de profil de l'utilisateur connecté.
 * Accepte un multipart/form-data avec un champ "image" (fichier image).
 * Le fichier est stocké dans public/uploads/avatars/[userId].ext
 * et l'URL est enregistrée sur User.image.
 */
export async function PUT(request: Request) {
  try {
    const retryAfter = rateLimit(request, "auth-profile-image", 5, 5 * 60_000);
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

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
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

    // Déterminer l'extension à partir du MIME type
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const ext = extMap[file.type];

    const uploadDir = join(process.cwd(), "public", "uploads", "avatars");
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true });
    }

    const fileName = `avatar-${user.id}.${ext}`;
    const filePath = join(uploadDir, fileName);

    // Supprimer l'ancienne image si elle existe (autre extension)
    for (const e of Object.values(extMap)) {
      const oldPath = join(uploadDir, `avatar-${user.id}.${e}`);
      if (existsSync(oldPath) && oldPath !== filePath) {
        await unlink(oldPath).catch(() => {});
      }
    }

    await writeFile(filePath, buffer);

    const imageUrl = `/uploads/avatars/${fileName}`;

    await prisma.user.update({
      where: { id: user.id },
      data: { image: imageUrl },
    });

    return NextResponse.json({
      success: true,
      image: imageUrl,
      message: "Photo de profil mise à jour.",
    });
  } catch (error) {
    console.error("Erreur upload photo de profil :", error);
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

    if (user.image) {
      try {
        const oldPath = join(process.cwd(), "public", user.image);
        if (existsSync(oldPath)) {
          await unlink(oldPath);
        }
      } catch {
        // Ignore les erreurs de suppression du fichier physique
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { image: null },
      });
    }

    return NextResponse.json({ success: true, message: "Photo de profil supprimée." });
  } catch (error) {
    console.error("Erreur suppression photo de profil :", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
