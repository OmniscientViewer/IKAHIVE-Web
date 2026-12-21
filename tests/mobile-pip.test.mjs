import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PIP_WIDE, PIP_TALL, PIP_SQUARE, PIP_EDGE, PIP_CHROME, PIP_SIDE_WIDTH, PIP_MIN_VIEWPORT, pipChromeHeight, standardPipRect, validAspect, pipHeight, pipVideoHeight, clampPipRect, maxPipWidth, snapPip, pipVideoWidth, regularWatchLayout, automaticPipRatio, readPipCorner, readPipFrames, rememberPipFrame, resizePipShape, resizePipByDrag, pipFramePreference, rectPipHeight, rectPipVideoHeight, freePipLimits, adaptivePipRect, trackPipMotion, releasePipMotion, magnetPip, startPipPinch, pinchPip, pipPosition, placePip, readPipPosition } from "../app/mobile-pip-layout.ts";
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
  assert.ok(r.y+rectPipHeight(r,ratio)<=b.bottom+1e-7);
  assert.ok(pipVideoWidth(r.width,r.layout)>=PIP_MIN_VIEWPORT);
  assert.ok(rectPipVideoHeight(r,ratio)>=PIP_MIN_VIEWPORT);
  assert.ok(Math.abs(rectPipHeight(r,ratio)-(rectPipVideoHeight(r,ratio)+pipChromeHeight(r.layout)+PIP_EDGE))<1e-7);
}
for(const [width,height] of [[360,640],[390,844],[412,915],[768,1024],[844,390]]) {
  for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE,4/3,0.42]) {
    test(`standard popup ${width}×${height}, h/w=${ratio}`,()=>{
      const b={left:8,top:8,right:width-8,bottom:height-72};
      const r=standardPipRect(b,ratio,corner);
      if(!r) {
        assert.equal(freePipLimits(b,"top"),null);
        assert.equal(freePipLimits(b,"side"),null);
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
  assert.ok(Math.abs(moved.y+rectPipHeight(moved,PIP_WIDE)-b.bottom)<1e-7);
  assert.ok(r.width>=.80*(b.right-b.left));
});
test("typical phone: standard mode leaves browsing room",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  for(const ratio of [0.35,PIP_WIDE,PIP_TALL,PIP_SQUARE,4/3,2.5]) {
    const r=standardPipRect(b,ratio,corner);
    assert.ok(r);
    assertFits(r,b,ratio);
    const minWidth=200+2*PIP_EDGE+(r.layout==="side"?PIP_SIDE_WIDTH:0);
    const minHeight=pipHeight(minWidth,ratio,r.layout);
    assert.ok(rectPipHeight(r,ratio)<=Math.max((b.bottom-b.top)*.66,minHeight)+1e-7);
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
  assert.match(src,/adaptivePipRect\(bounds, pipRatio, pipCornerRef.current/);
  assert.match(src,/aria-label="일반 플레이어로 돌아가기"/);
  assert.match(src,/aria-label="플레이어 닫기"/);
  assert.match(src,/data-pip-drag="title"/);
  assert.doesNotMatch(src,/data-pip-grip|ikahive-pip-grip/);
  const toolbar=src.slice(src.indexOf('className="ikahive-pip-toolbar'),src.indexOf('<MobilePlayerHeader',src.indexOf('className="ikahive-pip-toolbar')));
  assert.equal((toolbar.match(/className="ikahive-pip-button /g)||[]).length,3);
});

test("independent horizontal and vertical resize preserves the anchored corner",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  for(const c of [{right:false,bottom:false},{right:true,bottom:false},{right:false,bottom:true},{right:true,bottom:true}]) {
    for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE]) {
      const r=standardPipRect(b,ratio,c);
      const mid=resizePipShape(r,270,340,b,ratio,c);
      const x=resizePipByDrag(mid,c.right?-40:40,0,b,ratio,c);
      const y=resizePipByDrag(mid,0,c.bottom?-50:50,b,ratio,c);
      assert.equal(x.width,mid.width+40);
      assert.equal(rectPipHeight(x,ratio),rectPipHeight(mid,ratio));
      assert.equal(y.width,mid.width);
      assert.equal(rectPipHeight(y,ratio),rectPipHeight(mid,ratio)+50);
      const diagonal=resizePipByDrag(mid,c.right?-40:40,c.bottom?-50:50,b,ratio,c);
      assert.equal(diagonal.width,x.width);
      assert.equal(rectPipHeight(diagonal,ratio),rectPipHeight(y,ratio));
      for(const next of [x,y,diagonal]) {
        assertFits(next,b,ratio);
        if(c.right) assert.ok(Math.abs(next.x+next.width-(mid.x+mid.width))<1e-7);
        else assert.equal(next.x,mid.x);
        if(c.bottom) assert.ok(Math.abs(next.y+rectPipHeight(next,ratio)-(mid.y+rectPipHeight(mid,ratio)))<1e-7);
        else assert.equal(next.y,mid.y);
        assert.equal(next.layout,mid.layout);
      }
    }
  }
});
test("a wide source can have a tall popup and a tall source can have a wide popup",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const wide=adaptivePipRect(b,PIP_WIDE,corner);
  const tall=adaptivePipRect(b,PIP_TALL,corner);
  assert.ok(pipVideoWidth(wide.width,wide.layout)>rectPipVideoHeight(wide,PIP_WIDE));
  assert.ok(rectPipVideoHeight(tall,PIP_TALL)>pipVideoWidth(tall.width,tall.layout));
  const tallFrame=resizePipShape(wide,235,480,b,PIP_WIDE,corner);
  const wideFrame=resizePipShape(tall,370,254,b,PIP_TALL,corner);
  assert.ok(rectPipVideoHeight(tallFrame,PIP_WIDE)>pipVideoWidth(tallFrame.width,tallFrame.layout));
  assert.ok(pipVideoWidth(wideFrame.width,wideFrame.layout)>rectPipVideoHeight(wideFrame,PIP_TALL));
  assertFits(tallFrame,b,PIP_WIDE);assertFits(wideFrame,b,PIP_TALL);
});
test("horizontal and vertical finger wobble under 6px is ignored",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r=resizePipShape(standardPipRect(b,PIP_WIDE,corner),270,340,b,PIP_WIDE,corner);
  const x=resizePipByDrag(r,-40,5,b,PIP_WIDE,corner);
  const y=resizePipByDrag(r,5,50,b,PIP_WIDE,corner);
  assert.equal(rectPipHeight(x,PIP_WIDE),r.height);
  assert.equal(y.width,r.width);
});
test("same video remembers both dimensions; a new video uses automatic fit; reset clears only its custom shape",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const def=adaptivePipRect(b,PIP_WIDE,corner);
  const resized=resizePipShape(def,260,440,b,PIP_WIDE,corner);
  const fraction=pipFramePreference(resized,b,PIP_WIDE);
  const frames=rememberPipFrame({},id,fraction);
  const saved=readPipFrames({frames});
  const again=adaptivePipRect(b,PIP_WIDE,corner,def.layout,saved[id]);
  assert.ok(Math.abs(again.width-resized.width)<1e-7);
  assert.ok(Math.abs(again.height-resized.height)<1e-7);
  const different=adaptivePipRect(b,PIP_WIDE,corner,def.layout,saved["zzzzzzzzzzz"]);
  assert.deepEqual(different,def);
  const cleared=rememberPipFrame(frames,id,null);
  assert.deepEqual(adaptivePipRect(b,PIP_WIDE,corner,def.layout,cleared[id]),def);
  assert.equal(Object.keys(readPipFrames({sizes:{wide:.2}})).length,0);
  assert.equal(Object.keys(readPipFrames({frames:{[id]:{width:3,height:.5},"xxxxxxxxxxx":{width:.4,height:".5"}}})).length,0);
});
test("adjusted width and height adapt to rotation and recover original free frame",()=>{
  const b={left:8,top:8,right:382,bottom:772};
  const landscape={left:8,top:8,right:748,bottom:240};
  const def=adaptivePipRect(b,PIP_WIDE,corner);
  const resized=resizePipShape(def,270,410,b,PIP_WIDE,corner);
  const fraction=pipFramePreference(resized,b,PIP_WIDE);
  const turned=adaptivePipRect(landscape,PIP_WIDE,corner,def.layout,fraction);
  assert.ok(turned);
  assertFits(turned,landscape,PIP_WIDE);
  const returned=adaptivePipRect(b,PIP_WIDE,corner,turned.layout,fraction);
  assert.ok(Math.abs(returned.width-resized.width)<1e-7);
  assert.ok(Math.abs(returned.height-resized.height)<1e-7);
  assertFits(returned,b,PIP_WIDE);
});
test("both resize dimensions obey maximum height/width and minimum across device matrix",()=>{
  for (const width of [280,320,360,393,412,600,844,1024]) {
    for (const height of [300,390,640,852,1200]) {
      for (const ratio of [0.35,PIP_WIDE,PIP_SQUARE,PIP_TALL,2.5]) {
        const b={left:12,top:18,right:width-16,bottom:height-84};
        const r=adaptivePipRect(b,ratio,corner);
        if(!r) continue;
        for(const [w,h] of [[1,1],[r.width-100,rectPipHeight(r,ratio)+100],[r.width+100,rectPipHeight(r,ratio)-100],[99999,99999]]) {
          const next=resizePipShape(r,w,h,b,ratio,corner);
          assertFits(next,b,ratio);
          assert.equal(next.layout,r.layout);
          const limits=freePipLimits(b,r.layout);
          assert.ok(next.width<=limits.maxWidth+1e-7);
          assert.ok(next.height<=limits.maxHeight+1e-7);
        }
      }
    }
  }
});
test("short landscape can show tall source in a valid minimum iframe without stretching",()=>{
  const b={left:8,top:8,right:748,bottom:240};
  const r=adaptivePipRect(b,PIP_TALL,corner);
  assert.ok(r);assertFits(r,b,PIP_TALL);
  assert.equal(r.layout,"side");
});
test("per-video frame memory is bounded to the most recent 24 valid IDs",()=>{
  let frames={};
  for(let i=0;i<40;i++) frames=rememberPipFrame(frames,String(i).padStart(11,"0"),{width:.8,height:.9});
  assert.equal(Object.keys(frames).length,24);
  assert.ok(!frames["00000000000"]);
  assert.ok(frames["00000000039"]);
});

test("a quick flick docks the moved axis without forcing the other axis",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const ratio=PIP_WIDE;
  const r={x:50,y:155,width:240,layout:"top"};
  assert.equal(snapPip(r,b,ratio).y,b.top);
  const down=releasePipMotion(r,b,ratio,[{x:20,y:30,t:0},{x:20,y:112,t:70}]);
  assert.ok(Math.abs(down.y+rectPipHeight(down,ratio)-b.bottom)<1e-7);
  const across=releasePipMotion(r,b,ratio,[{x:20,y:50,t:0},{x:90,y:50,t:70}]);
  assert.equal(across.x,b.right-r.width);
  assert.equal(across.y,r.y);
  assert.equal(down.x,r.x);
  assertFits(down,b,ratio);assertFits(across,b,ratio);
  assert.equal(down.width,r.width);
});
test("slow, stale and paused motion preserve free placement",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r={x:50,y:155,width:240,layout:"top"};
  const nearest=magnetPip(r,b,PIP_WIDE);
  assert.deepEqual(nearest,r);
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
test("title and frame allow drag without a visible grip or permanent iframe overlay",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
  for(const edge of ["top","left","right","bottom"]) assert.match(src,new RegExp(`data-pip-drag="edge-${edge}"`));
  assert.match(src,/target\.closest\("button"\) && !resize/);
  assert.match(src,/gesture.kind === "move" && event.type === "pointerup" \? releasePipMotion/);
  assert.doesNotMatch(src,/data-pip-grip|ikahive-pip-grip|data-pip-narrow-title/);
  assert.doesNotMatch(css,/ikahive-pip-grip|data-pip-narrow-title/);
  assert.match(css,/edge-left"\] \{ left: -12px; top: 0; bottom: 4px; width: 16px; \}/);
  assert.match(css,/edge-bottom"\] \{ left: 0; right: 0; bottom: -16px; height: 20px; \}/);
});


test("move, fling and snap keep the independent width and height",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r=resizePipShape(adaptivePipRect(b,PIP_WIDE,corner),240,460,b,PIP_WIDE,corner);
  const moved=clampPipRect({...r,x:60,y:100},b,PIP_WIDE);
  const tossed=releasePipMotion(moved,b,PIP_WIDE,[{x:0,y:0,t:0},{x:-100,y:140,t:55}]);
  for(const next of [moved,tossed,snapPip(moved,b,PIP_WIDE)]) {
    assert.equal(next.width,r.width);assert.equal(next.height,r.height);assertFits(next,b,PIP_WIDE);
  }
});
test("mobile renderer uses independent iframe canvas height while reset restores automatic fit",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  assert.match(src,/node.style.height = `\$\{rectPipHeight\(rect, pipRatio\)\}px`/);
  assert.match(src,/rectPipVideoHeight\(rect, pipRatio\)/);
  assert.match(src,/rememberPipFrame\(pipFramesRef.current, pipVideoId, null\)/);
  assert.match(src,/pipFramesRef.current\[pipVideoId\] \?\? null/);
  assert.match(src,/resizePipByDrag\(gesture.rect, dx, dy,/);
  assert.doesNotMatch(src,/pipWidthKey|pipSizesRef/);
});


test("the free corner supports direct resize while all other frame edges still move",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
  assert.match(src,/data-pip-resize="button"/);
  assert.equal((src.match(/data-pip-resize="corner"/g)||[]).length,2);
  assert.match(src,/gesture.resetOnTap && !gesture.moved/);
  assert.match(src,/data-pip-anchor-right/);
  assert.match(src,/data-pip-anchor-bottom/);
  assert.match(css,/bottom: -12px;\s+right: -4px;/);
  assert.match(css,/height: 32px;\s+width: 16px;\s+bottom: -4px;\s+right: -12px;/);
});


test("pinch expands and contracts both canvas dimensions around the fingers",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r={x:60,y:180,width:260,height:342,layout:"top"};
  const a={x:140,y:305}, c={x:200,y:365};
  const start=startPipPinch(r,a,c);
  const expanded=pinchPip(start,{x:125,y:290},{x:215,y:380},b,PIP_WIDE);
  const contracted=pinchPip(start,{x:151,y:316},{x:189,y:354},b,PIP_WIDE);
  assert.ok(expanded.width>r.width && expanded.height>r.height);
  assert.ok(contracted.width<r.width && contracted.height<r.height);
  assertFits(expanded,b,PIP_WIDE);assertFits(contracted,b,PIP_WIDE);
  assert.ok(Math.abs(pipVideoWidth(expanded.width,expanded.layout)/rectPipVideoHeight(expanded,PIP_WIDE)-pipVideoWidth(r.width,r.layout)/rectPipVideoHeight(r,PIP_WIDE))<.03);
});
test("pinch allows a wide image to grow even when a custom tall frame is at its height cap",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const lim=freePipLimits(b,"top");
  const r={x:60,y:120,width:220,height:lim.maxHeight,layout:"top"};
  const start=startPipPinch(r,{x:80,y:200},{x:180,y:300});
  const expanded=pinchPip(start,{x:30,y:150},{x:230,y:350},b,PIP_WIDE);
  assert.ok(expanded.width>r.width);assert.equal(expanded.height,r.height);assertFits(expanded,b,PIP_WIDE);
  const max=pinchPip(start,{x:-1000,y:-1000},{x:1000,y:1000},b,PIP_WIDE);
  assert.equal(max.width,lim.maxWidth);assert.equal(max.height,lim.maxHeight);
});
test("pinch does not inflate empty space after the actual image reaches its limit",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r={x:8,y:100,width:377,height:300,layout:"top"};
  const start=startPipPinch(r,{x:130,y:200},{x:230,y:300});
  const larger=pinchPip(start,{x:80,y:150},{x:280,y:350},b,PIP_WIDE);
  assert.equal(larger.width,r.width);assert.equal(larger.height,r.height);
});
test("pinch obeys safe-area min and max, and simultaneous translation works",()=>{
  for(const [w,h] of [[320,640],[393,852],[844,390],[800,1100]]) {
    const b={left:12,top:18,right:w-16,bottom:h-84};
    for(const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE]) {
      const r=adaptivePipRect(b,ratio,corner);
      if(!r) continue;
      const start=startPipPinch(r,{x:100,y:100},{x:200,y:200});
      for(const [a,c] of [[{x:149,y:149},{x:151,y:151}],[{x:-1000,y:-1000},{x:1000,y:1000}],[{x:130,y:130},{x:230,y:230}]]) {
        const next=pinchPip(start,a,c,b,ratio);assertFits(next,b,ratio);assert.equal(next.layout,r.layout);
      }
    }
  }
});
test("precise move magnets only near edges and remembers intermediate placement across viewport changes",()=>{
  const b={left:8,top:8,right:385,bottom:780};
  const r={x:55,y:230,width:260,height:300,layout:"top"};
  assert.deepEqual(magnetPip(r,b,PIP_WIDE),r);
  const near=magnetPip({...r,x:16},b,PIP_WIDE);
  assert.equal(near.x,b.left);assert.equal(near.y,r.y);
  const position=pipPosition(r,b,PIP_WIDE,{x:1,y:0});
  assert.deepEqual(readPipPosition({position}),position);
  const restored=placePip(r,b,PIP_WIDE,position);
  assert.ok(Math.abs(restored.x-r.x)<1e-7 && Math.abs(restored.y-r.y)<1e-7);
  const rotated={left:8,top:8,right:748,bottom:240};
  const frame=adaptivePipRect(rotated,PIP_WIDE,corner);
  assertFits(placePip(frame,rotated,PIP_WIDE,position),rotated,PIP_WIDE);
  assert.equal(readPipPosition({position:{x:2,y:0}}),null);
});
test("second touch upgrades to pinch; the transparent surface exists only during captured touch",()=>{
  const src=readFileSync(new URL("../app/MobileView.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
  assert.match(src,/active.kind = "pinch"/);
  assert.match(src,/active.resetOnTap = false/);
  assert.match(src,/gesture.pinchEnded = true/);
  assert.match(src,/gesture.points.size !== 2/);
  assert.match(src,/node\.setAttribute\("data-pip-touch-active", ""\)/);
  assert.match(src,/node\?\.removeAttribute\("data-pip-touch-active"\)/);
  assert.match(css,/\.ikahive-pip-touch-surface \{\s+display: none;/);
  assert.match(css,/\[data-pip-touch-active\] \.ikahive-pip-touch-surface \{ display: block; pointer-events: auto; \}/);
  assert.match(src,/window.addEventListener\("blur", abortGesture\)/);
  assert.match(src,/document.addEventListener\("visibilitychange", onVisibility\)/);
});
