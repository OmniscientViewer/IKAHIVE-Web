// The Berriz LIVE tab must never show another channel's re-upload.
//
// Every row in videos.json is rendered as an operator Berriz LIVE episode, and
// the RSS sync can prepend more at request time. Neither the label nor the feed
// proves the owner, so the operator channel id is checked here as well, in the
// one place both the PC and the mobile web read their video list from.
// Keep in step with berriz_source.py.

export const OPERATOR_CHANNEL_ID = "UCrc2h8rVQ8reval5l8bYzcw";
export const OPERATOR_HANDLE = "@Omniscient_Viewpoint";

const OPERATOR_NAMES = new Set([
  "전지적시청자의시점",
  "omniscient viewpoint",
  "omniscient view point",
  "omniscient_viewpoint",
  "omniscientviewpoint",
]);

const OPERATOR_TITLE = /^\d{6}\s*.+?\|\|.+$/;
const BERRIZ_WORD = /berriz|베리즈/i;

export function isOperatorChannel(channelId?: string | null, channel?: string | null): boolean {
  const id = (channelId ?? "").trim();
  if (id) return id === OPERATOR_CHANNEL_ID;
  const name = (channel ?? "").trim().toLowerCase().replace(/^@/, "");
  return name.length > 0 && OPERATOR_NAMES.has(name);
}

export function isBerrizTitle(title?: string | null): boolean {
  const text = (title ?? "").trim();
  return text.length > 0 && (BERRIZ_WORD.test(text) || OPERATOR_TITLE.test(text));
}

// The category is deliberately not consulted: a re-upload that re-files itself
// under Variety is the case this rule exists for.
export function isForeignBerrizRow(row: {
  title?: string | null;
  channel?: string | null;
  channel_id?: string | null;
}): boolean {
  if (!isBerrizTitle(row.title)) return false;
  if (!(row.channel_id ?? "").trim() && !(row.channel ?? "").trim()) {
    // Nothing to judge here; the collector that wrote the row owns the decision.
    return false;
  }
  return !isOperatorChannel(row.channel_id, row.channel);
}
