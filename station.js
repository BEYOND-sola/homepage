import { navigatorModel } from './navigator.js'

// All passes use the same pose, including the navigation lights. X goes
// right, Y down the screen, Z points toward the camera.
const pose = `
precision highp float;
layout(location=0) in vec3 position;
uniform vec2 sector;
uniform vec2 attitude;
uniform vec4 framing;
const vec3 sun=vec3(-.676,.673,-.300);
mat2 rot(float a) {
  float s=sin(a), c=cos(a);
  return mat2(c,s,-s,c);
}
vec3 orient(vec3 p) {
  p.xy=rot(sector.x*float(gl_InstanceID)+sector.y)*p.xy;
  p.xz=rot(-attitude.x)*p.xz;
  p.xy=rot(attitude.y)*p.xy;
  return p;
}
vec4 project(vec3 p) {
  float w=1.-p.z*.206;
  return vec4(framing.xy*w+p.xy*framing.zw,-p.z*.44,w);
}
vec3 lightView(vec3 p) {
  vec3 right=normalize(cross(sun,vec3(0.,0.,1.)));
  vec3 up=cross(right,sun);
  return vec3(dot(right,p),dot(up,p),-dot(sun,p))/1.41;
}
`
const shadowVertex = `#version 300 es
${pose}
void main() {
  gl_Position=vec4(lightView(orient(position)),1.);
}`
const shadowFragment = `#version 300 es
precision mediump float;
void main() {}`

const hullVertex = `#version 300 es
${pose}
layout(location=1) in vec3 normal;
layout(location=2) in float material;
out vec3 world, local, n, shadowCoord;
flat out int surface;
void main() {
  world=orient(position);
  n=orient(normal);
  local=position;
  surface=int(material);
  shadowCoord=.5+.5*lightView(world);
  gl_Position=project(world);
}`

const hullFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow shadows;
uniform sampler2D atmosphere;
uniform vec2 pixel;
uniform bool inCloud;
in vec3 world,local,n,shadowCoord;
flat in int surface;
out vec4 color;

const vec3 finish[9]=vec3[9](
  vec3(.064,.082,.101),vec3(.18,.21,.245),vec3(.52,.53,.55),vec3(.91,.885,.822),
  vec3(.77,.081,.027),vec3(.73,.34,.10),vec3(.027,.061,.096),vec3(1.,.64,.3),vec3(.21,.72,1.)
);
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float occlusion(float cosine) {
  vec3 s=shadowCoord;
  s.z-=max(.00065,.0026*(1.-cosine));
  vec2 stepUV=vec2(.72)/vec2(textureSize(shadows,0));
  return .25*(texture(shadows,s+vec3(stepUV,0.))+texture(shadows,s-vec3(stepUV,0.))+
         texture(shadows,s+vec3(stepUV.x,-stepUV.y,0.))+texture(shadows,s-vec3(stepUV.x,-stepUV.y,0.)));
}
void main() {
  vec3 view=normalize(vec3(0.,0.,4.85)-world);
  vec3 normal=normalize(n);
  vec3 sun=vec3(-.676,.673,-.30);
  float direct=max(dot(normal,sun),0.);
  float exposed=occlusion(direct);
  float edge=pow(1.-clamp(dot(normal,view),0.,1.),3.);
  float glint=pow(max(dot(normal,normalize(view+sun)),0.),36.);
  vec3 albedo=finish[surface];

  // Panel lines and small differences in the ceramic thermal blankets
  // stay attached to each module as it rotates.
  vec2 panels=vec2(local.y+local.x*.43,local.z+local.x*.66)*vec2(47.,58.);
  vec2 border=abs(fract(panels)-.5);
  float seam=smoothstep(.412,.497,max(border.x,border.y));
  float wear=hash(floor(panels));
  float detail=1.-smoothstep(.53,1.64,max(fwidth(panels.x),fwidth(panels.y)));
  albedo*=.94+(.31*(wear-.51)-.28*seam)*detail;
  float planet=max(0.,dot(normal,normalize(vec3(.27,.78,.59))));
  float bounce=max(0.,dot(normal,normalize(vec3(-.21,-.56,.68))));
  vec3 warm=vec3(1.,.56,.259);
  vec3 sky=vec3(.44,.61,.84);
  vec3 fill=vec3(.058,.083,.121)+sky*(.52*planet+.26*bounce);
  vec3 linear=albedo*(fill+warm*(2.1*direct*exposed));
  linear+=warm*(1.6*glint+.30*edge)*exposed*direct;
  linear+=sky*(.066+.15*planet)*edge;
  linear+=vec3(.31,.49,.89)*pow(planet,13.)*.22;
  float glare=exp2(-3.9*dot(world.xy-vec2(-.49,.72),world.xy-vec2(-.49,.72)));
  linear+=warm*(.19+.51*edge+albedo*.44)*glare;
  linear+=vec3(.13,.27,.53)*smoothstep(1.04,1.31,local.z)*(.41+planet);
  if(surface==7) linear=vec3(1.67,.87,.42);
  if(surface==8) {
    float r=length(local.xy);
    float bore=r>.11 ? length(local.xy-vec2(.206,0.))/.064 : r/.094;
    float core=exp2(-bore*bore*6.);
    float rings=pow(.5+.5*cos(bore*22.),3.);
    linear=vec3(.068,.35,.97)*(.45+.58*rings)+vec3(.96,1.19,1.47)*core;
  }
  vec3 rgb=min(linear,vec3(.76))+.24*(1.-exp(-max(vec3(0.),linear-.76)/.24));
  if(inCloud) {
    vec4 fog=texture(atmosphere,gl_FragCoord.xy*pixel);
    rgb=rgb*(1.-fog.a)+fog.rgb;
  }
  color=vec4(rgb,1.);
}`

const lampsVertex = `#version 300 es
${pose}
layout(location=1) in float kind;
uniform float seconds, scale;
out vec3 emission;
void main() {
  vec3 p=orient(position);
  gl_Position=project(p);
  gl_Position.z-=.006;
  float pulse=fract(seconds*.48+float(gl_InstanceID)*.17);
  float flash=pow(max(0.,1.-abs(pulse-.5)*5.),2.);
  float size=kind>1.5?.58:kind>.5?.108:.174;
  gl_PointSize=max(3.,scale*size/gl_Position.w);
  emission=kind>1.5?vec3(.18,.41,.91)*(.86+.12*sin(seconds*2.4)):
    kind>.5?vec3(1.,.67,.32)*.83:vec3(1.,.108,.025)*(.48+2.1*flash);
}`

const lampsFragment = `#version 300 es
precision mediump float;
in vec3 emission;
out vec4 color;
void main() {
  vec2 p=gl_PointCoord-.5;
  float r=length(p);
  float flare=exp2(-abs(p.y)*95.-abs(p.x)*8.);
  float halo=.65*exp2(-r*12.)+exp2(-r*r*861.)+.4*flare;
  color=vec4(emission*halo*(1.-smoothstep(.34,.5,r)),1.);
}`

function upload(gl, { count, spin, vertices, indices, lights }) {
  function buffer(target, data) {
    gl.bindBuffer(target, gl.createBuffer())
    gl.bufferData(target, data, gl.STATIC_DRAW)
  }
  function array(data, dimensions) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    buffer(gl.ARRAY_BUFFER, data)
    const stride = dimensions.reduce((a, b) => a + b) * 4
    let offset = 0
    dimensions.forEach((size, location) => {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset)
      offset += 4 * size
    })
    return vao
  }
  const mesh = array(vertices, [3, 3, 1])
  buffer(gl.ELEMENT_ARRAY_BUFFER, indices)
  const markers = lights.length ? array(lights, [3, 1]) : null
  gl.bindVertexArray(null)
  return { count, spin, mesh, markers, faces: indices.length, lamps: lights.length / 4 }
}

function ease(x) {
  x = Math.max(0, Math.min(1, x))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export function createStation(gl, program) {
  const depth = program(shadowVertex, shadowFragment)
  const hull = program(hullVertex, hullFragment)
  const lights = program(lampsVertex, lampsFragment)
  const geometry = navigatorModel().map((part) => upload(gl, part))
  const resolution = 1024
  const shadows = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shadows)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, resolution, resolution)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadows, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  return function station(a, b, p, t, inCloud, stacked) {
    if (a !== 1 && b !== 1) return
    const approach = a === 0 ? 1 - ease((p - 0.375) / 0.625) : 0
    const dive = a === 1 ? ease(p / 0.64) : 0
    if (approach > 0.88 || dive > 0.72) return

    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight
    // Reframe below the heading on portrait screens. The camera lifts past
    // the ring and then flies under it on the way down to the cloud deck.
    const zoom = Math.pow(2, 2.65 * dive)
    const size = stacked ? Math.min(0.193 * h, 0.358 * w) : Math.min(0.337 * h, 0.181 * w)
    const radius = size * (1 - 0.37 * approach) * zoom
    const x =
      (stacked ? 0.439 : 0.727) +
      0.008 * Math.cos(0.25 * t) +
      (0.72 + (stacked ? 0.49 * approach : 0)) * approach +
      0.74 * dive
    const y =
      (stacked ? 0.652 : 0.43) + 0.014 * Math.sin(0.29 * t) - 0.36 * approach - (1.61 + 1.73 * dive) * dive
    const tilt = 0.942 + 0.073 * Math.sin(0.216 * t) + approach * 0.48 - dive * 0.68
    const bank = 0.5 + 0.054 * Math.cos(0.232 * t) - approach * 0.46 + dive * 0.48
    function render(pass) {
      const u = pass.uniforms
      gl.useProgram(pass.result)
      gl.uniform2f(u.attitude, tilt, bank)
      if (pass !== depth) gl.uniform4f(u.framing, x * 2 - 1, 1 - y * 2, (radius * 2) / w, (-radius * 2) / h)
      if (pass === hull) {
        gl.uniform1i(u.shadows, 6)
        gl.uniform1i(u.atmosphere, 5)
        gl.uniform2f(u.pixel, 1 / w, 1 / h)
        gl.uniform1i(u.inCloud, inCloud ? 1 : 0)
      } else if (pass === lights) {
        gl.uniform1f(u.seconds, t)
        gl.uniform1f(u.scale, radius)
      }
      for (const part of geometry) {
        gl.uniform2f(u.sector, (2 * Math.PI) / part.count, 0.099 * t * part.spin + 0.12)
        if (pass === lights) {
          if (!part.lamps) continue
          gl.bindVertexArray(part.markers)
          gl.drawArraysInstanced(gl.POINTS, 0, part.lamps, part.count)
        } else {
          gl.bindVertexArray(part.mesh)
          gl.drawElementsInstanced(gl.TRIANGLES, part.faces, gl.UNSIGNED_SHORT, 0, part.count)
        }
      }
    }
    gl.enable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, resolution, resolution)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    render(depth)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.activeTexture(gl.TEXTURE6)
    gl.bindTexture(gl.TEXTURE_2D, shadows)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    render(hull)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    render(lights)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    gl.disable(gl.DEPTH_TEST)
    gl.bindVertexArray(null)
  }
}
