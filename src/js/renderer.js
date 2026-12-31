const STRIDE = 10;
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 ends;
layout(location=1) in vec2 style;
layout(location=2) in vec3 color;
uniform float aspect;
out vec2 local;
out vec4 tint;
flat out float span;
void main() {
  vec2 a=ends.zw, b=ends.xy, delta=b-a;
  float len=length(delta), radius=max(style.x*.72, .00035);
  vec2 dir=len>.00001 ? delta/len : vec2(1.,0.);
  vec2 normal=vec2(-dir.y,dir.x);
  float u=(gl_VertexID==1 || gl_VertexID==3) ? len+radius*6. : -radius*6.;
  float v=gl_VertexID>=2 ? radius*6. : -radius*6.;
  vec2 pos=a+dir*u+normal*v;
  gl_Position=vec4(pos.x/aspect*2.-1.,pos.y*2.-1.,0.,1.);
  local=vec2(u,v)/radius; span=len/radius;
  tint=vec4(color,style.y);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 local;
in vec4 tint;
flat in float span;
out vec4 outColor;
void main() {
  float d=length(vec2(max(max(-local.x,local.x-span),0.),local.y));
  float light=exp(-d*d*1.8)*1.7+exp(-d*1.05)*.62+exp(-d*.42)*.10;
  float a=light*tint.a;
  outColor=vec4(tint.rgb*a,a);
}`;
const screenVertex = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=p; gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const screenFragment = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec2 pixel;
uniform float decay;
uniform int composite;
in vec2 uv;
out vec4 outColor;
void main() {
  vec4 c=texture(image,uv);
  if(composite==0) { outColor=c*decay; return; }
  vec3 bloom=(texture(image,uv+pixel*3.).rgb+texture(image,uv-pixel*3.).rgb+
    texture(image,uv+vec2(pixel.x,-pixel.y)*3.).rgb+
    texture(image,uv+vec2(-pixel.x,pixel.y)*3.).rgb)*.075;
  vec3 rgb=1.-exp(-(c.rgb+bloom)*1.25);
  float alpha=clamp(max(max(rgb.r,rgb.g),rgb.b)*1.3,0.,1.);
  outColor=vec4(rgb/max(alpha,.001),alpha);
}`;
function program(gl, vs, fs) {
  const compile=(type,src)=>{
    const shader=gl.createShader(type); gl.shaderSource(shader,src); gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const v=compile(gl.VERTEX_SHADER,vs), f=compile(gl.FRAGMENT_SHADER,fs);
  const p=gl.createProgram(); gl.attachShader(p,v); gl.attachShader(p,f); gl.linkProgram(p);
  gl.deleteShader(v); gl.deleteShader(f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
class GLRenderer {
  constructor(canvas, gl) {
    this.canvas=canvas; this.gl=gl; this.name='WebGL 2'; this.targets=[];
    this.p=program(gl,vertex,fragment); this.screen=program(gl,screenVertex,screenFragment);
    this.vao=gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,24000*STRIDE*4,gl.DYNAMIC_DRAW);
    for(const [loc,n,offset] of [[0,4,0],[1,2,16],[2,3,24]]) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,n,gl.FLOAT,false,40,offset);
      gl.vertexAttribDivisor(loc,1);
    }
    this.screenVao=gl.createVertexArray();
    this.aspectLoc=gl.getUniformLocation(this.p,'aspect');
    this.pixelLoc=gl.getUniformLocation(this.screen,'pixel');
    this.decayLoc=gl.getUniformLocation(this.screen,'decay');
    this.modeLoc=gl.getUniformLocation(this.screen,'composite');
  }
  resize(w,h,dpr) {
    const gl=this.gl;
    this.canvas.width=Math.max(1,Math.round(w*dpr)); this.canvas.height=Math.max(1,Math.round(h*dpr));
    this.aspect=w/h;
    for(const t of this.targets) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); }
    this.targets=[]; this.index=0;
    for(let i=0;i<2;i++) {
      const tex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,this.canvas.width,this.canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      const fbo=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Framebuffer unavailable');
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); this.targets.push({tex,fbo});
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  screenPass(tex, mode, decay) {
    const gl=this.gl; gl.useProgram(this.screen); gl.bindVertexArray(this.screenVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.uniform2f(this.pixelLoc,1/this.canvas.width,1/this.canvas.height);
    gl.uniform1f(this.decayLoc,decay); gl.uniform1i(this.modeLoc,mode);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  draw(data,count,dt) {
    const gl=this.gl, dest=this.targets[1-this.index], src=this.targets[this.index];
    gl.viewport(0,0,this.canvas.width,this.canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER,dest.fbo); gl.disable(gl.BLEND);
    this.screenPass(src.tex,0,Math.exp(-dt/.085));
    if(count) {
      gl.useProgram(this.p); gl.uniform1f(this.aspectLoc,this.aspect);
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,count*STRIDE));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count); gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); this.screenPass(dest.tex,1,1);
    this.index=1-this.index;
  }
}
class CanvasRenderer {
  constructor(canvas) { this.canvas=canvas; this.ctx=canvas.getContext('2d'); this.name='Canvas 2D'; }
  resize(w,h,dpr) {
    this.canvas.width=Math.round(w*dpr); this.canvas.height=Math.round(h*dpr);
    this.h=this.canvas.height; this.aspect=w/h;
  }
  draw(data,count,dt) {
    const c=this.ctx, h=this.h;
    c.globalCompositeOperation='destination-out'; c.fillStyle=`rgba(0,0,0,${1-Math.exp(-dt/.085)})`;
    c.fillRect(0,0,this.canvas.width,h); c.globalCompositeOperation='lighter';
    for(let i=0;i<count;i++) {
      const k=i*STRIDE, x=data[k]*h, y=(1-data[k+1])*h, px=data[k+2]*h, py=(1-data[k+3])*h;
      const r=Math.max(1,data[k+4]*h*.7), a=data[k+5];
      const rgb=[6,7,8].map(j=>Math.round(data[k+j]*255)).join(',');
      c.strokeStyle=`rgba(${rgb},${a*.25})`; c.lineWidth=r*4; c.lineCap='round';
      c.beginPath(); c.moveTo(px,py); c.lineTo(x,y); c.stroke();
      c.strokeStyle=`rgba(${rgb},${a*.8})`; c.lineWidth=r;
      c.beginPath(); c.moveTo(px,py); c.lineTo(x,y); c.stroke();
    }
    c.globalCompositeOperation='source-over';
  }
}
export function createRenderer(canvas, forceCanvas=false) {
  if(!forceCanvas) {
    const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
    if(gl) {
      try { return new GLRenderer(canvas,gl); }
      catch(e) { console.warn('WebGL initialization failed',e); }
    }
  }
  // A canvas that has acquired a GL context cannot acquire a 2D context.
  if(!canvas.getContext('2d')) {
    const replacement=canvas.cloneNode(); canvas.replaceWith(replacement); canvas=replacement;
  }
  return new CanvasRenderer(canvas);
}
