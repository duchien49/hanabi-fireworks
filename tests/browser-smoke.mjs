// Runs against the installed Edge browser using the Chrome DevTools Protocol.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const edge=process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if(!existsSync(edge)) throw Error('Set EDGE_PATH to a Chromium browser executable');
await mkdir('build/browser-test',{recursive:true});
await mkdir('.tools/browser-profile',{recursive:true});
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'5193'},windowsHide:true,stdio:'ignore'});
const browser=spawn(edge,['--headless=new','--disable-first-run-ui','--no-first-run','--enable-unsafe-swiftshader',
  '--use-angle=swiftshader','--remote-debugging-port=9237',`--user-data-dir=${resolve('.tools/browser-profile')}`,'about:blank'],
  {windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try {
  let ready=false;
  for(let i=0;i<100;i++) {
    try { if((await fetch('http://127.0.0.1:9237/json/version')).ok) {ready=true;break;} } catch {}
    await sleep(200);
  }
  assert.ok(ready,'Browser did not start');
  const tab=await (await fetch('http://127.0.0.1:9237/json/new?http://127.0.0.1:5193',{method:'PUT'})).json();
  ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  let id=0; const pending=new Map(), errors=[];
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.id) { const p=pending.get(m.id); pending.delete(m.id); if(m.error) p.reject(Error(m.error.message)); else p.resolve(m.result); }
    else if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    else if(m.method==='Log.entryAdded' && m.params.entry.level==='error') errors.push(m.params.entry.text+' '+(m.params.entry.url||''));
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const n=++id; pending.set(n,{resolve,reject}); ws.send(JSON.stringify({id:n,method,params}));
  });
  const evaluate=async (expression,gesture=true)=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:gesture});
    if(r.exceptionDetails) throw Error(r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  // Opening the normal link loads the bundled recording and timed lyrics.
  for(let i=0;i<100;i++) {
    if(await evaluate("!!document.querySelector('#experience.playing')",false)) break;
    await sleep(150);
  }
  assert.equal(await evaluate("!!document.querySelector('#experience.playing')",false),true);
  const audioUrl=await evaluate("document.querySelector('#audio').currentSrc || document.querySelector('#audio').src",false);
  assert.match(audioUrl,/Uchiage_Hanabi\.m4a/);
  for(let i=0;i<80;i++) {
    if(await evaluate("!document.querySelector('#sound-on').hidden || (!document.querySelector('#audio').paused && document.querySelector('#audio').readyState>=2)",false)) break;
    await sleep(150);
  }
  if(await evaluate("!document.querySelector('#sound-on').hidden",false)) {
    await evaluate("document.querySelector('#sound-on').click()");
  }
  for(let i=0;i<80;i++) {
    if(await evaluate("!document.querySelector('#audio').paused && document.querySelector('#audio').readyState>=2",false)) break;
    await sleep(150);
  }
  assert.equal(await evaluate("document.querySelector('#audio').paused",false),false);
  assert.equal(await evaluate("document.querySelector('#audio').muted",false),false);
  await evaluate("document.querySelector('#audio').currentTime=23.5");
  for(let i=0;i<60;i++) {
    if(await evaluate("document.querySelector('#lyric-current').textContent.startsWith('Ano hi')")) break;
    await sleep(150);
  }
  assert.equal(await evaluate("document.querySelector('#lyric-current').textContent.startsWith('Ano hi')"),true);
  assert.equal(await evaluate("document.querySelector('#lyrics').classList.contains('visible')"),true);
  // Simulate a browser that blocks audible autoplay. The show and lyrics
  // should still run immediately, with only a sound control offered.
  const policy=await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function() {
      if(!this.muted && !window.allowSound) return Promise.reject(new DOMException('Blocked','NotAllowedError'));
      return play.call(this);
    };
  `});
  await send('Page.navigate',{url:'http://127.0.0.1:5193/'});
  for(let i=0;i<100;i++) {
    if(await evaluate("!!document.querySelector('#experience.playing.needs-sound')",false)) break;
    await sleep(150);
  }
  assert.equal(await evaluate("!!document.querySelector('#experience.playing.needs-sound')",false),true);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.intro')).display",false),'none');
  for(let i=0;i<60;i++) {
    if(await evaluate("Number(document.querySelector('#seek').max)>43",false)) break;
    await sleep(150);
  }
  await evaluate("document.querySelector('#seek').value=43; document.querySelector('#seek').dispatchEvent(new Event('input'))",false);
  for(let i=0;i<60;i++) {
    if(await evaluate("document.querySelector('#lyrics').classList.contains('visible')",false)) break;
    await sleep(150);
  }
  assert.equal(await evaluate("document.querySelector('#lyrics').classList.contains('visible')",false),true);
  await evaluate("window.allowSound=true; document.querySelector('#sound-on').click()");
  for(let i=0;i<60;i++) {
    if(await evaluate("!document.querySelector('#audio').muted && !document.querySelector('#audio').paused",false)) break;
    await sleep(150);
  }
  assert.equal(await evaluate("document.querySelector('#audio').muted",false),false);
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:policy.identifier});
  await send('Page.navigate',{url:'http://127.0.0.1:5193/?setup=1'});
  for(let i=0;i<100;i++) {
    if((await evaluate("document.querySelector('#engine-status')?.textContent||''")).includes('WASM')) break;
    await sleep(150);
  }
  const status=await evaluate("document.querySelector('#engine-status').textContent");
  assert.match(status,/WASM/); assert.match(status,/WEBGL/);
  const frameTimes=await evaluate("new Promise(resolve=>{const t=[];let last;function f(now){if(last)t.push(now-last);last=now;if(t.length<30)requestAnimationFrame(f);else resolve(t.sort((a,b)=>a-b)[15]);}requestAnimationFrame(f);})");
  await sleep(500);
  const shot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('build/browser-test/preview.png',Buffer.from(shot.data,'base64'));
  // A synthetic signal exercises decoding and analysis without distributing music.
  const rate=22050,seconds=20,samples=rate*seconds, wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF',0);wav.writeUInt32LE(36+samples*2,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++) wav.writeInt16LE(Math.round(12000*Math.sin(2*Math.PI*220*i/rate)*(.35+.65*Math.max(0,Math.sin(i/rate*8)))),44+i*2);
  await writeFile('build/browser-test/signal.wav',wav);
  await writeFile('build/browser-test/test.lrc','[00:00.00]Test line one\n[00:02.00]Test line two');
  const doc=await send('DOM.getDocument');
  for(const [selector,file] of [['#music-file','signal.wav'],['#lyrics-file','test.lrc']]) {
    const node=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector});
    await send('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[resolve('build/browser-test',file)]});
  }
  for(let i=0;i<100;i++) {
    if(await evaluate("!document.querySelector('#start').disabled")) break;
    await sleep(100);
  }
  await evaluate("document.querySelector('#trigger').value='1.2'; document.querySelector('#start').click()");
  for(let i=0;i<120;i++) {
    if(await evaluate("document.querySelector('#audio').currentTime>=1.5")) break;
    await sleep(200);
  }
  console.log('Playback diagnostics',await evaluate("({time:document.querySelector('#audio').currentTime, title:document.querySelector('#new-year').className, state:document.querySelector('#mode-label').textContent, visible:document.visibilityState})"),errors);
  assert.equal(await evaluate("document.querySelector('#audio').paused"),false);
  assert.equal(await evaluate("document.querySelector('#new-year').classList.contains('visible')"),true);
  assert.match(await evaluate("document.querySelector('#lyric-current').textContent"),/Test line/);
  const show=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('build/browser-test/finale.png',Buffer.from(show.data,'base64'));
  await evaluate("document.querySelector('#pause').click()");
  const before=await evaluate("document.querySelector('#audio').currentTime"); await sleep(400);
  assert.equal(await evaluate("document.querySelector('#audio').currentTime"),before);
  await evaluate("document.querySelector('#pause').click()"); await sleep(300);
  assert.ok(await evaluate("document.querySelector('#audio').currentTime")>before);
  await evaluate("document.querySelector('#seek').value='10';document.querySelector('#seek').dispatchEvent(new Event('input'))");
  assert.ok(Math.abs(await evaluate("document.querySelector('#audio').currentTime")-10)<1);
  await evaluate("document.querySelector('#replay').click()"); await sleep(250);
  assert.ok(await evaluate("document.querySelector('#audio').currentTime")<2);
  await evaluate("document.querySelector('#exit').click()");
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await sleep(500);
  const mobile=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('build/browser-test/mobile.png',Buffer.from(mobile.data,'base64'));
  assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args) {
      return type==='webgl2'?null:original.call(this,type,...args);
    };
    WebAssembly.compile=()=>Promise.reject(Error('Test fallback'));
  `});
  await send('Page.navigate',{url:'http://127.0.0.1:5193/?setup=1'});
  let fallback='';
  for(let i=0;i<100;i++) {
    try { fallback=await evaluate("document.querySelector('#engine-status')?.textContent||''"); } catch {}
    if(fallback.includes('JS FALLBACK')) break;
    await sleep(150);
  }
  assert.match(fallback,/CANVAS 2D \/ JS FALLBACK/);
  await evaluate("document.querySelector('#start').click()");
  assert.equal(await evaluate("document.querySelector('#experience').classList.contains('playing')"),true);
  assert.deepEqual(errors,[]);
  console.log('Browser smoke passed:',status,'and',fallback,'— median frame interval',frameTimes.toFixed(1)+'ms');
} finally {
  ws?.close(); browser.kill(); server.kill();
}
