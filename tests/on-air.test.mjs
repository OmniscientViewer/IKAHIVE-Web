import test from "node:test";
import assert from "node:assert/strict";
import { broadcasts } from "../app/on-air.ts";

const now = Date.parse("2026-12-28T12:01:00Z");
const at = "2026-12-28T12:00:00Z";
const source = { official:"group" };
const item = {
  id:"ABCDEFGHIJK", snippet:{channelId:"official",title:"방송",liveBroadcastContent:"live"},
  status:{privacyStatus:"public",embeddable:true}, liveStreamingDetails:{actualStartTime:at,concurrentViewers:"1200"},
};
const read = changes => broadcasts([{...item,...changes}],source,now);
test("only public official broadcasts with verified start",()=>{
  assert.equal(read({})[0].viewers,1200);
  assert.equal(read({status:{privacyStatus:"public",embeddable:false}})[0].embed,false);
  for (const patch of [{id:"invalid"},{status:{privacyStatus:"private"}},{snippet:{...item.snippet,channelId:"other"}},
    {snippet:{...item.snippet,title:"Berriz Live"}},{liveStreamingDetails:{}},{liveStreamingDetails:undefined}])
    assert.deepEqual(read(patch),[]);
});
test("scheduled, live, processing, replay handoff",()=>{
  assert.equal(read({snippet:{...item.snippet,liveBroadcastContent:"upcoming"},
    liveStreamingDetails:{scheduledStartTime:at}})[0].state,"scheduled");
  assert.equal(read({})[0].state,"live");
  const ended = {liveStreamingDetails:{actualStartTime:at,actualEndTime:new Date(now).toISOString()},
    status:{...item.status,uploadStatus:"processed"}};
  assert.equal(read({...ended,contentDetails:{duration:"PT0S"}})[0].state,"processing");
  assert.deepEqual(read({...ended,contentDetails:{duration:"PT1M"}}),[]);
});
