/** Isolated real-Chrome/real-EventSource regression. No production accounts, data, sound or provider calls. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {withSseHeartbeat} from '../../apps/website/lib/sse-heartbeat.ts';
import {parseModeWatchFeed} from '../../apps/website/lib/mode-watch-feed.ts';
import {modeWatchResponse} from '../../apps/website/lib/mode-watch-feed-server.ts';
const require=createRequire(import.meta.url);
const {build}=require('../../packages/ui/node_modules/esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const bundle=await build({stdin:{contents:`
import React from 'react';
import { createRoot } from 'react-dom/client';
import { VoiceDock, useSiteVoice } from './components/voice-dock';
import { ModeWatchLive } from './app/flap-fourmeme/live';
import { parseModeWatchFeed } from './lib/mode-watch-feed';

const path = location.pathname;
function Probe() {
  const controller = useSiteVoice();
  React.useEffect(() => { window.__voiceController = controller; }, [controller]);
  return <button id="gesture">测试页面</button>;
}
createRoot(document.getElementById('root')).render(
  <VoiceDock>
    <Probe/>
    {path === '/flap-fourmeme' && <div className="ff-page"><ModeWatchLive initial={{ok:true, feed:parseModeWatchFeed({})}}/></div>}
  </VoiceDock>
);`,resolveDir:root+'apps/website',loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture-pathname',setup(builder){
    // The loopback fixture serves the real components without a Next router.
    builder.onResolve({filter:/^next\/navigation$/},()=>({path:'pathname',namespace:'fixture'}));
    builder.onLoad({filter:/^pathname$/,namespace:'fixture'},()=>({contents:'export const usePathname = () => location.pathname;'}));
  }}]
});
const streams=new Set();let loggedIn=true,connections=0,feedAvailable=true;const feedItems=[];
const modeAlerts=[];
const modeId='fixture-history-mode';
const modeCard={mode_id:modeId,name:'本地历史证据测试项目',platform:'Four.meme',stage:'open',verification_status:'verified',history_available:true};
let historyRequests=0, modeRevision=-1, modeFeed;
const fixtureStyles=['packages/ui/dist/styles.css','apps/website/app/globals.css','apps/website/app/flap-fourmeme/flap-fourmeme.css']
  .map(path=>readFileSync(root+path,'utf8')).join("\n");
const uid='usr_00000000-0000-4000-8000-000000000001';
const emptyNotesSub='sub_d4bf0a2e-00dc-49f8-bbf3-a1231bcb7475',canonicalProject='prj_779afd82-bc46-4293-9735-1b47863fc7a5';
const server=createServer(async (req,res)=>{
  if(req.url==='/app.js'){res.setHeader('content-type','text/javascript; charset=utf-8');res.end(bundle.outputFiles[0].contents);return;}
  if(req.url==='/api/v1/auth/me'){
    res.writeHead(loggedIn?200:401,{'content-type':'application/json'});
    res.end(JSON.stringify(loggedIn?{data:{user_id:uid,role:'user',must_change_password:false},request_id:'voice_fixture'}:{error:'signed-out'}));return;
  }
  if(req.url==='/api/v1/tracking/events'){
    if(!loggedIn){res.writeHead(401);res.end();return;}
    connections++;streams.add(res);const abort=new AbortController();
    const response=withSseHeartbeat(new Response(new ReadableStream({cancel(){}}),{headers:{'content-type':'text/event-stream'}}),abort.signal);
    res.writeHead(response.status,Object.fromEntries(response.headers));Readable.fromWeb(response.body).pipe(res);
    res.on('close',()=>{streams.delete(res);abort.abort();});return;
  }
  if(req.url?.startsWith('/api/v1/tracking/latest?')){
    res.writeHead(feedAvailable?200:503,{'content-type':'application/json','x-ikun-server-time':new Date().toISOString()});
    res.end(JSON.stringify({data:{profile:'published-v1',items:feedItems,next_cursor:null},request_id:'voice_fixture'}));return;
  }
  if(req.url==='/api/v1/mode-watch/feed?mode_id='+modeId){
    historyRequests++;
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({data:{mode_id:modeId,evidence_timeline:[{source:'本地来源',description:'按需返回的历史记录'}]}}));return;
  }
  if(req.url==='/api/v1/mode-watch/feed'){
    if(modeRevision!==modeAlerts.length){
      modeRevision=modeAlerts.length;
      modeFeed=parseModeWatchFeed({modes:[modeCard],alerts:modeAlerts});
    }
    const response=modeWatchResponse(modeFeed,req.headers['if-none-match']);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(await response.text());return;
  }
  if(req.url?.startsWith('/api/')){
    let data={items:[],next_cursor:null};
    if(req.url==='/api/v1/tracking/subscriptions/'+emptyNotesSub)data={subscription_id:emptyNotesSub,project_id:canonicalProject,revision:1,notes:'',name:'订阅别名不能代替项目名称'};
    if(req.url==='/api/v1/projects/'+canonicalProject)data={project_id:canonicalProject,revision:2,name:'挖矿挖AI，用GPU',rating:'B'};
    res.setHeader('content-type','application/json');res.end(JSON.stringify({data,request_id:'voice_fixture'}));return;
  }
  res.setHeader('content-type','text/html; charset=utf-8');res.end(`<html><head><meta charset="utf-8"><style>${fixtureStyles}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1400,height:820}});
function mockSpeech(){
  window.__voiceAuditions=[];window.__voiceAuditionMode='success';
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
  Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{localService:true,lang:'zh-CN',default:true}],addEventListener(){},removeEventListener(){},cancel(){},
    speak(utterance){
      window.__voiceLast=utterance;
      window.__voiceAuditions.push(utterance.text);
      const mode=window.__voiceAuditionMode;
      if(mode==='success'||mode==='hold'){
        utterance.onstart?.();
        if(mode==='success')queueMicrotask(()=>utterance.onend?.());
      }else queueMicrotask(()=>utterance.onerror?.({error:mode==='error'?undefined:mode}));
    }
  }});
}
await context.addInitScript(mockSpeech);
const page=await context.newPage(),errors=[];
const recordError=e=>{errors.push(e.message);console.error(e);};
page.on('pageerror',recordError);
const waitState=state=>page.waitForFunction(value=>document.querySelector('.ikun-voice-dock')?.dataset.state===value,state);
const disconnect=()=>{for(const res of streams)res.destroy();};
const addFeed=(packet,name='中文测试项目',rating='B',age=1000)=>{feedItems.unshift({activity_id:packet.activity_id,subscription_id:packet.subscription_id,project_id:packet.project_id,name,rating,occurred_at:new Date(Date.now()-age).toISOString()});};
const notify=(packet)=>{for(const res of streams)res.write(`id: evt_${crypto.randomUUID()}\nevent: tracking.feed.activity.updated.v1\ndata: ${JSON.stringify({data:packet,request_id:'voice_fixture'})}\n\n`);};
try{
  await page.goto(`http://127.0.0.1:${server.address().port}`);await waitState('off');await page.waitForFunction(()=>window.__voiceController?.getSnapshot().connected===true);
  await page.click('#gesture');await waitState('on');
  assert.equal(await page.evaluate(()=>navigator.userActivation.hasBeenActive),true);
  let count=connections;feedAvailable=false;disconnect();await waitState('disconnected');
  assert.match(await page.locator('.ikun-voice-fab').innerText(),/语音开/);
  await page.getByText('正在重连，连上后继续播报',{exact:true}).waitFor();
  addFeed({activity_id:'act_'+crypto.randomUUID(),subscription_id:emptyNotesSub,project_id:canonicalProject},'断线恢复新项目','A');feedAvailable=true;
  await page.waitForFunction(()=>document.querySelector('.ikun-voice-dock')?.dataset.state==='on',null,{timeout:15_000});
  assert.ok(connections>count);await page.waitForFunction(()=>window.__voiceAuditions.includes('断线恢复新项目，A级。'),null,{timeout:5000});await page.evaluate(()=>{window.__voiceAuditions=[];});console.log('PASS enable → real SSE socket disconnect → auto reconnect: 语音开');
  await page.locator('.ikun-voice-fab').click();
  assert.deepEqual(await page.evaluate(()=>window.__voiceAuditions),[]);
  await page.getByRole('button',{name:'试听语音',exact:true}).click();
  await page.getByText(/^浏览器已完成试听/).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__voiceAuditions),['这是 ikun 语音测试。Voice test, one two three.']);await waitState('on');
  console.log('PASS audition requires a click, uses the browser speech adapter, changes no global preference');
  await page.evaluate(()=>{window.__voiceAuditionMode='hold';});await page.getByRole('button',{name:'试听语音',exact:true}).click();
  await page.getByText('浏览器正在播放试听。',{exact:true}).waitFor();
  const packet={activity_id:'act_'+crypto.randomUUID(),subscription_id:'sub_'+crypto.randomUUID(),project_id:'prj_'+crypto.randomUUID(),source:'wss',tweet_kind:'original',is_live_new:true,replay:false,received_at:new Date().toISOString()};
  addFeed(packet);notify(packet);
  await page.getByText('实时播报优先，试听已停止。',{exact:true}).waitFor();
  await page.evaluate(()=>window.__voiceLast.onend?.());
  console.log('PASS new published feed row stops audition before speaking');
  await page.evaluate(()=>{window.__voiceAuditionMode='error';});
  await page.getByRole('button',{name:'试听语音',exact:true}).click();await page.getByText(/^浏览器播放试听失败/).waitFor();await waitState('on');
  console.log('PASS browser rejects audition: report failure without muting or corrupting live voice');
  await page.evaluate(()=>{window.__voiceAuditionMode='success';});
  const livePacket={...packet,activity_id:'act_'+crypto.randomUUID(),subscription_id:emptyNotesSub,project_id:canonicalProject,received_at:new Date().toISOString(),project_name:'不可信事件名称',notes:'不可信事件备注'};
  addFeed(livePacket,'挖矿挖AI，用GPU');notify(livePacket);
  await page.waitForFunction(()=>window.__voiceAuditions.at(-1)==='挖矿挖AI，用GPU，B级。');
  console.log('PASS SSE notification → authenticated published list → project name + B grade');
  const other=await context.newPage();await other.goto(`http://127.0.0.1:${server.address().port}`);await other.locator('.ikun-voice-dock').waitFor();await other.click('#gesture');
  assert.deepEqual(await other.evaluate(()=>window.__voiceAuditions),[],'initial list in a new tab is silent');
  await other.evaluate(()=>window.__voiceController.setQuietHours({enabled:false,start:21,end:8}));
  await page.waitForFunction(()=>window.__voiceController.getSnapshot().quiet_hours.start===21);
  await waitState('on');
  console.log('PASS changing quiet hours in another tab keeps this tab active');
  const restPacket={...livePacket,activity_id:'act_'+crypto.randomUUID(),source:'rest',tweet_kind:'unknown',replay:true,is_live_new:false};
  addFeed(restPacket,'REST未知类型项目','A');notify(restPacket);
  await page.waitForFunction(()=>window.__voiceAuditions.includes('REST未知类型项目，A级。'));
  notify(restPacket);await new Promise(r=>setTimeout(r,300));
  const spoken=(await page.evaluate(()=>window.__voiceAuditions)).concat(await other.evaluate(()=>window.__voiceAuditions));
  assert.equal(spoken.filter(x=>x==='REST未知类型项目，A级。').length,1);
  console.log('PASS REST/unknown published item speaks once across two real Chrome tabs; duplicate SSE stays silent');
  addFeed({...restPacket,activity_id:'act_'+crypto.randomUUID()},'过旧项目','B',660000);notify(restPacket);await new Promise(r=>setTimeout(r,300));
  assert.ok(!(await page.evaluate(()=>window.__voiceAuditions)).includes('过旧项目，B级。'));
  const fallback={...restPacket,activity_id:'act_'+crypto.randomUUID()};addFeed(fallback,'轮询新项目','S');
  await page.waitForFunction(()=>window.__voiceAuditions.includes('轮询新项目，S级。'),null,{timeout:18000});
  console.log('PASS 15-second fallback polling speaks a new item without SSE; >10-minute item remains silent');
  await other.close();
  await page.getByRole('button',{name:'关闭语音',exact:true}).click();await waitState('off');
  await page.evaluate(()=>{window.__voiceAuditionMode='success';});
  await page.getByRole('button',{name:'试听语音',exact:true}).click();await page.getByText(/^浏览器已完成试听/).waitFor();await waitState('off');
  console.log('PASS explicit one-shot audition does not turn global voice back on when manually muted');
  count=connections;disconnect();for(let n=0;n<150&&connections===count;n++)await new Promise(r=>setTimeout(r,100));
  assert.ok(connections>count);await waitState('off');
  await page.reload();await waitState('off');await page.click('#gesture');await waitState('off');
  console.log('PASS manual off remains off after reconnect and reload + click');
  await page.locator('.ikun-voice-fab').click();await page.getByRole('button',{name:'开启语音',exact:true}).click();await waitState('on');
  await page.reload();await waitState('locked');
  const style=await page.locator('.ikun-voice-fab').evaluate(el=>({bg:getComputedStyle(el).backgroundColor,animation:getComputedStyle(el).animationName}));
  assert.equal(style.bg,'rgb(251, 146, 60)');assert.equal(style.animation,'ikun-voice-attention');
  console.log('PASS true lock: orange blinking button; no automatic unlock on a fresh page');
  await page.click('#gesture');await waitState('on');loggedIn=false;disconnect();await waitState('off');
  await page.click('#gesture');await waitState('off');console.log('PASS logout/revocation prevents reactivation');

  loggedIn=true;
  const flapContext=await browser.newContext({viewport:{width:1150,height:760}});
  await flapContext.addInitScript(mockSpeech);
  const flap=await flapContext.newPage();
  flap.on('pageerror',recordError);
  await flap.clock.install();
  const origin=`http://127.0.0.1:${server.address().port}`;
  const flapKey='ikun.voice.flap-fourmeme.'+uid;
  const globalKey='ikun.voice.v1.'+uid;
  const globalMute='ikun.voice.optout.'+uid;
  // Use a separate browser profile with a previously muted shared site preference.
  await flapContext.addInitScript(({globalMute,globalKey})=>{
    if(!localStorage.getItem(globalKey)){
      localStorage.setItem(globalKey,JSON.stringify({version:1,enabled:false,disabled_subscription_ids:[],quiet_hours:{enabled:false,start:22,end:8}}));
      localStorage.setItem(globalMute,'1');
    }
  },{globalMute,globalKey});
  const dock=flap.locator('.ikun-voice-dock');
  const button=flap.locator('.ikun-voice-fab');
  const modeResponse=()=>flap.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/mode-watch/feed'&&r.ok());
  const baseline=modeResponse();
  await flap.goto(origin+'/flap-fourmeme');
  await baseline;
  await flap.waitForFunction(()=>window.__voiceController?.getSnapshot().connected===true);
  assert.equal(await dock.getAttribute('data-state'),'off');
  await button.click();
  await flap.getByRole('button',{name:'开启语音',exact:true}).click();
  await flap.getByRole('button',{name:'语音开',exact:true}).click();
  assert.equal(await flap.evaluate(key=>localStorage.getItem(key),flapKey),'on');
  assert.equal(await flap.evaluate(key=>JSON.parse(localStorage.getItem(key)).enabled,globalKey),false);

  feedAvailable=false;disconnect();
  await flap.getByText('正在重连，连上后继续播报',{exact:true}).waitFor();
  assert.match(await button.innerText(),/语音开/);
  if(process.env.VOICE_SCREENSHOT_DIR)await dock.screenshot({path:join(process.env.VOICE_SCREENSHOT_DIR,'reconnecting.png')});
  feedAvailable=true;
  await flap.waitForFunction(()=>window.__voiceController?.getSnapshot().status==='ready');
  assert.equal(await dock.getAttribute('data-state'),'on');

  async function newModeAlert(name,speechMode='success'){
    await flap.evaluate(mode=>{window.__voiceAuditionMode=mode;},speechMode);
    modeAlerts.push({id:'flap-'+modeAlerts.length,platform:'Flap',change:'new_mode',name});
    const response=modeResponse();
    await flap.clock.fastForward(15000);
    await response;
  }
  await newModeAlert('设备忙的提醒','audio-busy');
  await flap.getByText('播报失败 · 音频设备正忙',{exact:true}).waitFor();
  assert.match(await button.innerText(),/语音开/);
  if(process.env.VOICE_SCREENSHOT_DIR)await dock.screenshot({path:join(process.env.VOICE_SCREENSHOT_DIR,'playback-error.png')});
  await newModeAlert('下一条监控提醒');
  await flap.waitForFunction(()=>window.__voiceAuditions.includes('下一条监控提醒'));
  await flap.getByText('播报失败 · 音频设备正忙',{exact:true}).waitFor({state:'hidden'});
  assert.deepEqual(await flap.evaluate(()=>window.__voiceAuditions),['设备忙的提醒','下一条监控提醒']);
  console.log('PASS FLAP reports native playback reason, keeps voice on, and speaks the next new alert without a click');

  await newModeAlert('浏览器拦住的提醒','not-allowed');
  await flap.getByText(/播报失败 · 浏览器拦住了播放/).waitFor();
  assert.match(await button.innerText(),/语音开/);
  await flap.click('#gesture');
  await flap.waitForFunction(()=>window.__voiceController?.getSnapshot().status==='ready');
  await newModeAlert('放行后的提醒');
  await flap.waitForFunction(()=>window.__voiceAuditions.includes('放行后的提醒'));

  let reloaded=modeResponse();
  await flap.reload();await reloaded;
  await flap.getByText('浏览器需要在当前页操作一次',{exact:true}).waitFor();
  assert.match(await button.innerText(),/语音开/);
  assert.equal(await flap.evaluate(key=>localStorage.getItem(key),flapKey),'on');
  await flap.click('#gesture');
  await flap.waitForFunction(()=>window.__voiceController?.getSnapshot().status==='ready');
  assert.deepEqual(await flap.evaluate(()=>window.__voiceAuditions),[]);
  await button.click();
  await flap.getByRole('button',{name:'关闭语音',exact:true}).click();
  reloaded=modeResponse();
  await flap.reload();await reloaded;
  await flap.waitForFunction(()=>window.__voiceController?.getSnapshot().status==='off');
  await flap.click('#gesture');
  assert.equal(await flap.evaluate(key=>localStorage.getItem(key),flapKey),'off');
  await newModeAlert('静音期间的提醒');
  await flap.getByText('静音期间的提醒',{exact:true}).first().waitFor();
  await button.click();
  await flap.getByRole('button',{name:'开启语音',exact:true}).click();
  assert.deepEqual(await flap.evaluate(()=>window.__voiceAuditions),[]);
  await newModeAlert('手动重新打开后的提醒');
  await flap.waitForFunction(()=>window.__voiceAuditions.includes('手动重新打开后的提醒'));
  console.log('PASS FLAP saves on/off across reload, respects autoplay restrictions and does not replay alerts received while muted');

  assert.equal(historyRequests,0);
  await button.click();
  const card=flap.locator('.ff-card-wrap').filter({hasText:'本地历史证据测试项目'});
  await card.locator(':scope > summary').click();
  assert.equal(historyRequests,0);
  await card.getByText('历史证据',{exact:true}).click();
  await card.getByText('按需返回的历史记录',{exact:false}).waitFor();
  assert.equal(historyRequests,1);
  if(process.env.VOICE_SCREENSHOT_DIR)await card.screenshot({path:join(process.env.VOICE_SCREENSHOT_DIR,'history-preview.png')});
  const auditions=await flap.evaluate(()=>window.__voiceAuditions.slice());
  const unchanged=flap.waitForResponse(response=>response.status()===304&&new URL(response.url()).pathname==='/api/v1/mode-watch/feed');
  await flap.clock.fastForward(15000);
  await unchanged;
  assert.equal(historyRequests,1);
  assert.deepEqual(await flap.evaluate(()=>window.__voiceAuditions),auditions);
  console.log('PASS FLAP history loads on demand, and an unchanged snapshot returns 304 without replaying audio');
  await flapContext.close();
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();disconnect();await new Promise(resolve=>server.close(resolve));
}
