import { navigatorModel } from './navigator.js?v=alloy'

// All passes use the same pose, including the navigation lights. X goes
// right, Y down the screen, Z points toward the camera.
const pose = `
precision highp float;
layout(location=0) in vec3 position;
uniform vec2 sector;
uniform vec2 attitude;
uniform vec4 framing;
uniform vec3 eye,sun;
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
  float w=eye.z-p.z;
  return vec4(framing.xy*w+(p.xy-eye.xy)*framing.zw,w-.025,w);
}
vec3 lightView(vec3 p) {
  vec3 right=normalize(cross(sun,vec3(0.,0.,1.)));
  vec3 up=cross(right,sun);
  p-=orient(vec3(0.,0.,-1.235));
  return vec3(dot(right,p),dot(up,p),-dot(sun,p))/2.02;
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
out vec3 world, local, n, shadowCoord, axis;
flat out int surface;
void main() {
  world=orient(position);
  n=orient(normal);
  local=position;
  axis=abs(normal);
  surface=int(material);
  shadowCoord=.5+.5*lightView(world);
  gl_Position=project(world);
}`

const hullFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow shadows;
uniform vec3 eye, sun;
in vec3 world,local,n,shadowCoord,axis;
uniform vec4 flares;
flat in int surface;
out vec4 color;

// Base reflectance and roughness in linear light. From left to right
// graphite, gunmetal, titanium, white thermal coating, oxide, multilayer
// insulation, photovoltaic glass, cabin windows, thruster.
const vec4 finish[9]=vec4[9](
 vec4(.047,.062,.086,.48),vec4(.231,.262,.31,.365),vec4(.55,.57,.623,.296),
 vec4(.805,.788,.762,.462),vec4(.57,.061,.025,.387),vec4(.89,.46,.142,.342),
 vec4(.009,.026,.068,.22),vec4(1.,.64,.3,.23),vec4(.21,.72,1.,.2)
);
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float visibility(float cosine) {
  vec3 s=shadowCoord;
  s.z-=max(.00032,.00165*(1.-cosine));
  vec2 stepUV=vec2(.62)/vec2(textureSize(shadows,0));
  return .25*(texture(shadows,s+vec3(stepUV,0.))+texture(shadows,s-vec3(stepUV,0.))+
         texture(shadows,s+vec3(stepUV.x,-stepUV.y,0.))+texture(shadows,s-vec3(stepUV.x,-stepUV.y,0.)));
}
float ggx(float cosH,float a2){
  float f=cosH*cosH*(a2-1.)+1.;
  return a2/(3.141593*f*f);
}
float smith(float c,float k){
  return c/(c*(1.-k)+k);
}
vec3 fresnel(float cosI,vec3 f0) {
  return f0+(1.-f0)*pow(1.-cosI,5.);
}
void main() {
  vec3 V=normalize(eye-world);
  vec3 N=normalize(n);
  vec3 H=normalize(V+sun);
  float nv=clamp(dot(N,V),.001,1.);
  float nl=max(dot(N,sun),0.);
  float nh=clamp(dot(N,H),0.,1.);
  float vh=clamp(dot(V,H),0.,1.);
  vec3 albedo=finish[surface].rgb;
  float rough=finish[surface].w;
  float metal=surface==5?.91:(surface<=2?.845:.19);

  // Panel seams, scuffing and brush direction are attached to the local
  // metal. Filter fine scratches out once they are smaller than a pixel.
  vec2 uv=axis.z>.707?local.xy:(axis.x>axis.y?local.yz:local.xz);
  if(local.z<-.35 && axis.z<.707)uv=vec2(atan(local.y,local.x)*max(.012,length(local.xy)),local.z);
  vec2 panels=uv*vec2(52.,39.);
  vec2 footprint=fwidth(panels);
  float detail=1.-smoothstep(.25,.88,max(footprint.x,footprint.y));
  vec2 border=abs(fract(panels)-.5);
  float seam=smoothstep(.476,.5,max(border.x,border.y));
  float rivet=1.-smoothstep(.03,.072,length(border-vec2(.401,.416)));
  float wear=hash(floor(panels));
  float brush=hash(floor(uv*vec2(1487.,226.)))-.5;
  float micro=1.-smoothstep(.26,1.2,footprint.x*28.);
  albedo*=.93+detail*(.205*(wear-.46)-.55*seam-.52*rivet)+.24*micro*brush;
  rough+=.098*detail*(wear-.42-.48*rivet)+.153*micro*brush;
  if(surface==5)rough+=.13*detail*(hash(floor(uv*370.))-.49);
  if(surface==6 && length(local.xy)>.34 && length(local.xy)<.7){
    vec2 grid=vec2(atan(local.y,local.x)*30.55775,length(local.xy)*85.);
    vec2 line=abs(fract(grid)-.5);
    float trace=smoothstep(.455,.49,max(line.x,line.y))*(1.-smoothstep(.2,.88,length(fwidth(grid))));
    albedo*=.58+.77*hash(floor(grid));
    albedo+=vec3(.077,.112,.132)*trace;
    metal=.52;
  }

  float a=rough*rough;
  float k=(rough+1.)*(rough+1.)*.125;
  vec3 f0=mix(vec3(.043),albedo,metal);
  vec3 F=fresnel(vh,f0);
  vec3 spec=F*ggx(nh,a*a)*smith(nv,k)*smith(nl,k)/max(.002,4.*nv*nl);
  vec3 diffuse=albedo*(1.-metal)*(1.-F)/3.141593;
  float exposed=nl>0.?visibility(nl):0.;
  vec3 direct=vec3(1.,.731,.492)*7.1*nl*exposed*(diffuse+spec);
  // Soft sky irradiance, a blue planetary horizon in the reflection
  // lobe and a warmer bounce from the illuminated pressure hull.
  vec3 R=reflect(-V,N);
  vec3 blue=vec3(.24,.52,1.);
  vec3 warm=vec3(1.,.549,.292);
  vec3 planet=normalize(vec3(.32,.89,.38));
  float sky=max(0.,dot(N,planet));
  float bounce=max(0.,dot(N,normalize(vec3(.61,-.51,.58))));
  vec3 indirect=albedo*(vec3(.007,.013,.027)+blue*(.069*sky)+vec3(.214,.27,.38)*.238*bounce);
  float horizon=dot(R,planet);
  vec3 reflection=blue*(.014+.22*smoothstep(.52,.98,horizon));
  reflection+=vec3(.69,.86,1.)*.47*exp2(-abs(horizon-.78)*22.);
  reflection+=warm*(.048+.184*exposed)*pow(max(0.,dot(R,-planet)),5.);
  float silhouette=pow(1.-nv,3.);
  if(surface==6){
    direct*=vec3(.17,.38,.83);
    // A broad, curved reflection along the concentric photovoltaic panels.
    vec2 radial=normalize(world.xy);
    float band=pow(max(0.,dot(radial,normalize(-sun.xy))),6.);
    reflection+=vec3(.37,.64,.99)*band*(.42+.58*exposed);
  }
  vec3 linear=direct+indirect+reflection*fresnel(nv,f0)*(.89-.49*rough);
  linear+=warm*(.011+.24*silhouette)*exposed*nl;
  linear+=blue*silhouette*.021;
  // Lens scatter on the lit side of thin trusses, in screen space.
  vec2 delta=(gl_FragCoord.xy*flares.xy-flares.zw)*vec2(flares.y/flares.x,1.);
  float corona=exp2(-dot(delta,delta)*162.);
  linear+=warm*corona*(.025+.2*nl*exposed+.047*silhouette);
  if(surface==7) linear=vec3(2.64,1.51,.674);
  if(surface==8) linear=vec3(.29,.69,1.52);
  // Filmic response, applied after adding reflected radiance.
  vec3 c=linear*(2.51*linear+.03)/(linear*(2.43*linear+.59)+.14);
  color=vec4(pow(clamp(c,0.,1.),vec3(.454545)),1.);
}`

const lampsVertex = `#version 300 es
${pose}
layout(location=1) in float kind;
uniform float seconds, scale;
out vec3 emission;
void main() {
  vec3 p=orient(position);
  gl_Position=project(p);
  gl_Position.z-=.00002;
  float pulse=fract(seconds*.48+float(gl_InstanceID)*.17);
  float flash=pow(max(0.,1.-abs(pulse-.5)*5.),2.);
  float size=kind>1.5?.31:kind>.5?.044:.083;
  gl_PointSize=clamp(scale*size/max(.01,gl_Position.w),2.,128.);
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

export function createStation(gl, program) {
  const depth = program(shadowVertex, shadowFragment)
  const hull = program(hullVertex, hullFragment)
  const lights = program(lampsVertex, lampsFragment)
  const geometry = navigatorModel().map((part) => upload(gl, part))
  const resolution = gl.canvas.clientWidth < 800 ? 1536 : 2048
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

  return function station({ tilt, bank, spin, eye, focusX, focusY, focal, sun }, t) {
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight
    function render(pass) {
      const u = pass.uniforms
      gl.useProgram(pass.result)
      gl.uniform2f(u.attitude, tilt, bank)
      if (pass !== lights) gl.uniform3f(u.sun, -0.759, -0.572, 0.311)
      if (pass !== depth) {
        gl.uniform3fv(u.eye, eye)
        gl.uniform4f(u.framing, focusX * 2 - 1, 1 - focusY * 2, (2 * focal * h) / w, -2 * focal)
      }
      if (pass === hull) {
        gl.uniform1i(u.shadows, 6)
        gl.uniform4f(u.flares, 1 / w, 1 / h, sun[0], 1 - sun[1])
      }
      if (pass === lights) {
        gl.uniform1f(u.seconds, t)
        gl.uniform1f(u.scale, focal * h)
      }
      for (const part of geometry) {
        gl.uniform2f(u.sector, (2 * Math.PI) / part.count, spin * part.spin)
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
