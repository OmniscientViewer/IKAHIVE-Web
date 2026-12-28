export type AirItem = {
  id: string; group: string; title: string; at: string;
  state: "live" | "scheduled" | "processing"; viewers?: number; embed: boolean;
};

type Video = {
  id: string;
  snippet?: { channelId: string; title: string; liveBroadcastContent: string };
  status?: { privacyStatus: string; embeddable?: boolean; uploadStatus?: string };
  liveStreamingDetails?: {
    actualStartTime?: string; actualEndTime?: string;
    scheduledStartTime?: string; concurrentViewers?: string;
  };
  contentDetails?: { duration?: string };
};

export function broadcasts(videos: Video[], channels: Record<string,string>, now = Date.now()) {
  const rows: AirItem[] = [];
  for (const {id, snippet: s, status, liveStreamingDetails: d, contentDetails} of videos) {
    if (!s || !d || status?.privacyStatus !== "public" || !Object.hasOwn(channels,s.channelId)
        || !/^[\w-]{11}$/.test(id) || !s.title || /berriz|베리즈|bubble[\s_-]*live|버블[\s_-]*라이브/i.test(s.title)) continue;
    const at = d.actualEndTime || d.actualStartTime || d.scheduledStartTime;
    if (!at || !Number.isFinite(Date.parse(at))) continue;
    const age = now - Date.parse(at);
    const base = {id, title:s.title, group:channels[s.channelId], at, embed:status.embeddable === true};
    if (d.actualEndTime) {
      // The normal collector owns the replay once YouTube finishes processing it.
      if (d.actualStartTime && age >= 0 && age < 3600000 &&
          (status.uploadStatus !== "processed" || !/[1-9]/.test(contentDetails?.duration || ""))) {
        rows.push({...base,state:"processing"});
      }
    } else if (s.liveBroadcastContent === "live" && d.actualStartTime) {
      const viewers = Number(d.concurrentViewers);
      rows.push({...base,state:"live",viewers:Number.isSafeInteger(viewers) && viewers >= 0 ? viewers : undefined});
    } else if (s.liveBroadcastContent === "upcoming" && !d.actualStartTime && age < 6*3600000) {
      rows.push({...base,state:"scheduled"});
    }
  }
  const order = {live:0, scheduled:1, processing:2};
  return rows.sort((a,b)=>order[a.state]-order[b.state] || Date.parse(a.at)-Date.parse(b.at));
}
