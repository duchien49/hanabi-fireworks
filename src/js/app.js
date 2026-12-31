import { loadWasmEngine, FallbackEngine } from './engine.js';
import { createRenderer } from './renderer.js';
import { AudioController, FeatureTracker, analyzeTrack } from './audio.js';
import { parseLyrics, lyricIndex } from './lyrics.js';
import { Choreography } from './choreography.js';

const $=id=>document.getElementById(id);
const root=$('experience'), media=$('audio'), audio=new AudioController(media);
const tracker=new FeatureTracker(), score=new Choreography();
let engine,renderer, aspect=1, width=1,height=1,dpr=1, quality=1;
let config={newYearEvent:{enabled:true,triggerTime:null,duration:8,buildUp:5}};
let lyrics=[], lyricEnabled=true, lastLyric=-2, track=null, suggested=null, analysisId=0, analyzing=false;
let playing=false, paused=false, ending=false, ended=false, clock=0, endClock=0, lastFrame=0;
let previewTime=0, nextPreview=0, previewIndex=0, lastIdle=0, frameAverage=16, qualityClock=0, recoveryClock=0;
let ownedFullscreen=false, renderDirty=true;
let silentAutoplay=false, awaitingSound=false;

const siteUrl=path=>new URL(path.replace(/^\/+/,''),document.baseURI).href;
const configReady=fetch(siteUrl('config/experience.json')).then(r=>r.ok?r.json():null).then(v=>{
  if(v) config={...config,...v,newYearEvent:{...config.newYearEvent,...v.newYearEvent}};
}).catch(()=>{});

async function loadBundledShow() {
  await configReady;
  const show=config.bundledShow;
  if(!show?.track || new URLSearchParams(location.search).has('setup')) {
    root.classList.remove('booting'); return;
  }
  const bundled={name:'Uchiage Hanabi',bundled:true};
  track=bundled; audio.setUrl(siteUrl(show.track));
  $('music-name').textContent=bundled.name;
  $('start-hint').textContent='Uchiage Hanabi is ready to play';
  root.classList.remove('booting');
  if(show.autoplay) startAutoplay();
  try {
    const response=await fetch(siteUrl(show.lyrics));
    if(!response.ok) throw Error('Lyrics unavailable');
    const parsed=parseLyrics(await response.text(),show.lyrics);
    if(track===bundled) { lyrics=parsed; $('lyrics-name').textContent='Uchiage Hanabi'; }
  } catch(e) { console.warn('Bundled lyrics could not be loaded',e); }
  if(track!==bundled) return;
  // A configured cue already supplies the finale time for this recording.
  if(Number.isFinite(config.newYearEvent.triggerTime)) return;
  // Analyze only when a finale time still needs to be suggested.
  fetch(siteUrl(show.track)).then(r=>{if(!r.ok) throw Error('Track unavailable'); return analyzeTrack(r);})
    .then(t=>{if(track===bundled) suggested=t;}).catch(()=>{});
}

// Start the show immediately. Browsers may allow muted playback while
// requiring a gesture for audible playback.
async function startAutoplay() {
  playing=true; paused=false; root.classList.add('playing');
  $('mode-label').textContent='SOUND REACTIVE'; wakeControls();
  media.muted=false;
  try {
    await media.play();
    audio.prepare().catch(()=>{});
    return;
  } catch { /* Try the browser's muted autoplay path. */ }
  if(!playing || !track?.bundled) return;
  await startMutedShow();
}
async function startMutedShow() {
  awaitingSound=true; media.muted=true;
  root.classList.add('needs-sound'); $('sound-on').hidden=false;
  $('mode-label').textContent='SKY SHOW';
  try { await media.play(); }
  catch { silentAutoplay=true; clock=0; }
}
async function enableSound() {
  // This handler is a user activation, so it can unlock audio on browsers
  // that block unmuted autoplay.
  media.currentTime=0; media.muted=false;
  const prepared=audio.prepare().catch(()=>{});
  try {
    await media.play();
    silentAutoplay=false; awaitingSound=false; paused=false; ending=false; ended=false;
    root.classList.remove('needs-sound'); $('sound-on').hidden=true;
    $('mode-label').textContent='SOUND REACTIVE';
    if(engine) resetShow();
    wakeControls(); await prepared;
  } catch {
    media.muted=true;
    if(!silentAutoplay) media.play().catch(()=>{silentAutoplay=true; clock=0;});
  }
}

function eventConfig() {
  const e=config.newYearEvent, input=$('trigger').value.trim();
  const trigger=input!==''?Number(input):Number.isFinite(e.triggerTime)?e.triggerTime:suggested;
  return {...e,triggerTime:Number.isFinite(trigger)&&trigger>=0?trigger:null,
    duration:Math.max(1,Number(e.duration)||8),buildUp:Math.max(1,Number(e.buildUp)||5)};
}
function resize() {
  width=Math.max(1,root.clientWidth); height=Math.max(1,root.clientHeight); aspect=width/height;
  const scale={[-1]:.65,0:.85,1:1.5,2:2}[quality];
  dpr=Math.min(window.devicePixelRatio||1,scale,Math.sqrt(3200000/(width*height)));
  const stars=$('stars'); stars.width=Math.round(width*dpr); stars.height=Math.round(height*dpr);
  const c=stars.getContext('2d'); c.scale(dpr,dpr);
  let seed=8126;
  const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<Math.min(420,width*height/3700);i++) {
    const x=rand()*width,y=rand()*height*.86,r=.35+rand()**3*1.05;
    c.fillStyle=`rgba(${rand()>.7?'244,210,160':'198,216,255'},${.15+rand()*.45})`;
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  }
  if(renderer) {
    try { renderer.resize(width,height,dpr); }
    catch(e) { console.warn('Switching renderer',e); switchToCanvas(); }
  }
  if(engine) { engine.resize(aspect); engine.limit(quality<=0?2400:quality===1?9000:16000); }
  if(engine && !playing) seedPreview();
  renderDirty=true;
}
function switchToCanvas() {
  const old=$('fireworks'),fresh=old.cloneNode(); old.replaceWith(fresh);
  renderer=createRenderer(fresh,true); bindSky(); renderer.resize(width,height,dpr);
  updateStatus();
}
function updateStatus() {
  $('engine-status').textContent=`${renderer?.name||'RENDERER'} / ${engine?.name||'ENGINE'}`.toUpperCase();
}
function bindSky() {
  const sky=$('fireworks');
  sky.addEventListener('webglcontextlost',e=>{e.preventDefault(); switchToCanvas();});
  sky.addEventListener('pointerdown',e=>{
    if(!playing||paused||ending||!engine) return;
    const rect=sky.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.height,y=1-(e.clientY-rect.top)/rect.height;
    engine.burst(Math.floor(Math.random()*4),x,y,Math.floor(Math.random()*5),1.05);
    wakeControls();
  });
}
function seedPreview() {
  if(!engine) return;
  engine.reset(1742); engine.resize(aspect);
  // Pre-roll a small composition so the first frame already contains a sky show.
  if(aspect<.9) {
    engine.burst(1,aspect*.69,.84,1,.55);
    for(let i=0;i<6;i++) engine.step(.05);
    engine.burst(0,aspect*.27,.93,0,.35);
    previewTime=0; nextPreview=2.1; previewIndex=0; return;
  }
  engine.burst(1,aspect*.74,.66,1,.98);
  for(let i=0;i<8;i++) engine.step(.05);
  engine.burst(3,aspect*.89,.43,2,.68);
  for(let i=0;i<4;i++) engine.step(.05);
  engine.burst(0,aspect*.57,.84,0,.58);
  previewTime=0; nextPreview=2.1; previewIndex=0;
}
async function init() {
  const bundledReady=loadBundledShow();
  renderer=createRenderer($('fireworks')); bindSky();
  try { engine=await loadWasmEngine(); }
  catch(e) { console.warn('Using JavaScript engine',e); engine=new FallbackEngine(); }
  resize();
  if(playing) resetShow(); else seedPreview();
  updateStatus();
  new ResizeObserver(resize).observe(root);
  requestAnimationFrame(frame);
  await bundledReady;
}
function frame(now) {
  const elapsed=lastFrame?(now-lastFrame)/1000:1/60;
  const dt=Math.min(.06,elapsed); lastFrame=now;
  if(!engine) return;
  if(!paused) {
    if(!playing) {
      previewTime+=dt;
      if(previewTime>=nextPreview) {
        const points=[[.75,.69,1,1],[.91,.48,3,2],[.60,.81,0,0],[.82,.76,2,1],[.68,.53,1,3]];
        const [x,y,type,palette]=points[previewIndex++%points.length];
        engine.spawn(type,aspect*x,y,palette,1.12); nextPreview=previewTime+1.8;
      }
      engine.step(dt);
    } else {
      if((!track||silentAutoplay)&&!ending) {
        clock+=elapsed;
        const length=silentAutoplay?(Number.isFinite(media.duration)?media.duration:293):60;
        if(clock>=length) finishPlayback();
      }
      if(ending) {
        endClock+=dt;
        if(endClock>2.5) {
          paused=true; ended=true; wakeControls();
          $('pause').textContent='▶'; $('pause').setAttribute('aria-label','Replay');
          $('mode-label').textContent='SHOW COMPLETE';
        }
      }
      const t=track&&!silentAutoplay?(Number.isFinite(media.currentTime)?media.currentTime:0):clock;
      const duration=track?(Number.isFinite(media.duration)?media.duration:293):60;
      if(!ending) {
        const features=track?tracker.update(audio.read(),t,dt):null;
        const event=eventConfig();
        // Silent mode is an authored 60-second demonstration.
        if(!track && event.triggerTime===null && event.enabled) event.triggerTime=42;
        const result=score.update(t,features,event,duration,aspect);
        for(const q of result.cues) engine.spawn(q.type,q.x,q.y,q.palette,q.power);
        $('new-year').classList.toggle('visible',result.showTitle);
      } else $('new-year').classList.remove('visible');
      engine.step(dt); updateTimeline(t,duration);
    }
    renderer.draw(engine.vertices(),engine.count(),dt); renderDirty=false;
  } else if(renderDirty) {
    renderer.draw(engine.vertices(),engine.count(),dt); renderDirty=false;
  }
  if(playing && !paused && now-lastIdle>3200 && !root.classList.contains('idle') && !root.querySelector(':focus-visible')) root.classList.add('idle');
  // Lower quality after sustained slow frames, with a long recovery window.
  if(elapsed>0) frameAverage+=(elapsed*1000-frameAverage)*.025;
  qualityClock+=Math.min(elapsed,.25);
  if(frameAverage<19) recoveryClock+=Math.min(elapsed,.25); else recoveryClock=0;
  if(qualityClock>2.5) {
    if(frameAverage>26 && quality>-1) { quality--; recoveryClock=0; resize(); }
    else if(recoveryClock>25 && quality<2) { quality++; recoveryClock=0; resize(); }
    qualityClock=0;
  }
  requestAnimationFrame(frame);
}
function wakeControls() { lastIdle=performance.now(); root.classList.remove('idle'); }
function format(t) { t=Math.max(0,Math.floor(t||0)); return `${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`; }
function updateTimeline(t,duration) {
  if(Number.isFinite(duration) && duration>0) {
    $('seek').max=duration; $('seek').value=Math.min(t,duration);
  }
  $('time').textContent=format(t);
  const i=lyricIndex(lyrics,t);
  if(i!==lastLyric) {
    lastLyric=i;
    $('lyric-current').textContent=i>=0?lyrics[i].text:'';
    $('lyric-next').textContent=lyrics[i+1]?.text||'';
    $('lyric-current').animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:400});
  }
  $('lyrics').classList.toggle('visible',lyricEnabled && i>=0 && !!lyrics[i]?.text);
}
function resetShow() {
  engine.reset(9871); engine.resize(aspect); tracker.reset(); score.reset();
  clock=0; endClock=0; ending=false; ended=false; lastLyric=-2;
  $('new-year').classList.remove('visible'); lastFrame=0; renderDirty=true;
}
async function begin(replay=false) {
  if(!engine||analyzing) return;
  if(replay && awaitingSound) { await enableSound(); return; }
  if(replay||!playing) { resetShow(); if(track) media.currentTime=0; }
  if(!playing) {
    playing=true; root.classList.add('playing'); $('mode-label').textContent=track?'SOUND REACTIVE':'SILENT DEMO';
  }
  if(!replay && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(()=>{ownedFullscreen=true;}).catch(()=>{});
  }
  paused=false; wakeControls(); $('pause').textContent='Ⅱ'; $('pause').setAttribute('aria-label','Pause');
  $('mode-label').textContent=track?'SOUND REACTIVE':'SILENT DEMO';
  if(track) {
    try {
      media.muted=false;
      await media.play(); audio.prepare().catch(()=>{});
    } catch(e) {
      console.warn('Audible playback requires activation',e);
      await startMutedShow();
    }
  }
}
async function togglePause() {
  if(ended) { await begin(true); return; }
  if(paused) {
    paused=false; ending=false; lastFrame=0;
    if(track && !silentAutoplay) {
      try { await Promise.all([audio.prepare(),media.play()]); }
      catch { paused=true; }
    }
  } else {
    paused=true; if(track && !silentAutoplay) media.pause();
  }
  $('pause').textContent=paused?'▶':'Ⅱ'; $('pause').setAttribute('aria-label',paused?'Resume':'Pause'); wakeControls();
}
function finishPlayback() { ending=true; endClock=0; wakeControls(); }
async function exitShow() {
  if(track) media.pause();
  media.muted=false; silentAutoplay=false; awaitingSound=false;
  root.classList.remove('needs-sound'); $('sound-on').hidden=true;
  playing=false; paused=false; ending=false; ended=false;
  root.classList.remove('playing','idle'); $('mode-label').textContent='LIVE PREVIEW';
  $('new-year').classList.remove('visible'); seedPreview(); lastFrame=0;
  if(ownedFullscreen && document.fullscreenElement) await document.exitFullscreen().catch(()=>{});
  ownedFullscreen=false;
}
$('music-file').addEventListener('change',async e=>{
  const file=e.target.files[0]; if(!file) return;
  const id=++analysisId; track=file; suggested=null; analyzing=true;
  audio.setFile(file); $('music-name').textContent=file.name;
  $('start').disabled=true; $('setup-message').textContent='Analyzing your track locally…';
  try {
    const result=await analyzeTrack(file); if(id!==analysisId) return;
    suggested=result;
    $('setup-message').textContent=result!==null?`Suggested finale at ${result.toFixed(1)}s. Adjust in Show settings.`:'Track ready. Set a finale time in Show settings.';
  } catch {
    if(id!==analysisId) return;
    $('setup-message').textContent='Track analysis unavailable. Set a finale time in Show settings.';
  } finally {
    if(id===analysisId) { analyzing=false; $('start').disabled=false; }
  }
});
$('lyrics-file').addEventListener('change',async e=>{
  const file=e.target.files[0]; if(!file) return;
  try {
    const parsed=parseLyrics(await file.text(),file.name);
    if(!parsed.length) throw Error('No timed lines found');
    lyrics=parsed; $('lyrics-name').textContent=file.name;
    $('setup-message').textContent=`${parsed.length} timed lines loaded.`;
  } catch(e) { $('setup-message').textContent=`Could not read lyrics: ${e.message}`; }
});
$('start').addEventListener('click',()=>begin());
$('sound-on').addEventListener('click',enableSound);
$('pause').addEventListener('click',togglePause);
$('replay').addEventListener('click',()=>{ if(track) media.pause(); begin(true); });
$('exit').addEventListener('click',exitShow);
$('volume').addEventListener('input',e=>audio.setVolume(Number(e.target.value)));
$('seek').addEventListener('input',e=>{
  const t=Number(e.target.value);
  if(track && !silentAutoplay && Number.isFinite(media.duration)) media.currentTime=t; else clock=t;
  ending=false; ended=false; endClock=0; score.reset(); tracker.reset(); engine.reset(9871); engine.resize(aspect);
  lastLyric=-2; updateTimeline(t,track?media.duration:60); renderDirty=true; wakeControls();
});
$('toggle-lyrics').addEventListener('click',()=>{
  lyricEnabled=!lyricEnabled; $('toggle-lyrics').setAttribute('aria-pressed',String(lyricEnabled));
  $('lyrics').classList.toggle('visible',lyricEnabled&&lastLyric>=0&&!!lyrics[lastLyric]?.text); wakeControls();
});
$('fullscreen').addEventListener('click',async()=>{
  try {
    if(document.fullscreenElement) { await document.exitFullscreen(); ownedFullscreen=false; }
    else { await document.documentElement.requestFullscreen(); ownedFullscreen=true; }
  } catch { /* Fullscreen is optional on some mobile browsers. */ }
  wakeControls();
});
media.addEventListener('ended',()=>{ if(playing) finishPlayback(); });
media.addEventListener('error',()=>{
  if(track?.bundled && playing) {
    silentAutoplay=true; clock=0; awaitingSound=false;
    root.classList.remove('needs-sound'); $('sound-on').hidden=true;
    $('mode-label').textContent='AUDIO UNAVAILABLE';
  } else if(track) {
    $('setup-message').textContent='This audio file could not be played. Choose an MP3, WAV or M4A file.';
    if(playing) exitShow();
  }
});
root.addEventListener('pointermove',wakeControls);
root.addEventListener('pointerdown',()=>{
  wakeControls();
  if(track && !media.muted && !silentAutoplay && !media.paused) audio.prepare().catch(()=>{});
});
root.addEventListener('focusin',wakeControls);
document.addEventListener('keydown',e=>{
  if(track && !media.muted && !silentAutoplay && !media.paused) audio.prepare().catch(()=>{});
  if(playing && e.code==='Space' && !['INPUT','BUTTON','SUMMARY'].includes(document.activeElement?.tagName)) {
    e.preventDefault(); togglePause();
  }
  wakeControls();
});
// Media playback continues when the tab is in the background. The show
// follows the media clock when the page becomes visible again.
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) wakeControls(); });
init().catch(e=>{console.error(e);$('setup-message').textContent='Unable to initialize the graphics engine.';});
