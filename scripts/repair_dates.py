import urllib.error
import datetime as dt, json, os, pathlib, urllib.parse, urllib.request, argparse
p=argparse.ArgumentParser(); p.add_argument('--apply',action='store_true'); a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
files={n:json.loads((root/n).read_text(encoding='utf-8')) for n in ('contents.json','catalog.json')}
def valid(v):
    try: return dt.date.fromisoformat(v).isoformat()==v
    except (TypeError,ValueError): return False
missing={x['video_id'] for x in files['contents.json'] if not valid(x.get('date'))}
import subprocess, sys
found={}
for vid in sorted(missing):
    if not isinstance(vid,str) or len(vid)!=11 or not all(ch.isalnum() or ch in '-_' for ch in vid): continue
    try:
        p=subprocess.run([sys.executable,'-m','yt_dlp','--ignore-config','--no-playlist','--skip-download','--dump-single-json','--socket-timeout','15','--retries','1','https://www.youtube.com/watch?v='+vid],capture_output=True,text=True,timeout=45)
        if p.returncode: print('Unavailable:',vid); continue
        x=json.loads(p.stdout)
        if x.get('id')!=vid: continue
        stamp=x.get('release_timestamp') or x.get('timestamp')
        if stamp:
            date=dt.datetime.fromtimestamp(stamp,dt.timezone(dt.timedelta(hours=9))).date().isoformat()
        else:
            raw=x.get('release_date') or x.get('upload_date')
            if not raw: continue
            date=dt.datetime.strptime(raw,'%Y%m%d').date().isoformat()
        found[vid]=(date,None)
    except (ValueError, OSError, subprocess.TimeoutExpired): print('Unavailable:',vid)
if not found: raise SystemExit('No verified public dates; no files changed')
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
