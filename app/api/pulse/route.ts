import { isVerifiedChartTitle, loadChartRankings, loadMvViews } from "../../archive-hub";

export async function GET() {
  const data = loadChartRankings();
  const views = loadMvViews();
  const fallback = [
    ...views.tracks.map(t => ({source:"mv", group:t.group, title:t.title, points:[[Date.parse(views.updated_at),t.view_count]]})),
    ...data.charts.flatMap(c => c.entries.map(t => ({source:c.id, group:t.group, title:t.title, artist_verified:t.artist_verified, points:[[Date.parse(c.updated_at),t.rank]]})))
  ];
  const minute = Math.floor(Date.now()/60000);
  const address = "https://raw.githubusercontent.com/OmniscientViewer/archive-site/live-metrics/pulse.json";
  const response = await fetch(address+"?m="+minute, {next:{revalidate:55}, signal:AbortSignal.timeout(6000)})
    .catch(()=>null);
  const live = response?.ok ? await response.json().catch(()=>null) : null;
  const result = new Map<string, typeof fallback[number]>();
  for (const row of [...fallback,...(Array.isArray(live)?live:[])]) {
    if (!row || typeof row.title!=="string" || !Array.isArray(row.points)) continue;
    if (row.source !== "mv" && !isVerifiedChartTitle(row.group,row.title,row.artist_verified)) continue;
    const points:number[][] = row.points.filter((p:unknown)=>Array.isArray(p) && Number.isFinite(p[0]) && p[0]>0 && Number.isFinite(p[1]));
    if (!points.length) continue;
    const key = [row.source,row.group,row.title].join(":");
    const old = result.get(key)?.points || [];
    if (old.length && old[0][0] > points[points.length-1][0]) points.push(old[0]);
    result.set(key,{...row,points});
  }
  return Response.json({series:[...result.values()],version:process.env.VERCEL_GIT_COMMIT_SHA || "local"},
    {headers:{"Cache-Control":"public, max-age=0, s-maxage=25"}});
}
