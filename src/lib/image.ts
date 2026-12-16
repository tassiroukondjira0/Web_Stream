/** Optimize local assets; load avatars and external catalog posters directly. */
export function shouldOptimizeImage(src: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//")) {
    return !src.startsWith("/uploads/avatars/");
  }
  return false;
}
