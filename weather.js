import { orbitMatte } from './lighting.js?v=return2'

// Particles use the flight clock so a bookmark restores the same gust,
// including the motion blur and depth of field at the front of the lens.
const billboard = `
precision highp float;
uniform vec2 viewport;
uniform float seconds, visibility;
out vec2 uv;
out vec4 tint;
const vec2 corners[6]=vec2[6](vec2(-1,-1),vec2(1,-1),vec2(-1,1),
                              vec2(-1,1),vec2(1,-1),vec2(1,1));
float hash(float x) {
  vec3 p=fract(vec3(x)*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
void project(vec2 center,vec2 axis,vec2 offset) {
  vec2 delta=mat2(axis,vec2(-axis.y,axis.x))*offset;
  gl_Position=vec4((center+delta)*vec2(viewport.y/viewport.x,1.)*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}
`

const squallVertex = `#version 300 es
${billboard}
uniform bool sand;
uniform float lift;
out float blur;
void main() {
  float i=float(gl_InstanceID)+2.;
  float r=hash(i), size=hash(i+7.52), phase=6.283*hash(i+3.47);
  // Most particles are distant. A few pass through the focal plane.
  float depth=r*r*r;
  float aspect=viewport.x/viewport.y;
  float t=seconds;
  float curl=1.56*t+phase;
  float gust=.96*t+.4*sin(phase);
  float velocity=(sand?.22:.11)+(sand?1.24:.86)*depth;
  velocity*=.67+.54*size;
  float distance=velocity*(t+.28*sin(gust)+.047*sin(curl));
  float speed=velocity*(1.+.269*cos(gust)+.073*cos(curl));
  float fall=(sand?-.034:.48)*velocity*(.52+hash(i+52.));
  float swirl=velocity*(sand?.049:.088);
  vec2 span=vec2(aspect,1.)+.14;
  vec2 base=vec2(hash(i+13.91),hash(i+88.71))*span;
  vec2 center=mod(base+vec2(-distance,fall*t+swirl*sin(curl)+lift*depth),span)-.07;
  vec2 motion=vec2(-speed,fall+1.56*swirl*cos(curl));
  float gustFront=.5+.5*sin(6.4*center.x+4.7*center.y+t*2.3);
  float sparkle=.5+.5*cos(phase*5.+(2.+size*3.)*t);
  float focus=smoothstep(.69,1.,depth)*size;
  float diameter=mix(.00052,.0031,depth)*(.43+.88*size)*(sand?.94:1.);
  float width=max(1.18/viewport.y,diameter)+.007*focus*focus;
  float trail=length(motion)*mix(.006,.019,size);
  float brightness=(.29+.55*sparkle)*(.58+.42*gustFront);
  float alpha=min(1.,diameter/width)*brightness*visibility;
  vec3 ice=mix(vec3(.53,.74,.95),vec3(1.18,1.16,1.05),sparkle*size);
  vec3 grit=mix(vec3(.26,.077,.015),vec3(1.4,.78,.25),size);
  if(sand) {
    alpha*=.29+1.07*smoothstep(.18,.78,center.y);
    grit+=vec3(.69,.46,.18)*exp(-abs(center.y-.64)*30.)*smoothstep(.41,.84,center.x/aspect);
  }
  tint=vec4(sand?grit:ice,alpha);
  uv=corners[gl_VertexID];
  blur=focus;
  project(center,normalize(motion),uv*vec2(trail*.57+width,width));
}`

const squallFragment = `#version 300 es
precision mediump float;
in vec2 uv;
in vec4 tint;
in float blur;
out vec4 color;
void main() {
  float d=uv.y*uv.y+uv.x*uv.x;
  float opacity=exp2(-d*(2.8+blur))*(1.-smoothstep(.42,1.,d));
  color=vec4(tint.rgb,tint.a*opacity);
}`

// Each pass has a fresh radiant, burn time and tail length. Draw a broad
// glow around a subpixel core and leave a wake as the head burns out.
const meteorVertex = `#version 300 es
${billboard}
out float width,trailLength;
void main() {
  float i=float(gl_InstanceID);
  float aspect=viewport.x/viewport.y;
  float age=seconds/(4.7+hash(i+1.)*3.9)+hash(i+33.25);
  float seed=i*81.27+floor(age)*.317;
  float size=hash(seed+8.2);
  float f=fract(age)*mix(5.6,3.1,size);
  float light=smoothstep(0.,.19,f)*(1.-smoothstep(.61,1.,f));
  vec2 dir=normalize(vec2(-1.,.36+.28*hash(seed+5.)));
  float distance=(.22+.53*size)*min(aspect,1.);
  vec2 midpoint=vec2(aspect*(.14+.73*hash(seed+3.)),.11+.27*hash(seed+7.));
  vec2 head=midpoint+dir*(f-.5)*distance;
  float tail=distance*(.28+.19*size)*smoothstep(0.,.36,f);
  vec2 corner=corners[gl_VertexID];
  uv=vec2(mix(-.04,tail+.04,corner.x*.5+.5),corner.y*.04);
  float intensity=(.24+size*size*1.44)*light*visibility;
  tint=vec4(mix(vec3(.53,.76,1.),vec3(1.,.73,.42),hash(seed+29.)),intensity);
  width=max(.65/viewport.y,.00044+.00084*size);
  if(light==0.) {gl_Position=vec4(-2.,-2.,0.,1.);return;}
  trailLength=max(.01,tail);
  project(head,-dir,uv);
}`
const meteorFragment = `#version 300 es
precision highp float;
in vec2 uv;
in vec4 tint;
in float width,trailLength;
uniform sampler2D negative;
${orbitMatte}
uniform vec2 viewport;
uniform vec4 gate;
uniform float exposureMix;
out vec4 color;
void main() {
  float trail=1.-smoothstep(.0,trailLength,uv.x);
  float d=abs(uv.y)/width;
  float spine=exp2(-d*d*1.3)*trail;
  float glow=exp2(-d*.53)*trail*.41;
  float head=length(vec2(uv.x*.59,uv.y))/width;
  float flare=exp2(-head*.32)*(1.-smoothstep(.023,.04,length(uv)));
  float line=(spine+glow)*smoothstep(-width,width,uv.x);
  vec3 light=tint.rgb*(line+.69*flare)+vec3(1.,.96,.9)*exp2(-head*head*.24)*1.94;
  float visible=1.;
  if(exposureMix>0.) {
    vec2 p=gl_FragCoord.xy/viewport;
    p=gate.xy+vec2(p.x,1.-p.y)*gate.zw;
    if(all(greaterThanEqual(p,vec2(0.)))&&all(lessThanEqual(p,vec2(1.))))
      visible-=matteAt(p).r*exposureMix;
  }
  color=vec4(light*tint.a*visible,1.);
}`

function smooth(from, to, p) {
  const x = Math.min(1, Math.max(0, (p - from) / (to - from)))
  return x * x * (3 - 2 * x)
}

export function weatherAt(a, b, p) {
  const snow = a === 0 ? 1 - smooth(0.05, 0.37, p) : a === 2 ? smooth(0.48, 0.82, p) : 0
  const dust = a === 2 ? 1 - smooth(0.24, 0.56, p) : a === 1 ? smooth(0.68, 0.95, p) : 0
  const orbit = a === 1 ? 1 - smooth(0.05, 0.26, p) : b === 1 ? smooth(0.54, 0.8, p) : 0
  const lift = a === 0 ? smooth(0, 0.55, p) : a === 1 ? -smooth(1, 0.53, p) : 0
  return { snow, dust, orbit, lift }
}

export function createWeather(gl, program) {
  const wind = program(squallVertex, squallFragment)
  const shower = program(meteorVertex, meteorFragment)
  return function drawWeather({ snow, dust, orbit, lift }, time, insert) {
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
    function field(pass, amount, count, sand) {
      if (amount <= 0) return
      const u = pass.uniforms
      gl.useProgram(pass.result)
      gl.uniform2f(u.viewport, w, h)
      gl.uniform1f(u.seconds, time)
      gl.uniform1f(u.visibility, amount)
      if (pass === wind) {
        gl.uniform1i(u.sand, sand ? 1 : 0)
        gl.uniform1f(u.lift, lift)
      }
      if (pass === shower) {
        gl.uniform1i(u.negative, 7)
        gl.uniform1f(u.exposureMix, insert?.blend ?? 0)
        if (insert) gl.uniform4fv(u.gate, insert.rect)
      }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
    }
    gl.enable(gl.BLEND)
    if (orbit > 0) {
      gl.blendFunc(gl.ONE, gl.ONE)
      field(shower, orbit, 16)
    } else {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      const area = Math.min(2.4, w / h)
      field(wind, snow, Math.ceil(1520 * area), false)
      field(wind, dust, Math.ceil(1880 * area), true)
    }
    gl.disable(gl.BLEND)
  }
}
