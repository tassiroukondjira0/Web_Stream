import { prisma } from "@/lib/prisma";
import { getProfileImageExtension, parseProfileImageFilename } from "@/lib/profile-image";

const missingAvatar = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="64" fill="#27213b"/>
  <circle cx="64" cy="47" r="23" fill="#a78bfa"/>
  <path d="M22 117c3-25 19-38 42-38s39 13 42 38" fill="#a78bfa"/>
</svg>`;

function missingAvatarResponse() {
  return new Response(missingAvatar, {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Content-Type": "image/svg+xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  const parsed = parseProfileImageFilename(filename);
  if (!parsed) return new Response(null, { status: 404 });

  const image = await prisma.profileImage.findUnique({
    where: { userId: parsed.userId },
    select: { contentType: true, data: true },
  });
  if (!image) return missingAvatarResponse();
  if (!getProfileImageExtension(image.contentType)) return missingAvatarResponse();

  return new Response(Buffer.from(image.data), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Content-Type": image.contentType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}