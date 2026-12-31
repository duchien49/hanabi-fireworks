import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLyrics, lyricIndex } from '../src/js/lyrics.js';
import { FeatureTracker, suggestClimax } from '../src/js/audio.js';
import { Choreography } from '../src/js/choreography.js';
import { FallbackEngine } from '../src/js/engine.js';
import factory from '../public/wasm/engine.mjs';

test('LRC supports multiple timestamps, fractions and offset',()=>{
  const l=parseLyrics('[offset:+200]\n[00:01.20][00:03.5]Test line\n[00:05]Next','a.lrc');
  assert.deepEqual(l.map(x=>x.time),[1.4,3.7,5.2]);
  assert.equal(lyricIndex(l,1),-1); assert.equal(lyricIndex(l,3.8),1);
});
test('JSON lyrics are sorted and invalid entries discarded',()=>{
  const l=parseLyrics('{"lyrics":[{"time":5,"text":"B"},{"time":1,"text":"A"},{"time":"bad","text":"X"}]}');
  assert.deepEqual(l.map(x=>x.text),['A','B']);
});
test('empty LRC cues clear lyrics during instrumental passages',()=>{
  const l=parseLyrics('[00:01.00]Line\n[00:04.00]\n[00:08.00]Next','a.lrc');
  assert.equal(l[lyricIndex(l,5)].text,'');
  assert.equal(l[lyricIndex(l,9)].text,'Next');
});
test('bundled LRC preserves every supplied lyric line and has ordered cues',async()=>{
  const source=await readFile(new URL('../assets/lyrics/lyrics_uchiage_hanabi.md',import.meta.url),'utf8');
  const expected=source.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!/^\[.*\]$/.test(x));
  const lrc=await readFile(new URL('../assets/lyrics/uchiage_hanabi.lrc',import.meta.url),'utf8');
  const cues=parseLyrics(lrc,'uchiage_hanabi.lrc');
  assert.deepEqual(cues.filter(x=>x.text).map(x=>x.text),expected);
  assert.ok(cues.every((x,i)=>!i||x.time>=cues[i-1].time));
});
test('feature tracker detects a transient and respects cooldown',()=>{
  const tracker=new FeatureTracker(), spectrum=new Uint8Array(1024);
  const raw={bass:.6,mid:.4,treble:.3,rms:.2,spectrum};
  for(let i=0;i<12;i++) tracker.update(raw,i*.05,.05);
  spectrum.fill(220);
  assert.equal(tracker.update(raw,.65,.05).beat,true);
  spectrum.fill(0); tracker.update(raw,.70,.05); spectrum.fill(255);
  assert.equal(tracker.update(raw,.75,.05).beat,false);
});
test('climax suggestion uses the supplied samples near the end',()=>{
  const data=new Float32Array(20000);
  for(let i=14000;i<16000;i++) data[i]=.8;
  const t=suggestClimax({duration:20,sampleRate:1000,length:data.length,numberOfChannels:1,getChannelData:()=>data});
  assert.ok(t>=10 && t<=15);
});
test('finale is bounded by the configured timeline',()=>{
  const s=new Choreography(), event={enabled:true,triggerTime:20,duration:8,buildUp:5};
  assert.equal(s.update(19,null,event,60,1.6).showTitle,false);
  const f=s.update(20,null,event,60,1.6);
  assert.equal(f.showTitle,true); assert.equal(f.cues.length,3);
  assert.equal(s.update(28,null,event,60,1.6).showTitle,false);
});
test('WASM and fallback produce bounded finite vertex data',async()=>{
  const wasmBinary=await readFile(new URL('../public/wasm/engine.wasm',import.meta.url));
  const mod=await factory({wasmBinary});
  // Use the exported functions with an explicitly captured memory.
  let memory;
  const compiled=await WebAssembly.compile(wasmBinary);
  const m=await factory({instantiateWasm(imports,receive) {
    const inst=new WebAssembly.Instance(compiled,imports);
    memory=Object.values(inst.exports).find(v=>v instanceof WebAssembly.Memory);
    receive(inst,compiled); return inst.exports;
  }});
  assert.ok(mod && memory);
  const native={reset:m._engine_reset,resize:m._engine_resize,limit:m._engine_limit,
    burst:m._engine_burst,spawn:m._engine_spawn,step:m._engine_step,count:m._engine_count,
    vertices:()=>new Float32Array(memory.buffer,m._engine_vertices(),m._engine_count()*10)};
  for(const e of [native,new FallbackEngine()]) {
    e.reset(7); e.resize(1.6); e.limit(500);
    for(let type=0;type<6;type++) {
      e.burst(type,.8,.7,1,1);
      for(let i=0;i<60;i++) { e.step(1/60); assert.ok(e.count()<=500); }
      assert.ok(e.vertices().every(Number.isFinite));
    }
    for(let i=0;i<500;i++) e.step(1/60);
    assert.equal(e.count(),0);
  }
});
