import test from "node:test";
import assert from "node:assert/strict";
import { PIP_WIDE, PIP_TALL, PIP_SQUARE, PIP_EDGE, PIP_CHROME, validAspect, pipHeight, pipVideoHeight, clampPipRect, maxPipWidth, resizePip, snapPip } from "../app/mobile-pip-layout.ts";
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
      assert.equal(pipHeight(r.width,ratio),pipVideoHeight(r.width,ratio)+PIP_CHROME+PIP_EDGE);
      const smaller=resizePip(r,220,b,ratio);
      assert.ok(smaller.width<=r.width);
      const snapped=snapPip(smaller,b,ratio);
      assert.ok(snapped.x===b.left || Math.abs(snapped.x+snapped.width-b.right)<1e-7);
      assert.ok(snapped.y>=b.top && snapped.y+pipHeight(snapped.width,ratio)<=b.bottom+1e-7);
    });
  }
}
test("portrait window changes actual video height proportionally", () => {
  assert.equal(pipVideoHeight(308,PIP_TALL), (308 - 2 * PIP_EDGE) * PIP_TALL);
  assert.equal(pipVideoHeight(248,PIP_TALL), (248 - 2 * PIP_EDGE) * PIP_TALL);
  assert.ok(Math.abs(pipVideoHeight(308,PIP_TALL) - pipVideoHeight(248,PIP_TALL) - 60 * PIP_TALL) < 1e-7);
});


import { WEB_MINI_MIN_WIDTH, miniPreference, canFitWebMini, restoreWebMini, rememberWebMini, resizeWebMini, pinchWebMini } from "../app/mobile-pip-layout.ts";
test("web mini keeps 44px toolbar targets and starts compact, including portrait video", () => {
  const b = {left:8,top:8,right:382,bottom:772};
  for (const ratio of [PIP_WIDE, PIP_TALL, PIP_SQUARE, 0.42, 2.5]) {
    assert.ok(canFitWebMini(b,ratio));
    const rect = restoreWebMini(null,b,ratio);
    assert.ok(rect.width >= WEB_MINI_MIN_WIDTH);
    assert.ok(rect.width <= 280);
    assert.equal(rect.x + rect.width, b.right);
    assert.ok(rect.y + pipHeight(rect.width,ratio) <= b.bottom + 1e-7);
    const resized = resizeWebMini(rect, 100, b, ratio);
    assert.ok(resized.width >= WEB_MINI_MIN_WIDTH);
    const larger = pinchWebMini(rect,[{x:100,y:120},{x:180,y:120}],[{x:70,y:120},{x:210,y:120}],b,ratio);
    assert.ok(larger.width >= rect.width);
    assert.ok(larger.x >= b.left && larger.x + larger.width <= b.right + 1e-7);
    assert.ok(larger.y >= b.top && larger.y + pipHeight(larger.width,ratio) <= b.bottom + 1e-7);
    const smaller = pinchWebMini(larger,[{x:70,y:120},{x:210,y:120}],[{x:100,y:120},{x:160,y:120}],b,ratio);
    assert.ok(smaller.width <= larger.width && smaller.width >= WEB_MINI_MIN_WIDTH);
    const saved = rememberWebMini(larger,b,ratio);
    assert.deepEqual(restoreWebMini(saved,b,ratio),larger);
  }
});
test("mini preference validation and orientation failure do not clip the video", () => {
  assert.equal(miniPreference(null),null);
  assert.equal(miniPreference({width:Infinity,x:0,y:0}),null);
  assert.equal(miniPreference({width:200,x:0,y:0}),null);
  assert.equal(miniPreference({width:240,x:2,y:0}),null);
  assert.equal(canFitWebMini({left:8,top:8,right:190,bottom:700},PIP_WIDE),false);
  assert.equal(canFitWebMini({left:8,top:8,right:836,bottom:318},PIP_TALL),false);
});
