import { ERA_PLAYLISTS, type EraPlaylist, type Video } from "./archive-types";

export const PERSONAL_PLAYLISTS = [
  { name: "가을의 온도", member: "가을", channelId: "UCEfXdXf6rDt-X59JjrpeenA", handle: "@gaeul_mood" },
  { name: "따라해볼레이", member: "레이", channelId: "UC4ZF3-w9ENwXTczPPZG6fng", handle: "@Follow_Rei" },
] as const;
export type PersonalPlaylist = (typeof PERSONAL_PLAYLISTS)[number]["name"];
export type QuickPlaylist = EraPlaylist | PersonalPlaylist;

export function isPersonalPlaylist(name: string | null): name is PersonalPlaylist {
  return PERSONAL_PLAYLISTS.some(item => item.name === name);
}
export function quickPlaylists(members: readonly string[]): QuickPlaylist[] {
  return [...PERSONAL_PLAYLISTS.filter(item => members.includes(item.member)).map(item => item.name), ...ERA_PLAYLISTS];
}
export function quickPlaylistOwner(name: QuickPlaylist | null): string | null {
  return PERSONAL_PLAYLISTS.find(item => item.name === name)?.member ?? name?.match(/^(.+?)\(/)?.[1] ?? null;
}
export function matchesQuickPlaylist(video: Pick<Video,"group"|"channel"|"playlists"> & {category?: string}, name: QuickPlaylist): boolean {
  if (!isPersonalPlaylist(name)) return (video.playlists ?? []).includes(name);
  // These categories are assigned only from the verified personal channel IDs.
  // Do not match description mentions or fan-uploaded clips solely by title.
  return (video.group ?? "").split(",").map(part => part.trim()).includes("IVE") && video.category === name && video.channel === name;
}
