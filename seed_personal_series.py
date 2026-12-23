"""Import verified personal-channel episode metadata into existing contents.json.
Optional backfill reads official public tab metadata; no downloading videos."""
import argparse, json, re, subprocess, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
CHANNELS={"가을의 온도":("가을","UCEfXdXf6rDt-X59JjrpeenA"),"따라해볼레이":("레이","UC4ZF3-w9ENwXTczPPZG6fng")}
def load(name): return json.loads((ROOT/name).read_text(encoding="utf-8"))
def row(seed):
    channel=seed["channel"]; member,cid=CHANNELS[channel]
    vid=seed["video_id"]; date=seed["date"]
    if not re.fullmatch(r"[\w-]{11}",vid) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",date) or not seed["title"]: raise ValueError(seed)
    short=seed.get("shorts") is True
    return dict(video_id=vid,title=seed["title"],date=date,published_at=date,group="IVE",member=member,channel=channel,category=channel,bucket="Original Contents",duration=seed.get("duration"),thumbnail_url=f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",description="",shorts=short,shorts_bucket="Official / Challenge" if short else None,url=f"https://www.youtube.com/{'shorts/' if short else 'watch?v='}{vid}")
def import_rows(contents,others,seeds):
    seen={x.get("video_id") for x in contents+others}; added=[]
    for seed in seeds:
        item=row(seed)
        if item["video_id"] not in seen: seen.add(item["video_id"]);added.append(item)
    return sorted(added,key=lambda x:x["date"],reverse=True)+contents,added
def backfill():
    result=[]; failures=[]
    for channel,(_,cid) in CHANNELS.items():
        for tab in ("videos","shorts"):
            url=f"https://www.youtube.com/channel/{cid}/{tab}"
            try:
                # Public channel metadata only. No extraction of media streams or downloads.
                p=subprocess.run([sys.executable,"-m","yt_dlp","--skip-download","--flat-playlist","--dump-single-json","--ignore-errors","--socket-timeout","12","--retries","1",url],capture_output=True,text=True,timeout=90)
                data=json.loads(p.stdout); entries=data.get("entries") or []
                print(channel,tab,"listed",len(entries))
                for e in entries:
                    if not isinstance(e,dict): continue
                    vid=e.get("id");title=e.get("title");d=e.get("upload_date")
                    if not isinstance(vid,str) or not re.fullmatch(r"[\w-]{11}",vid) or not title or not isinstance(d,str) or not re.fullmatch(r"\d{8}",d):continue
                    result.append(dict(channel=channel,video_id=vid,title=title,date=f"{d[:4]}-{d[4:6]}-{d[6:]}",shorts=tab=="shorts",duration=e.get("duration")))
            except (subprocess.TimeoutExpired,ValueError,TypeError) as exc:
                failures.append((channel,tab));print("backfill unavailable",channel,tab,str(exc)[:100])
    print("backfill dated entries",len(result),"failed tabs",failures)
    return result
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--scan",action="store_true");args=ap.parse_args()
    seeds=load("data/personal-series-seeds.json")
    if args.scan: seeds+=backfill()
    contents=load("contents.json");others=load("videos.json")+load("youtube_lives.json")
    updated,added=import_rows(contents,others,seeds)
    if added:
        (ROOT/"contents.json").write_text(json.dumps(updated,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    # Preserve unrelated source rows and avoid crosscheck side effects; rebuild derived catalog only.
    from unified import build_catalog
    catalog=build_catalog()
    (ROOT/"catalog.json").write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("new official IDs",len(added),"by channel",{name:sum(x["channel"]==name for x in added) for name in CHANNELS})
