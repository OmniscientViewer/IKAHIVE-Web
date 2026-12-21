import test from "node:test";
import assert from "node:assert/strict";
import { PIP_WIDE, PIP_TALL, PIP_SQUARE, PIP_EDGE, PIP_CHROME, PIP_COMPACT_CHROME, PIP_COMPACT_WIDTH, pipChromeHeight, preferredPipRect, validAspect, pipHeight, pipVideoHeight, clampPipRect, maxPipWidth, resizePip, snapPip, pipVideoWidth, pipWidthFraction, regularWatchLayout, PIP_SIDE_WIDTH, automaticPipRatio, viewingPipPreset } from "../app/mobile-pip-layout.ts";
import { parseMobileAspect } from "../app/api/mobile-aspect/aspect.ts";

const id = "abcdefghijk";
function fixture(width, height, videoId = id) {
  return `<script>var ytInitialPlayerResponse = ${JSON.stringify({videoDetails: {videoId, title: 'quoted "text" { braces }'}, streamingData: {formats:[{width:320,height:180,mimeType:"video/mp4"}],adaptiveFormats:[{height, mimeType:"video/webm", width}, {width:9999,height:9999,mimeType:"audio/webm"}]}, thumbnails:[{width:9999,height:9999}]})};</script>`;
}
for (const [w,h] of [[1920,1080],[1080,1920],[1080,1080],[1080,1440]]) {
  test(`parses actual video dimensions ${w}×${h}`, () => assert.deepEqual(parseMobileAspect(fixture(w,h),id),{width:w,height:h}));
}
test("rejects wrong ID, absent format, invalid ratios and blocked page", () => {
  assert.equal(parseMobileAspect(fixture(1920,1080,"xxxxxxxxxxx"),id),null);
  assert.equal(parseMobileAspect("<html>sign in</html>",id),null);
  assert.equal(validAspect(0,1920),null);
  assert.equal(validAspect(1080,Infinity),null);
  assert.equal(validAspect(1080,1920),PIP_TALL);
});
for (const [width,height] of [[360,640],[390,844],[412,915],[768,1024],[844,390]]) {
  for (const ratio of [PIP_WIDE,PIP_TALL,PIP_SQUARE,4/3,0.42]) {
    test(`bounded layout ${width}×${height}, h/w=${ratio}`, () => {
      const b={left:8,top:8,right:width-8,bottom:height-72};
      const max=maxPipWidth(b,ratio);
      if(max<200+PIP_EDGE*2) return; // full-mode fallback
      const r=clampPipRect({x:9999,y:9999,width:9999},b,ratio);
      assert.ok(r.width<=b.right-b.left);
      assert.ok(r.y+pipHeight(r.width,ratio)<=b.bottom+1e-7);
      assert.ok(r.x+r.width<=b.right+1e-7);
      assert.ok(r.width-PIP_EDGE*2>=200);
      assert.ok(pipVideoHeight(r.width,ratio)>=200);
      assert.equal(pipHeight(r.width,ratio),pipVideoHeight(r.width,ratio)+pipChromeHeight(r.width)+PIP_EDGE);
      const smaller=resizePip(r,220,b,ratio);
      assert.ok(smaller.width<=r.width);
      const snapped=snapPip(smaller,b,ratio);
      assert.ok(snapped.x===b.left || Math.abs(snapped.x+snapped.width-b.right)<1e-7);
      assert.ok(snapped.y>=b.top && snapped.y+pipHeight(snapped.width,ratio)<=b.bottom+1e-7);
    });
  }
}
test("portrait window changes actual video height proportionally", () => {
  assert.equal(pipVideoHeight(308,PIP_TALL)/pipVideoHeight(248,PIP_TALL),300/240);
});

// Stage 3: compact title row, split-screen fallback, fold/flip/phone resize.
test("toolbar grows only for narrow popups", () => {
  assert.equal(pipChromeHeight(PIP_COMPACT_WIDTH-1),PIP_COMPACT_CHROME);
  assert.equal(pipChromeHeight(PIP_COMPACT_WIDTH),PIP_CHROME);
});
test("tiny viewport suspends popup, then restores remembered corner", () => {
  const corner={right:true,bottom:true};
  assert.equal(preferredPipRect({left:8,top:8,right:310,bottom:220},PIP_WIDE,0.8,corner),null);
  const b={left:8,top:8,right:382,bottom:772};
  const rect=preferredPipRect(b,PIP_WIDE,0.8,corner);
  assert.ok(rect);
  assert.equal(rect.x+rect.width,b.right);
  assert.ok(Math.abs(rect.y+pipHeight(rect.width,PIP_WIDE)-b.bottom)<1e-7);
});
test("adaptive geometry never clips controls or video for viable viewports", () => {
  for(const width of [280,320,344,360,393,412,480,600,768,840,1024,1280]) {
    for(const height of [300,320,350,390,430,640,852,900,1200]) {
      for(const ratio of [0.35,PIP_WIDE,0.89,PIP_SQUARE,4/3,PIP_TALL,2.5]) {
        const b={left:12,top:18,right:width-16,bottom:height-84};
        for(const fraction of [null,0.1,0.5,0.8,1]) {
          const r=preferredPipRect(b,ratio,fraction,{right:true,bottom:true});
          if(!r) continue;
          assert.ok(r.width>=208);
          assert.ok(r.x>=b.left && r.y>=b.top);
          assert.ok(r.x+r.width<=b.right+1e-7);
          assert.ok(r.y+pipHeight(r.width,ratio,r.layout)<=b.bottom+1e-7,`${width}×${height} ratio ${ratio} fraction ${fraction}`);
          assert.ok(pipVideoHeight(r.width,ratio,r.layout)>=200);
          assert.ok(pipVideoWidth(r.width,r.layout)>=200);
          if(fraction===null) assert.ok(r.width-(r.layout==="side"?PIP_SIDE_WIDTH:0)<=520);
        }
      }
    }
  }
});

test("short landscape can use side controls when top controls cannot fit", () => {
  const b={left:8,top:8,right:748,bottom:240};
  assert.ok(maxPipWidth(b,PIP_WIDE)<208);
  const r=preferredPipRect(b,PIP_WIDE,null,{right:true,bottom:true});
  assert.equal(r.layout,"side");
  assert.ok(pipVideoWidth(r.width,r.layout)>=200);
  assert.ok(r.y+pipHeight(r.width,PIP_WIDE,r.layout)<=b.bottom+1e-7);
  const resized=resizePip(r,r.width-24,b,PIP_WIDE);
  assert.equal(resized.layout,"side");
  assert.ok(resized.y+pipHeight(resized.width,PIP_WIDE,resized.layout)<=b.bottom+1e-7);
  assert.equal(snapPip(resized,b,PIP_WIDE).layout,"side");
});
test("portrait restores top controls and remembers the video width fraction", () => {
  const wide={left:8,top:8,right:748,bottom:240};
  const tall={left:8,top:8,right:382,bottom:772};
  const corner={right:true,bottom:true};
  const side=preferredPipRect(wide,PIP_WIDE,0.9,corner);
  assert.equal(side.layout,"side");
  const fraction=pipWidthFraction(side,wide,PIP_WIDE);
  assert.ok(Math.abs(fraction-0.9)<1e-7);
  const top=preferredPipRect(tall,PIP_WIDE,fraction,corner,"side");
  assert.equal(top.layout,"top");
  assert.ok(Math.abs(pipWidthFraction(top,tall,PIP_WIDE)-fraction)<1e-7);
});
test("a viewport too short for a 200px video safely suspends popup", () => {
  assert.equal(preferredPipRect({left:0,top:0,right:900,bottom:203},PIP_WIDE,null,{right:true,bottom:true}),null);
});
test("regular wide watch fits its side rails and uses available video height", () => {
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

test("automatic wins by default; confirmed formats outrank title guesses", () => {
  assert.equal(automaticPipRatio(undefined, "일반 Berriz Live"), PIP_WIDE);
  assert.equal(automaticPipRatio(undefined, "세로형 직캠"), PIP_TALL);
  assert.equal(automaticPipRatio(undefined, "vertical video"), PIP_TALL);
  assert.equal(automaticPipRatio(undefined, "정사각형 영상"), PIP_SQUARE);
  assert.equal(automaticPipRatio(PIP_WIDE, "세로형 직캠"), PIP_WIDE);
  assert.equal(automaticPipRatio(PIP_TALL, "일반 영상"), PIP_TALL);
  assert.equal(automaticPipRatio(4/3, "일반 영상"), 4/3);
  assert.equal(automaticPipRatio(NaN, "일반 영상"), PIP_WIDE);
});
test("temporary listening ignores custom size without replacing the normal preference", () => {
  assert.deepEqual(viewingPipPreset("standard", 0.88, false), {fraction:null,preset:"standard"});
  assert.deepEqual(viewingPipPreset("custom", 0.88, false), {fraction:0.88,preset:"standard"});
  for (const normal of ["standard", "custom"]) {
    assert.deepEqual(viewingPipPreset(normal, 0.88, true), {fraction:null,preset:"compact"});
  }
  assert.deepEqual(viewingPipPreset("custom", 0.88, false), {fraction:0.88,preset:"standard"});
});
test("typical phone: compact is materially smaller, same ratio and top-right anchor", () => {
  const b={left:8,top:8,right:385,bottom:780};
  for (const ratio of [PIP_WIDE, PIP_TALL, PIP_SQUARE, 4/3]) {
    const corner={right:true,bottom:false};
    const standard=preferredPipRect(b,ratio,null,corner,"top","standard");
    const compact=preferredPipRect(b,ratio,null,corner,"top","compact");
    assert.ok(standard && compact);
    assert.ok(pipVideoWidth(compact.width,compact.layout)<pipVideoWidth(standard.width,standard.layout));
    assert.ok(pipHeight(compact.width,ratio,compact.layout)<=pipHeight(standard.width,ratio,standard.layout));
    for (const r of [standard,compact]) {
      assert.equal(r.x+r.width,b.right);
      assert.equal(r.y,b.top);
      assert.ok(pipVideoHeight(r.width,ratio,r.layout)>=200);
      assert.ok(r.y+pipHeight(r.width,ratio,r.layout)<=b.bottom+1e-7);
    }
  }
});
test("default portrait budget reserves browsing space when the minimum allows", () => {
  const b={left:8,top:8,right:385,bottom:780};
  const r=preferredPipRect(b,PIP_TALL,null,{right:true,bottom:false});
  assert.ok(r);
  assert.ok(pipHeight(r.width,PIP_TALL,r.layout)<(b.bottom-b.top)*0.8);
});
test("both size presets fit across rotation, split-screen and safe-area bounds", () => {
  for(const width of [280,320,360,393,412,480,600,768,840,1024,1280]) {
    for(const height of [260,300,320,350,390,430,640,852,900,1200]) {
      for(const ratio of [0.35,PIP_WIDE,PIP_SQUARE,4/3,PIP_TALL,2.5]) {
        const b={left:12,top:18,right:width-16,bottom:height-84};
        for(const corner of [{right:true,bottom:false},{right:false,bottom:true}]) {
          for (const preset of ["standard","compact"]) {
            const r=preferredPipRect(b,ratio,null,corner,"top",preset);
            if(!r) continue;
            assert.ok(r.x>=b.left && r.y>=b.top);
            assert.ok(r.x+r.width<=b.right+1e-7);
            assert.ok(r.y+pipHeight(r.width,ratio,r.layout)<=b.bottom+1e-7);
            assert.ok(pipVideoHeight(r.width,ratio,r.layout)>=200);
            assert.ok(pipVideoWidth(r.width,r.layout)>=200);
          }
        }
      }
    }
  }
});
test("custom fraction is preserved even when switching a preset across rotation", () => {
  const corner={right:false,bottom:true};
  const portrait={left:8,top:8,right:382,bottom:772};
  const landscape={left:8,top:8,right:748,bottom:240};
  const custom=preferredPipRect(portrait,PIP_WIDE,0.86,corner,"top");
  const rotated=preferredPipRect(landscape,PIP_WIDE,pipWidthFraction(custom,portrait,PIP_WIDE),corner,custom.layout);
  const restored=preferredPipRect(portrait,PIP_WIDE,pipWidthFraction(rotated,landscape,PIP_WIDE),corner,rotated.layout);
  assert.ok(Math.abs(restored.width-custom.width)<1e-7);
  assert.equal(restored.x,portrait.left);
  assert.ok(Math.abs(restored.y+pipHeight(restored.width,PIP_WIDE,restored.layout)-portrait.bottom)<1e-7);
});

test("maximum portrait popup preserves browsing space, except valid minimum", () => {
  for(const ratio of [0.35,PIP_WIDE,PIP_SQUARE,4/3,PIP_TALL,2.5]) {
    const b={left:8,top:8,right:385,bottom:780};
    const rect=preferredPipRect(b,ratio,1,{right:true,bottom:false});
    assert.ok(rect);
    const actual=pipHeight(rect.width,ratio,rect.layout);
    const minWidth=200+2*PIP_EDGE+(rect.layout==="side"?PIP_SIDE_WIDTH:0);
    const minHeight=pipHeight(minWidth,ratio,rect.layout);
    assert.ok(actual<=Math.max((b.bottom-b.top)*0.66,minHeight)+1e-7);
    const enlarged=resizePip(rect,99999,b,ratio);
    assert.ok(Math.abs(enlarged.width-rect.width)<1e-7);
  }
});
test("listening layout is visible and restores standard or custom without touching its preferences", () => {
  const bounds={left:8,top:8,right:385,bottom:780};
  const corner={right:true,bottom:false};
  const normal=viewingPipPreset("custom",0.92,false);
  const before=preferredPipRect(bounds,PIP_WIDE,normal.fraction,corner,"top",normal.preset);
  const listen=viewingPipPreset("custom",0.92,true);
  const small=preferredPipRect(bounds,PIP_WIDE,listen.fraction,{right:true,bottom:true},"top",listen.preset);
  const after=preferredPipRect(bounds,PIP_WIDE,normal.fraction,corner,"top",normal.preset);
  assert.ok(before && small && after);
  assert.deepEqual(after,before);
  assert.ok(small.width<before.width);
  assert.ok(pipVideoWidth(small.width,small.layout)>=200);
  assert.ok(pipVideoHeight(small.width,PIP_WIDE,small.layout)>=200);
  assert.ok(Math.abs(small.y+pipHeight(small.width,PIP_WIDE,small.layout)-bounds.bottom)<1e-7);
});
