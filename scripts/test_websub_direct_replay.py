"""Run the real collector and publisher with synthetic API/Shorts responses.

Uses only temporary local main/beta-data branches from the current HEAD.
Git network protocols are explicitly disabled except file; synthetic records
cannot be pushed to production. Run after committing the patch locally.
"""
import json, os, pathlib, subprocess, sys, tempfile, time
from unittest.mock import patch
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from scripts.websub_direct_worker import Worker
env=dict(os.environ, GIT_ALLOW_PROTOCOL='file', GIT_TERMINAL_PROMPT='0',
         GIT_AUTHOR_NAME='Synthetic QA', GIT_COMMITTER_NAME='Synthetic QA',
         GIT_AUTHOR_EMAIL='qa@example.invalid', GIT_COMMITTER_EMAIL='qa@example.invalid')
def git(*args, cwd=root, stdin=None):
    return subprocess.check_output(['git',*map(str,args)],cwd=cwd,env=env,input=stdin,text=True).strip()
with tempfile.TemporaryDirectory(prefix='ikahive-direct-replay-') as temp:
    tmp=pathlib.Path(temp); bare=tmp/'isolated.git'; checkout=tmp/'worker'; fixture=tmp/'fake_api'; fixture.mkdir()
    calls=fixture/'calls.jsonl'
    git('init','--bare',bare)
    git('--git-dir',bare,'config','receive.shallowUpdate','true')
    git('push',bare,'HEAD:refs/heads/main')
    git('--git-dir',bare,'symbolic-ref','HEAD','refs/heads/main')
    tree=git('--git-dir',bare,'mktree',stdin='')
    first=git('--git-dir',bare,'commit-tree',tree,'-m','Empty synthetic feed')
    git('--git-dir',bare,'update-ref','refs/heads/beta-data',first)
    git('clone','--branch','main','--single-branch',bare,checkout)
    before={k:json.loads((checkout/k).read_text()) for k in ['contents.json','videos.json','youtube_lives.json']}
    ids=['QaD1rect000','QaD1rect001','QaD1rect002']
    assert all(len(x)==11 for x in ids)
    assert not any(i in [r.get('video_id') for rows in before.values() for r in rows] for i in ids)
    code='''import io, json, os, urllib.request, urllib.parse
from pathlib import Path
def fake(url, *a, **kw):
    target=urllib.parse.urlsplit(getattr(url,"full_url",url))
    if target.hostname == "i.ytimg.com" and target.path.startswith("/vi/QaD1rect002/"):
        return io.BytesIO(bytes.fromhex("ffd8ffc0001108050002d003011100021100031100"))
    if target.hostname != "www.googleapis.com" or target.path != "/youtube/v3/videos":
        raise AssertionError("Unexpected outbound network")
    ids=urllib.parse.parse_qs(target.query)["id"][0].split(",")
    with open(os.environ["SYNTHETIC_API_CALLS"],"a") as f: f.write(json.dumps(ids)+"\\n")
    catalog={
        "QaD1rect000": ("IVE Official Direct Worker Synthetic QA", "IVE", "UC-Fnix71vRP64WXeo0ikd0Q", "#IVE #아이브"),
        "QaD1rect001": ("261227 QA direct worker synthetic || 하음,키야 Berriz Live", "전지적시청자의시점", "UCrc2h8rVQ8reval5l8bYzcw", "#KiiiKiii #키키 #하음 #키야 #Berriz"),
        "QaD1rect002": ("KiiiKiii official direct worker synthetic short QA", "KiiiKiii", "UCaHwGJXFb28TekZMf7iFg5Q", "#KiiiKiii #키키")
    }
    items=[]
    for i in ids:
        if i not in catalog: continue
        title,channel,cid,desc=catalog[i]
        items.append({"id":i,"snippet":{"title":title,"channelTitle":channel,"channelId":cid,"description":desc,"publishedAt":"2026-12-27T09:00:00Z"},"contentDetails":{"duration":"PT45S" if i=="QaD1rect002" else "PT3M12S"},"status":{"privacyStatus":"public"},"liveStreamingDetails":{}})
    return io.BytesIO(json.dumps({"items":items}).encode())
urllib.request.urlopen=fake
class FakeShortResponse:
    status=200
    def __enter__(self): return self
    def __exit__(self,*args): pass
    def geturl(self): return "https://www.youtube.com/shorts/QaD1rect002"
class FakeOpener:
    def open(self, request, *a, **kw):
        url=request.full_url
        if url=="https://www.youtube.com/shorts/QaD1rect002":
            return FakeShortResponse()
        if url=="https://www.youtube.com/shorts/QaD1rect000":
            raise urllib.error.HTTPError(url,302,"not a short",{"Location":"https://www.youtube.com/watch?v=QaD1rect000"},None)
        raise AssertionError("Unexpected outbound network")
urllib.request.build_opener=lambda *a,**kw: FakeOpener()
'''
    (fixture/'sitecustomize.py').write_text(code)
    with patch.dict(os.environ,{**env,"PYTHONPATH":str(fixture),"YOUTUBE_API_KEY":"mock-only","SYNTHETIC_API_CALLS":str(calls)}):
        start=time.monotonic()
        ok=Worker(checkout).ingest(ids)
        elapsed=time.monotonic()-start
        assert ok, 'synthetic collect/publish failed'
        print('SYNTHETIC first batch elapsed:', round(elapsed,3))
        # Retry same upload; do not spend a second quota unit/change feed.
        ref_before=git('--git-dir',bare,'rev-parse','refs/heads/beta-data')
        start=time.monotonic()
        assert Worker(checkout).ingest(ids)
        print('SYNTHETIC duplicate batch elapsed:',round(time.monotonic()-start,3))
        assert git('--git-dir',bare,'rev-parse','refs/heads/beta-data')==ref_before
    assert len(calls.read_text().splitlines())==1, calls.read_text()
    ledger=json.loads(git('--git-dir',bare,'show','main:data/websub-quota.json'))
    assert ledger['reserved']==1, ledger
    after={k:json.loads(git('--git-dir',bare,'show','main:'+k)) for k in before}
    for k in before:
        assert set(r['video_id'] for r in before[k]) <= set(r['video_id'] for r in after[k]), k
    assert len(after['contents.json'])==len(before['contents.json'])+2
    assert len(after['videos.json'])==len(before['videos.json'])+1
    for k,i in [('contents.json',ids[0]),('videos.json',ids[1])]:
        v=next(r for r in after[k] if r['video_id']==i)
        assert v['duration']==192 and v['duration_state']=='verified' and v['duration_source']=='youtube-data-api'
    short=next(r for r in after['contents.json'] if r['video_id']==ids[2])
    assert short['shorts'] is True and short['duration']==45
    pairs=[]
    for prefix in ('','production/'):
        version=json.loads(git('--git-dir',bare,'show','beta-data:'+prefix+'app-version.json'))
        snapshot=json.loads(git('--git-dir',bare,'show','beta-data:'+prefix+'app-snapshot.json'))
        for k in ('version','contentHash','sourceCommit','channel','generated_at'): assert version[k]==snapshot[k],k
        assert any(r['video_id']==ids[0] for r in snapshot['files']['contents'])
        assert any(r['video_id']==ids[1] for r in snapshot['files']['videos'])
        assert any(r['video_id']==ids[2] and r['shorts'] for r in snapshot['files']['contents'])
        pairs.append(snapshot)
    assert pairs[0]['files']==pairs[1]['files']
    assert pairs[0]['version']==pairs[1]['version']
    print('PASS: 3 synthetic videos classified, all existing rows preserved, one mock API call, duplicate no-op, beta/production exact match. No external writes.')
