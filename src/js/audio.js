// All playback and analysis use the locally selected media element.
export class AudioController {
  constructor(element) { this.element=element; this.context=null; this.url=null; this.volume=.75; }
  setFile(file) {
    this.element.pause();
    if(this.url) URL.revokeObjectURL(this.url);
    this.url=URL.createObjectURL(file); this.element.src=this.url; this.element.load();
  }
  setUrl(url) {
    this.element.pause();
    if(this.url) URL.revokeObjectURL(this.url);
    this.url=null; this.element.src=url; this.element.load();
  }
  async prepare() {
    if(!this.context) {
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass) throw Error('Web Audio is unavailable');
      this.context=new AudioContextClass();
    }
    if(this.context.state==='suspended') await this.context.resume();
    // Leave native playback connected until the context can actually run.
    if(!this.source && this.context.state==='running') {
      this.element.volume=1;
      this.source=this.context.createMediaElementSource(this.element);
      this.analyser=this.context.createAnalyser(); this.analyser.fftSize=2048;
      this.analyser.smoothingTimeConstant=.65;
      this.gain=this.context.createGain(); this.gain.gain.value=this.volume;
      this.source.connect(this.analyser); this.analyser.connect(this.gain); this.gain.connect(this.context.destination);
      this.frequency=new Uint8Array(this.analyser.frequencyBinCount);
      this.wave=new Float32Array(this.analyser.fftSize);
    }
  }
  setVolume(v) {
    this.volume=v;
    if(this.gain) this.gain.gain.value=v;
    else this.element.volume=v;
  }
  read() {
    if(!this.analyser || this.element.paused) return null;
    this.analyser.getByteFrequencyData(this.frequency); this.analyser.getFloatTimeDomainData(this.wave);
    const binHz=this.context.sampleRate/this.analyser.fftSize;
    const band=(low,high)=>{
      const start=Math.max(1,Math.floor(low/binHz)),end=Math.min(this.frequency.length,Math.ceil(high/binHz));
      let sum=0; for(let i=start;i<end;i++) sum+=(this.frequency[i]/255)**2;
      return Math.sqrt(sum/Math.max(1,end-start));
    };
    let sq=0; for(const x of this.wave) sq+=x*x;
    return {bass:band(35,180),mid:band(180,2000),treble:band(2000,12000),rms:Math.sqrt(sq/this.wave.length),spectrum:this.frequency};
  }
}
export class FeatureTracker {
  constructor() { this.reset(); }
  reset() {
    this.previous=null; this.history=[]; this.lastSample=-Infinity; this.lastBeat=-Infinity;
    this.energy=0; this.slow=0; this.bass=0; this.mid=0; this.treble=0;
  }
  update(raw,time,dt) {
    if(!raw) return null;
    const smooth=1-Math.exp(-Math.min(dt,.1)*7);
    this.bass+=(raw.bass-this.bass)*smooth; this.mid+=(raw.mid-this.mid)*smooth;
    this.treble+=(raw.treble-this.treble)*smooth;
    const energy=Math.min(1,raw.rms*3.5);
    this.energy+=(energy-this.energy)*smooth;
    this.slow+=(this.energy-this.slow)*(1-Math.exp(-Math.min(dt,.1)/2.5));
    let beat=false;
    if(time-this.lastSample>=.045) {
      let flux=0, bins=0;
      if(this.previous) for(let i=2;i<Math.min(180,raw.spectrum.length);i++) {
        flux+=Math.max(0,raw.spectrum[i]-this.previous[i])/255; bins++;
      }
      flux/=Math.max(1,bins);
      const mean=this.history.reduce((a,b)=>a+b,0)/Math.max(1,this.history.length);
      const variance=this.history.reduce((a,b)=>a+(b-mean)**2,0)/Math.max(1,this.history.length);
      if(this.history.length>=8 && flux>Math.max(.012,mean+1.6*Math.sqrt(variance)) && time-this.lastBeat>.28 && energy>.035) {
        beat=true; this.lastBeat=time;
      }
      this.history.push(flux); if(this.history.length>32) this.history.shift();
      this.previous=Uint8Array.from(raw.spectrum); this.lastSample=time;
    }
    const state=this.slow>.50?'climax':this.slow>.31?'rising':this.energy>this.slow+.07?'build-up':'calm';
    return {beat,state,energy:this.energy,bass:this.bass,mid:this.mid,treble:this.treble};
  }
}
// Analyze the supplied recording to suggest a sustained energetic moment near its end.
// The user can override the suggestion in Show settings or in experience.json.
export function suggestClimax(buffer) {
  const duration=buffer.duration;
  if(duration<12) return null;
  const rate=buffer.sampleRate, window=.25, n=Math.ceil(duration/window), energy=new Float64Array(n);
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for(let w=0;w<n;w++) {
    const end=Math.min(buffer.length,Math.floor((w+1)*window*rate));
    let sum=0,count=0;
    for(let i=Math.floor(w*window*rate);i<end;i+=16) {
      let sample=0; for(const channel of channels) sample+=channel[i];
      sample/=channels.length; sum+=sample*sample; count++;
    }
    energy[w]=Math.sqrt(sum/Math.max(1,count));
  }
  const start=Math.floor(n*.62),end=Math.max(start+1,n-32),span=16;
  let best=-1,at=null;
  for(let i=start;i<end;i++) {
    let score=0; for(let j=0;j<span && i+j<n;j++) score+=energy[i+j]/span;
    if(score>best) { best=score; at=i*window; }
  }
  return best>.001?Math.round(at*10)/10:null;
}
export async function analyzeTrack(file) {
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!Offline) return null;
  const decoder=new Offline(1,1,44100);
  return suggestClimax(await decoder.decodeAudioData(await file.arrayBuffer()));
}
