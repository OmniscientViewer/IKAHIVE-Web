// Berriz and Bubble LIVE reuploads are archived only from the operator's channel.
//
// Any other channel's version of the show - full, subbed, edited, split, clipped
// or short - stays out of IKAHIVE in every table and under every category, so a
// re-upload cannot reach the site by re-filing itself as Variety or Contents.
// The channel decides, not the title or the table: the operator id is
// authoritative, the channel name is the fallback for rows written before the id
// was stored, and a Berriz row whose source is not established is refused too.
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
// Mirrored in berriz_source.py. Confirmed IDs survive source-data pruning.
export const BLOCKED_COMMUNITY_LIVE_IDS = new Set(["oDgSSqnkiFY", "Y1Nbpj_eWV8"]);
const BUBBLE_LIVE_WORD = /(?:^|[^A-Za-z])bubble[\s_-]*(?:live(?![A-Za-z])|라이브)|버블[\s_-]*(?:라이브|live(?![A-Za-z]))/i;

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

type SourceRow = {
  video_id?: string | null;
  id?: string | null;
  title?: string | null;
  channel?: string | null;
  channel_id?: string | null;
};

// The category is deliberately not consulted: a re-upload that re-files itself
// under Variety, Contents or Shorts is the case this rule exists for.
export function isForeignBerrizRow(row: SourceRow): boolean {
  if (!isBerrizTitle(row.title)) return false;
  if (!(row.channel_id ?? "").trim() && !(row.channel ?? "").trim()) return false;
  return !isOperatorChannel(row.channel_id, row.channel);
}

// A Berriz row with no id and no channel name proves nothing about who published
// it, so it is not archived until the source is confirmed.
export function isUnverifiedBerrizRow(row: SourceRow): boolean {
  if (!isBerrizTitle(row.title)) return false;
  return !(row.channel_id ?? "").trim() && !(row.channel ?? "").trim();
}

export function isBlockedBubbleLiveRow(row: SourceRow): boolean {
  if (BLOCKED_COMMUNITY_LIVE_IDS.has((row.video_id || row.id || "").trim())) return true;
  return BUBBLE_LIVE_WORD.test((row.title ?? "").trim()) && !isOperatorChannel(row.channel_id, row.channel);
}

export function isBlockedBerrizRow(row: SourceRow): boolean {
  return isForeignBerrizRow(row) || isUnverifiedBerrizRow(row) || isBlockedBubbleLiveRow(row);
}
