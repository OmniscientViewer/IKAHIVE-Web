type DuplicateCandidate = {
  id: string;
  type: string;
  group: string | null;
  title: string;
  duration?: number | null;
  channel?: string | null;
  source_kind?: string | null;
};

const TOPIC_CHANNEL = /(?:^|\s)-\s*Topic$/i;

function titleKey(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function groupKey(group: string | null): string {
  return (group ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .sort()
    .join(",");
}

function contentKey(item: DuplicateCandidate): string {
  return [groupKey(item.group), titleKey(item.title), item.duration ?? ""].join("\u0000");
}

function isTopicChannel(channel: string | null | undefined): boolean {
  return TOPIC_CHANNEL.test(channel ?? "");
}

/**
 * Auto-generated "<artist> - Topic" audio rows repeat an official upload when
 * the group, normalized title and duration all match. The archive keeps both
 * source rows; only the list projection drops the audio copy.
 */
export function withoutTopicAudioDuplicates<T extends DuplicateCandidate>(items: T[]): T[] {
  const official = new Set(
    items
      .filter(
        (item) =>
          (item.type === "contents" || item.type === "shorts") &&
          item.source_kind === "official" &&
          !isTopicChannel(item.channel),
      )
      .map(contentKey),
  );
  return items.filter(
    (item) =>
      !(
        (item.type === "contents" || item.type === "shorts") &&
        isTopicChannel(item.channel) &&
        official.has(contentKey(item))
      ),
  );
}
