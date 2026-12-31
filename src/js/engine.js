const colors=[[1,.18,.12],[1,.65,.22],[.20,.49,1],[.68,.27,1],[1,.91,.71]];
const cap=24000, stride=10;
export async function loadWasmEngine() {
  const response=await fetch(new URL('../../public/wasm/engine.wasm',import.meta.url));
  if(!response.ok) throw Error('WASM unavailable');
  const compiled=await WebAssembly.compile(await response.arrayBuffer());
  let memory;
  const {default:factory}=await import('../../public/wasm/engine.mjs');
  const m=await factory({instantiateWasm(imports,receive) {
    const instance=new WebAssembly.Instance(compiled,imports);
    memory=Object.values(instance.exports).find(v=>v instanceof WebAssembly.Memory);
    receive(instance,compiled); return instance.exports;
  }});
  if(!memory) throw Error('WASM memory unavailable');
  return {
    name:'WASM', reset:m._engine_reset, resize:m._engine_resize, limit:m._engine_limit,
    spawn:m._engine_spawn, burst:m._engine_burst, step:m._engine_step,
    count:m._engine_count,
    vertices() { return new Float32Array(memory.buffer,m._engine_vertices(),m._engine_count()*stride); }
  };
}

// A bounded JavaScript implementation keeps the show available without WebAssembly.
export class FallbackEngine {
  constructor() { this.name='JS fallback'; this.pool=[]; this.active=[]; this.queue=[]; this.data=new Float32Array(cap*stride); this.max=3500; this.aspect=1; this.reset(1); }
  reset(seed) { this.pool.push(...this.active); this.active=[]; this.queue=[]; this.seed=seed||1; }
  resize(a) { this.aspect=a; }
  limit(n) { this.max=Math.min(5000,Math.max(500,n)); }
  random() { let x=this.seed|0; x^=x<<13; x^=x>>>17; x^=x<<5; this.seed=x; return (x>>>0)/4294967296; }
  add(x,y,vx,vy,life,size,c,drag,gravity,kind=0) {
    if(this.active.length>=this.max) return null;
    const p=this.pool.pop()||{};
    Object.assign(p,{x,y,vx,vy,life,size,c,drag,gravity,kind,age:0}); this.active.push(p); return p;
  }
  spawn(type,x,y,palette,power) {
    const p=this.add(Math.max(0,Math.min(this.aspect,x+(this.random()-.5)*.16)),-.035,0,0,.85+this.random()*.28,.007,colors[1],0,0,2);
    if(p) Object.assign(p,{type,tx:x,ty:y,palette,power,start:p.x});
  }
  burst(type,x,y,palette,power) {
    power=Math.max(.35,Math.min(1.65,power));
    if(type===5) {
      for(let i=0;i<5;i++) this.queue.push({type:i%3===0?1:i%2?3:0,x:Math.max(.05,Math.min(this.aspect-.05,x+(this.random()-.5)*.4)),y:Math.max(.28,Math.min(.91,y+(this.random()-.5)*.28)),palette:(palette+i%2)%5,power:power*.83,delay:i*.2});
      return;
    }
    const n=Math.floor((type===1?190:type===2?150:type===3?120:125)*power);
    for(let i=0;i<n;i++) {
      const a=2*Math.PI*i/n+(this.random()-.5)*.05;
      let speed,life,drag,g,size,c=colors[type===2?1:palette]||colors[1];
      if(type===3) { speed=(.20+.12*(i%2))*power; life=1.65; drag=.5; g=.055; size=.0042; if(i%2) c=colors[(palette+1)%5]; }
      else if(type===2) { speed=(.10+this.random()*.25)*power; life=2.5+this.random()*1.4; drag=.58; g=.16; size=.0035; }
      else if(type===1) { speed=(.19+this.random()*.23)*power; life=1.7+this.random()*.9; drag=.75; g=.105; size=.004; }
      else { const z=this.random()*2-1; speed=(.23+this.random()*.12)*Math.sqrt(1-z*z)*power; life=1.25+this.random()*.7; drag=.85; g=.075; size=.0048; }
      const vx=Math.cos(a)*speed,vy=Math.sin(a)*speed;
      if(type===1 && this.random()<.16) c=colors[4];
      this.add(x,y,vx,vy,life,size,c,drag,g,type===1?3:type===2?4:0);
      if(type===1&&i%3===0) this.add(x,y,vx*.52,vy*.52,life*.8,size*.8,colors[4],drag,g);
    }
    for(let i=0;i<22*power;i++) {
      const a=this.random()*Math.PI*2,s=this.random()*.13*power;
      this.add(x,y,Math.cos(a)*s,Math.sin(a)*s,2.1+this.random()*1.2,.0022,colors[1],.65,.15,1);
    }
  }
  step(dt) {
    dt=Math.min(.06,Math.max(0,dt)); if(!dt) return;
    for(let i=this.queue.length-1;i>=0;i--) {
      const q=this.queue[i]; q.delay-=dt;
      if(q.delay<=0) { this.queue.splice(i,1); this.burst(q.type,q.x,q.y,q.palette,q.power); }
    }
    const n=this.active.length;
    for(let i=n-1;i>=0;i--) {
      const p=this.active[i]; if(!p) continue; p.age+=dt;
      if(p.age>=p.life) {
        this.active[i]=this.active[this.active.length-1]; this.active.pop(); this.pool.push(p);
        if(p.kind===2) this.burst(p.type,p.tx,p.ty,p.palette,p.power);
        continue;
      }
      if(p.kind===2) {
        const t=p.age/p.life,ox=p.x,oy=p.y;
        p.x=p.start+(p.tx-p.start)*t+Math.sin(t*Math.PI)*.025;
        p.y=-.035+(p.ty+.035)*(1-(1-t)**2); p.vx=(p.x-ox)/dt; p.vy=(p.y-oy)/dt;
        this.add(p.x,p.y,p.vx*.1+(this.random()-.5)*.05,p.vy*.1,.35+this.random()*.3,.0032,colors[1],1.1,.11,1);
      } else {
        const drag=Math.exp(-p.drag*dt); p.vx*=drag; p.vy=(p.vy-p.gravity*dt)*drag;
        p.x+=p.vx*dt; p.y+=p.vy*dt;
      }
    }
  }
  count() { return this.active.length; }
  vertices() {
    for(let i=0;i<this.active.length;i++) {
      const p=this.active[i],k=i*stride,t=p.age/p.life,trail=p.kind===2?.14:p.kind===1?.075:p.kind===3?.095:p.kind===4?.14:.042;
      let alpha=(1-t)**(p.kind===2?.1:1.05);
      if(p.kind===1) alpha*=.65+.35*Math.sin(p.age*42+i*2.1);
      if(p.kind===3||p.kind===4) alpha*=.86+.14*Math.sin(p.age*28+i*2.1);
      this.data.set([p.x,p.y,p.x-p.vx*trail,p.y-p.vy*trail,p.size*(.65+.35*(1-t)),alpha,...p.c,0],k);
    }
    return this.data.subarray(0,this.active.length*stride);
  }
}
