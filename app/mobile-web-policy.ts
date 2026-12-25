// Keep the old mobile archive and all deep links available. Only the normal mobile
// browser homepage shows the Android-first guide. Desktop and installed Android
// clients continue to use the current archive without a redirect.
type Params = Record<string, string | string[] | undefined>;
export function shouldShowAppGuide(userAgent: string, params: Params): boolean {
  if (/IKAHIVE-(?:Android|NEXT)/i.test(userAgent)) return false;
  if (!/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(userAgent)) return false;
  if (params.view === "archive") return false;
  return !["v", "tab", "group", "member", "year", "q", "channel"].some(key => Boolean(params[key]));
}
