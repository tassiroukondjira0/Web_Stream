const extensionByContentType: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const contentTypeByExtension: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export function getProfileImageExtension(contentType: string): string | null {
  return Object.hasOwn(extensionByContentType, contentType)
    ? extensionByContentType[contentType]
    : null;
}

export function parseProfileImageFilename(
  filename: string,
): { userId: string; contentType: string } | null {
  const match = /^avatar-([a-z0-9]+)\.(jpg|png|webp|gif)$/i.exec(filename);
  if (!match) return null;

  const extension = match[2].toLowerCase();
  if (!Object.hasOwn(contentTypeByExtension, extension)) return null;

  return { userId: match[1], contentType: contentTypeByExtension[extension] };
}