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

export function VideoObjectJsonLd({ sources, selection, ...data }: VideoObjectJsonLdProps) {
  const jsonLd = buildVideoObjectJsonLd({
    ...data,
    embedUrl: getStableVidzyEmbedUrl(sources, selection),
  });
  if (!jsonLd) return null;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeVideoObjectJsonLd(jsonLd) }}
    />
  );
}