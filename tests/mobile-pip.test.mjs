import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PIP_WIDE, PIP_TALL, PIP_SQUARE, PIP_EDGE, PIP_CHROME, PIP_SIDE_WIDTH, PIP_MIN_VIEWPORT, pipChromeHeight, standardPipRect, validAspect, pipHeight, pipVideoHeight, clampPipRect, maxPipWidth, snapPip, pipVideoWidth, regularWatchLayout, automaticPipRatio, readPipCorner, readPipSizes, resizePip, resizePipByDrag, pipWidthFraction, trackPipMotion, releasePipMotion } from "../app/mobile-pip-layout.ts";
import { parseMobileAspect } from "../app/api/mobile-aspect/aspect.ts";

const id = "abcdefghijk";
const corner = {right:true,bottom:false};
function fixture(width, height, videoId = id) {
  return `<script>var ytInitialPlayerResponse = ${JSON.stringify({videoDetails:{videoId,title:'quoted "text" { braces }'},streamingData:{formats:[{width:320,height:180,mimeType:"video/mp4"}],adaptiveFormats:[{height,mimeType:"video/webm",width},{width:9999,height:9999,mimeType:"audio/webm"}]},thumbnails:[{width:9999,height:9999}]})};</script>`;
}
for(const [w,h] of [[1920,1080],[1080,1920],[1080,1080],[1080,1440]]) {
  test(`parses confirmed video dimensions ${w}×${h}`,()=>assert.deepEqual(parseMobileAspect(fixture(w,h),id),{width:w,height:h}));
}
test("wrong video ID, blocked metadata or invalid values use the safe fallback",()=>{
  assert.equal(parseMobileAspect(fixture(1920,1080,"xxxxxxxxxxx"),id),null);
  assert.equal(parseMobileAspect("<html>sign in</html>",id),null);
  assert.equal(validAspect(0,1920),null);
  assert.equal(validAspect(1080,Infinity),null);
  assert.equal(validAspect(1080,1920),PIP_TALL);
  assert.equal(automaticPipRatio(undefined,"일반 영상"),PIP_WIDE);
});
test("confirmed source dimensions override title hints, otherwise infer vertical/square safely",()=>{
  assert.equal(automaticPipRatio(undefined,"일반 Berriz Live"),PIP_WIDE);
  assert.equal(automaticPipRatio(undefined,"세로형 직캠"),PIP_TALL);
  assert.equal(automaticPipRatio(undefined,"vertical video"),PIP_TALL);
  assert.equal(automaticPipRatio(undefined,"정사각형 영상"),PIP_SQUARE);
  assert.equal(automaticPipRatio(PIP_WIDE,"세로형 직캠"),PIP_WIDE);
  assert.equal(automaticPipRatio(PIP_TALL,"일반 영상"),PIP_TALL);
  assert.equal(automaticPipRatio(4/3,"일반 영상"),4/3);
  assert.equal(automaticPipRatio(NaN,"일반 영상"),PIP_WIDE);
});
function assertFits(r,b,ratio) {
  assert.ok(r.x>=b.left && r.y>=b.top);
  assert.ok(r.x+r.width<=b.right+1e-7);
  assert.ok(r.y+pipHeight(r.width,ratio,r.layout)<=b.bottom+1e-7);
  assert.ok(pipVideoWidth(r.width,r.layout)>=PIP_MIN_VIEWPORT);
  assert.ok(pipVideoHeight(r.width,ratio,r.layout)>=PIP_MIN_VIEWPORT);
  assert.equal(pipHeight(r.width,ratio,r.layout),pipVideoHeight(r.width,ratio,r.layout)+pipChromeHeight(r.layout)+PIP_EDGE);
}
for(const [width,height] of [[360,640],[390,844],[412,915],[768,1024],[844,390]]) {
  for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE,4/3,0.42]) {
    test(`standard popup ${width}×${height}, h/w=${ratio}`,()=>{
      const b={left:8,top:8,right:width-8,bottom:height-72};
      const r=standardPipRect(b,ratio,corner);
      if(!r) {
        assert.ok(maxPipWidth(b,ratio,"top")<200+PIP_EDGE*2);
        assert.ok(maxPipWidth(b,ratio,"side")<200+PIP_EDGE*2+PIP_SIDE_WIDTH);
        return;
      }
      assertFits(r,b,ratio);
      const moved=clampPipRect({...r,x:9999,y:9999},b,ratio);
      assertFits(moved,b,ratio);
      assert.equal(moved.width,r.width);
      const snapped=snapPip(moved,b,ratio);
      assert.equal(snapped.width,r.width);
      assertFits(snapped,b,ratio);
      assert.ok(Math.abs(snapped.x+snapped.width-b.right)<1e-7);
    });
  }
}
test("three controls and draggable title fit the one-row toolbar and 56px side rail",()=>{
  assert.equal(pipChromeHeight("top"),PIP_CHROME);
  assert.equal(PIP_CHROME,48);
  assert.equal(pipChromeHeight("side"),0);
  assert.equal(PIP_SIDE_WIDTH,56);
  assert.ok(48*4<=PIP_MIN_VIEWPORT);
});
test("standard size is independent of corner and all previous custom size/ratio data",()=>{
  const old={width:{wide:.2,tall:1,square:.9},preset:"custom",manualRatio:1,corner:{right:false,bottom:true}};
  const saved=readPipCorner(old);
  assert.deepEqual(saved,{right:false,bottom:true});
  assert.equal(readPipCorner({corner:{right:"true",bottom:false}}),null);
  assert.equal(readPipCorner(null),null);
  assert.equal(readPipCorner({width:{wide:.9}}),null);
  const b={left:8,top:8,right:385,bottom:780};
  const r=standardPipRect(b,PIP_WIDE,corner);
  const moved=standardPipRect(b,PIP_WIDE,saved);
  assert.ok(r&&moved);
  assert.equal(r.width,moved.width);
  assert.equal(moved.x,b.left);
  assert.ok(Math.abs(moved.y+pipHeight(moved.width,PIP_WIDE,moved.layout)-b.bottom)<1e-7);
  assert.ok(r.width>=.88*(b.right-b.left));
});
test("typical phone: standard mode leaves browsing room",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  for(const ratio of [0.35,PIP_WIDE,PIP_TALL,PIP_SQUARE,4/3,2.5]) {
    const r=standardPipRect(b,ratio,corner);
    assert.ok(r);
    assertFits(r,b,ratio);
    const minWidth=200+2*PIP_EDGE+(r.layout==="side"?PIP_SIDE_WIDTH:0);
    const minHeight=pipHeight(minWidth,ratio,r.layout);
    assert.ok(pipHeight(r.width,ratio,r.layout)<=Math.max((b.bottom-b.top)*.66,minHeight)+1e-7);
  }
});
test("one standard geometry fits varied viewport, ratios and safe-area bounds",()=>{
  let checked=0;
  for(const width of [280,320,344,360,393,412,480,600,768,840,1024,1280]) {
    for(const height of [260,300,320,350,390,430,640,852,900,1200]) {
      for(const ratio of [0.35,PIP_WIDE,0.89,PIP_SQUARE,4/3,PIP_TALL,2.5]) {
        const b={left:12,top:18,right:width-16,bottom:height-84};
        for(const c of [{right:true,bottom:false},{right:false,bottom:true}]) {
          const r=standardPipRect(b,ratio,c);
          if(!r) continue;
          assertFits(r,b,ratio);
          assert.ok(r.width-(r.layout==="side"?PIP_SIDE_WIDTH:0)<=520+1e-7);
          const moved=clampPipRect({...r,x:9999,y:9999},b,ratio);
          assert.equal(moved.width,r.width);
          assert.equal(snapPip(moved,b,ratio).width,r.width);
          checked++;
        }
      }
    }
  }
  assert.ok(checked>500);
});
test("landscape uses side rail when top controls cannot fit, then restores portrait geometry",()=>{
  const landscape={left:8,top:8,right:748,bottom:240};
  const portrait={left:8,top:8,right:382,bottom:772};
  const c={right:false,bottom:true};
  const before=standardPipRect(portrait,PIP_WIDE,c);
  assert.ok(maxPipWidth(landscape,PIP_WIDE,"top")<208);
  const rotated=standardPipRect(landscape,PIP_WIDE,c,before.layout);
  assert.equal(rotated.layout,"side");
  assertFits(rotated,landscape,PIP_WIDE);
  const restored=standardPipRect(portrait,PIP_WIDE,c,rotated.layout);
  assert.deepEqual(restored,before);
});
test("impossible viewport suspends safely, then standard popup returns when room exists",()=>{
  const tiny={left:8,top:8,right:310,bottom:200};
  assert.equal(standardPipRect(tiny,PIP_WIDE,corner),null);
  assert.equal(standardPipRect({left:0,top:0,right:900,bottom:203},PIP_WIDE,corner),null);
  const normal={left:8,top:8,right:382,bottom:772};
  assertFits(standardPipRect(normal,PIP_WIDE,corner),normal,PIP_WIDE);
});
test("regular watch landscape remains unchanged",()=>{
  const b={left:8,top:8,right:748,bottom:240};
  const layout=regularWatchLayout(b);
  assert.ok(layout);
  assert.ok(layout.stageWidth<=b.right-b.left);
  assert.ok(layout.videoWidth*9/16<=b.bottom-b.top);
  assert.ok(layout.videoWidth>400);
  assert.equal(layout.stageWidth-layout.videoWidth,184);
  assert.equal(regularWatchLayout({left:8,top:8,right:382,bottom:772}),null);
  assert.equal(regularWatchLayout({left:8,top:8,right:360,bottom:240}),null);
});
test("resize alone returns; audio, ratio, and alternate view modes remain removed",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(src,/listeningMode|manualPipAspects|viewingPipPreset|cinemaMode|className="ikahive-pip-settings"|PIP_ASPECT_PREF_KEY|pipPointsRef/);
  assert.match(src,/data-pip-resize/);
  assert.match(src,/resetPipSize/);
  assert.match(src,/resizePipByDrag/);
  assert.match(src,/standardPipRect\(bounds, pipRatio, pipCornerRef.current/);
  assert.match(src,/aria-label="일반 플레이어로 돌아가기"/);
  assert.match(src,/aria-label="플레이어 닫기"/);
  assert.match(src,/data-pip-drag="title"/);
  assert.doesNotMatch(src,/data-pip-grip|ikahive-pip-grip/);
  const toolbar=src.slice(src.indexOf('className="ikahive-pip-toolbar'),src.indexOf('<MobilePlayerHeader',src.indexOf('className="ikahive-pip-toolbar')));
  assert.equal((toolbar.match(/className="ikahive-pip-button /g)||[]).length,3);
});

test("drag resize preserves video ratio and bounds with all four anchors",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  for(const c of [{right:false,bottom:false},{right:true,bottom:false},{right:false,bottom:true},{right:true,bottom:true}]) {
    for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE]) {
      const r=standardPipRect(b,ratio,c);
      const shrunk=resizePipByDrag(r,c.right?100:-100,c.bottom?100:-100,b,ratio,c);
      assert.ok(shrunk.width<r.width);
      assertFits(shrunk,b,ratio);
      assert.equal(shrunk.layout,r.layout);
      if(c.right) assert.ok(Math.abs(shrunk.x+shrunk.width-(r.x+r.width))<1e-7);
      else assert.equal(shrunk.x,r.x);
      const larger=resizePipByDrag(shrunk,c.right?-100:100,c.bottom?-100:100,b,ratio,c);
      assert.ok(larger.width>shrunk.width);
      assertFits(larger,b,ratio);
      assertFits(resizePip(larger,99999,b,ratio,c),b,ratio);
      assertFits(resizePip(larger,1,b,ratio,c),b,ratio);
    }
  }
});
test("size adjustment is numeric only; reopening remembers size, tapping resets standard",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const def=standardPipRect(b,PIP_WIDE,corner);
  const resized=resizePip(def,def.width-60,b,PIP_WIDE,corner);
  const fraction=pipWidthFraction(resized,b,PIP_WIDE);
  const saved=readPipSizes({sizes:{wide:fraction,tall:null,square:null}});
  assert.ok(saved.wide>0 && saved.wide<=1);
  const again=standardPipRect(b,PIP_WIDE,corner,def.layout,saved.wide);
  assert.ok(Math.abs(again.width-resized.width)<1e-7);
  const reset=standardPipRect(b,PIP_WIDE,corner,def.layout,null);
  assert.deepEqual(reset,def);
  assert.deepEqual(readPipSizes({width:{wide:0.3},preset:"custom"}),{wide:null,tall:null,square:null});
  assert.deepEqual(readPipSizes({sizes:{wide:0,square:3,tall:"0.5"}}),{wide:null,tall:null,square:null});
});
test("adjusted size adapts to rotation while preserving saved fraction",()=>{
  const b={left:8,top:8,right:382,bottom:772};
  const landscape={left:8,top:8,right:748,bottom:240};
  const def=standardPipRect(b,PIP_WIDE,corner);
  const resized=resizePip(def,def.width-70,b,PIP_WIDE,corner);
  const fraction=pipWidthFraction(resized,b,PIP_WIDE);
  const turned=standardPipRect(landscape,PIP_WIDE,corner,def.layout,fraction);
  assert.ok(turned);
  assertFits(turned,landscape,PIP_WIDE);
  const returned=standardPipRect(b,PIP_WIDE,corner,turned.layout,fraction);
  assert.ok(Math.abs(returned.width-resized.width)<1e-7);
  assertFits(returned,b,PIP_WIDE);
});
test("resize always respects maximum height/width and minimum across device matrix",()=>{
  for (const width of [280,320,360,393,412,600,844,1024]) {
    for (const height of [300,390,640,852,1200]) {
      for (const ratio of [0.35,PIP_WIDE,PIP_SQUARE,PIP_TALL,2.5]) {
        const b={left:12,top:18,right:width-16,bottom:height-84};
        const r=standardPipRect(b,ratio,corner);
        if(!r) continue;
        for(const target of [1,r.width-100,r.width+100,99999]) {
          const next=resizePip(r,target,b,ratio,corner);
          assertFits(next,b,ratio);
          assert.equal(next.layout,r.layout);
        }
      }
    }
  }
});


test("a quick flick reaches the intended corner even before the midpoint",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const ratio=PIP_WIDE;
  const r={x:50,y:155,width:240,layout:"top"};
  assert.equal(snapPip(r,b,ratio).y,b.top);
  const down=releasePipMotion(r,b,ratio,[{x:20,y:30,t:0},{x:20,y:112,t:70}]);
  assert.ok(Math.abs(down.y+pipHeight(r.width,ratio,r.layout)-b.bottom)<1e-7);
  const across=releasePipMotion(r,b,ratio,[{x:20,y:50,t:0},{x:90,y:50,t:70}]);
  assert.equal(across.x,b.right-r.width);
  assertFits(down,b,ratio);assertFits(across,b,ratio);
  assert.equal(down.width,r.width);
});
test("slow, stale and paused motion use the normal nearest corner",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r={x:50,y:155,width:240,layout:"top"};
  const nearest=snapPip(r,b,PIP_WIDE);
  assert.deepEqual(releasePipMotion(r,b,PIP_WIDE,[{x:0,y:0,t:0},{x:15,y:20,t:70}]),nearest);
  assert.deepEqual(releasePipMotion(r,b,PIP_WIDE,[{x:0,y:0,t:0},{x:300,y:300,t:150}]),nearest);
  let samples=trackPipMotion([],{x:0,y:0,t:0});
  samples=trackPipMotion(samples,{x:0,y:90,t:50});
  samples=trackPipMotion(samples,{x:0,y:90,t:180});
  assert.equal(samples.length,1);
  assert.deepEqual(releasePipMotion(r,b,PIP_WIDE,samples),nearest);
});
test("flick always remains in the safe area and retains adjusted size",()=>{
  for(const [w,h] of [[320,640],[393,852],[844,390],[800,1100]]) {
    const b={left:12,top:18,right:w-16,bottom:h-84};
    for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE]) {
      const r=standardPipRect(b,ratio,corner);
      if(!r) continue;
      const mid=clampPipRect({...r,x:150,y:180},b,ratio);
      for(const [x,y] of [[-900,-900],[900,900],[-900,900],[900,-900]]) {
        const result=releasePipMotion(mid,b,ratio,[{x:0,y:0,t:0},{x,y,t:20}]);
        assertFits(result,b,ratio);assert.equal(result.width,mid.width);assert.equal(result.layout,mid.layout);
      }
    }
  }
});
test("motion sampling stays bounded and handles invalid timestamps",()=>{
  let samples=[];
  for(let t=0;t<200;t++) samples=trackPipMotion(samples,{x:t,y:0,t});
  assert.ok(samples.length<=16);
  assert.equal(samples.at(-1).t,199);
  assert.equal(trackPipMotion(samples,{x:NaN,y:0,t:200}),samples);
  assert.deepEqual(trackPipMotion(samples,{x:0,y:0,t:0}),[{x:0,y:0,t:0}]);
});
test("title and frame allow drag without a visible grip or iframe overlay",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
  for(const edge of ["top","left","right","bottom"]) assert.match(src,new RegExp(`data-pip-drag="edge-${edge}"`));
  assert.match(src,/target\.closest\("button"\) && !resize/);
  assert.match(src,/gesture.kind === "move" && event.type === "pointerup" \? releasePipMotion/);
  assert.doesNotMatch(src,/data-pip-grip|ikahive-pip-grip|data-pip-narrow-title/);
  assert.doesNotMatch(css,/ikahive-pip-grip|data-pip-narrow-title/);
  assert.match(css,/edge-left"\] \{ left: -8px; top: 0; bottom: 4px; width: 12px; \}/);
  assert.match(css,/edge-bottom"\] \{ left: 0; right: 0; bottom: -12px; height: 16px; \}/);
});
