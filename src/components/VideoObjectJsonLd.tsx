import { headers } from "next/headers";

import {
  buildVideoObjectJsonLd,
  getStableVidzyEmbedUrl,
  serializeVideoObjectJsonLd,
  type VideoObjectData,
} from "@/lib/video-object";
import type { PlayerSelection, PlayerSource } from "@/lib/player-sources";

interface VideoObjectJsonLdProps extends VideoObjectData {
  sources: PlayerSource[];
  selection?: Pick<PlayerSelection, "season" | "episode">;
}

export async function VideoObjectJsonLd({
  sources,
  selection,
  ...data
}: VideoObjectJsonLdProps) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const jsonLd = buildVideoObjectJsonLd({
    ...data,
    embedUrl: getStableVidzyEmbedUrl(sources, selection),
  });
  if (!jsonLd) return null;

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: serializeVideoObjectJsonLd(jsonLd) }}
    />
  );
}