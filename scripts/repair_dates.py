import datetime as dt, json, os, pathlib, urllib.parse, urllib.request, argparse
p=argparse.ArgumentParser(); p.add_argument('--apply',action='store_true'); a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
files={n:json.loads((root/n).read_text(encoding='utf-8')) for n in ('contents.json','catalog.json')}
def valid(v):
    try: return dt.date.fromisoformat(v).isoformat()==v
    except (TypeError,ValueError): return False
missing={x['video_id'] for x in files['contents.json'] if not valid(x.get('date'))}
key=os.environ['YOUTUBE_API_KEY']; found={}
for i in range(0,len(missing),50):
    ids=sorted(missing)[i:i+50]; q=urllib.parse.urlencode(dict(part='snippet,liveStreamingDetails',id=','.join(ids),key=key))
    try:
        with urllib.request.urlopen('https://www.googleapis.com/youtube/v3/videos?'+q,timeout=30) as r: data=json.load(r)
    except Exception: raise SystemExit('API request failed; no files changed') from None
    for x in data.get('items',[]):
        stamp=x.get('liveStreamingDetails',{}).get('actualStartTime') or x.get('snippet',{}).get('publishedAt')
        if stamp and x['id'] in missing:
            t=dt.datetime.fromisoformat(stamp.replace('Z','+00:00')); found[x['id']]=(t.astimezone(dt.timezone(dt.timedelta(hours=9))).date().isoformat(),stamp)
for n,rows in files.items():
    for x in rows:
        if x.get('video_id') in found and valid(x.get('date')) and x['date']!=found[x['video_id']][0]: raise SystemExit('Existing date conflict; no files changed')
    for x in rows:
        if x.get('video_id') in found and not valid(x.get('date')):
            x['date']=found[x['video_id']][0]
print(json.dumps(dict(missing=len(missing),verified=len(found),unresolved=sorted(missing-found.keys())),indent=2))
if a.apply and found:
    for n,rows in files.items():
        path=root/n; tmp=path.with_suffix('.tmp'); tmp.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n',encoding='utf-8'); tmp.replace(path)
