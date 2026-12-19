export const filmVertex = `#version 300 es
out vec2 screen;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  screen = vec2(p.x,1.-p.y);
  gl_Position = vec4(p*2.-1.,0.,1.);
}`

export const filmFragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 color;
uniform sampler2D outgoing, incoming, earth, clouds, turbulence;
uniform ivec2 shots;
uniform float clock, phase, mapped;
uniform vec4 rectA, rectB;

// All points refer to the 2:1 film plates, with the origin at the top left.
const vec2 aspect = vec2(2.,1.);
const vec3 gold = vec3(1.,.54,.245);
float saturate(float x) { return clamp(x,0.,1.); }
float luminance(vec3 rgb) { return dot(rgb,vec3(.2126,.7152,.0722)); }
float sq(float x) { return x*x; }
float haze(vec2 v, float size) {
  return exp2(-dot(v,v)/(size*size));
}
float noiseAt(vec2 p) {
  return textureLod(turbulence, p/256., 0.).r;
}
float mist(vec2 p) {
  return .53*noiseAt(p)+.28*noiseAt(p*2.14+2.3)+.14*noiseAt(p*4.6)+.05*noiseAt(p*9.3);
}
float beacon(vec2 uv,vec2 anchor,float offset) {
  vec2 r=(uv-anchor)*aspect;
  float strobe=exp2(-sq((fract(clock*.36+offset)-.5)*10.));
  return (.12+.88*strobe)*(.84*haze(r,.003)+.22*haze(r,.012));
}

// Sample a rotating globe at the orthographic ray/sphere intersection.
// The second shell sits above the terrain and advects at its own speed.
vec2 longitudeLatitude(vec3 n,float turns) {
  n.xy=mat2(.91748,-.39778,.39778,.91748)*n.xy;
  return vec2(atan(n.x,n.z)*.15915494+.5+turns,.5-asin(clamp(n.y,-1.,1.))*.31830989);
}
vec3 surfaceNormal(vec2 disk) {
  return vec3(disk.x,-disk.y,sqrt(max(0.,1.-dot(disk,disk))));
}
vec3 glacial(vec3 plate,vec2 uv,float blur) {
  vec2 sun=(uv-vec2(.74972,.41037))*aspect;
  vec2 disk=(uv-vec2(1.10283,-.34239))*aspect/1.01898;
  float inside=1.-length(disk);
  float rim=smoothstep(.003,.028,inside)*(1.-smoothstep(.30,.428,uv.y));
  float dawn=.5+.5*sin(clock*.24-.6);
  float strength=.83+.30*dawn;
  vec3 base=plate;
  if(rim>0. && mapped>0.) {
    vec3 n=surfaceNormal(disk);
    vec3 sunDir=normalize(vec3(-.66,-.72,-.60+.23*dawn));
    float incidence=dot(n,sunDir);
    float day=smoothstep(-.14,.43,incidence);
    float spec=pow(max(0.,dot(n,normalize(sunDir+vec3(0.,0.,1.)))),42.);
    vec2 terrainUV=longitudeLatitude(n,.208-clock*.00215);
    vec2 weatherUV=longitudeLatitude(surfaceNormal(disk/1.007),.211-clock*.00257);
    vec3 terrain=textureLod(earth,terrainUV,.35+blur).rgb;
    float water=smoothstep(.0,.13,terrain.b-terrain.r);
    float vapour=textureLod(clouds,weatherUV,.15+blur).r;
    float shadow=textureLod(clouds,weatherUV+vec2(-.0018,.0022),.9+blur).r;
    vec3 ocean=mix(terrain*vec3(.54,.60,.67),vec3(.025,.098,.173),water*.72);
    vec3 globe=ocean*(.21+.77*day)*(1.-.42*shadow);
    globe+=vec3(.57,.48,.38)*spec*water*.39*strength;
    vec3 cloudLight=mix(vec3(.048,.074,.13),vec3(.57,.62,.72),day);
    globe=mix(globe,cloudLight,clamp(vapour*.9,0.,.95));
    float limb=pow(1.-n.z,3.);
    globe+=vec3(.14,.36,.64)*limb+vec3(.016,.036,.067)*(.48+.52*day);
    globe+=vec3(.35,.19,.082)*haze(sun,.175)*strength;
    base=mix(plate,globe,rim*mapped);
  }
  // Preserve the photographic ice and rock occlusion. Warm slopes catch
  // the rising sun, but the night side remains blue.
  float ice=smoothstep(.43,.64,uv.y)*smoothstep(.08,.45,luminance(plate));
  base+=ice*gold*(.12*dawn-.06)*haze(sun,.68);
  base+=vec3(.17,.43,.87)*exp2(-abs(inside)*104.)*(1.-smoothstep(.27,.414,uv.y))*(.18+.23*dawn);
  vec2 ray=sun/max(.004,length(sun));
  float shaft=mist(vec2(ray.x*16.+clock*.14,ray.y*10.));
  float streak=exp2(-abs(sun.y-sun.x*.046)*96.)*haze(sun,.35);
  base+=gold*(haze(sun,.154)*(.06+.265*shaft)+.125*streak)*strength;
  base+=vec3(1.,.72,.47)*.26*haze(sun,.042)*strength;
  base+=gold*(beacon(uv,vec2(.40417,.62007),0.)+beacon(uv,vec2(.64374,.55017),.22));
  return base;
}

vec3 orbital(vec3 base, vec2 uv, float blur) {
  vec2 sun=(uv-vec2(.61443,.64262))*aspect;
  vec2 disk=(uv-vec2(1.09929,3.70606))*aspect/3.21067;
  float altitude=1.-length(disk);
  // Only illuminate the unobstructed hemisphere below the truss.
  float windowMask=1.-smoothstep(.762,.802,uv.x);
  windowMask*=1.-smoothstep(.60,.67,uv.x)*(1.-smoothstep(.68,.75,uv.y-.66*(uv.x-.64)));
  windowMask*=1.-smoothstep(.89,.99,uv.y+(.93*max(0.,uv.x-.65)));
  float influence=windowMask*smoothstep(.004,.036,altitude);
  if(influence>0. && mapped>0.) {
    vec3 normal=surfaceNormal(disk);
    vec2 coord=longitudeLatitude(normal,.67-clock*.00086);
    float deck=textureLod(clouds,coord,.0+blur).r;
    float relief=deck-textureLod(clouds,coord+vec2(-.0009,-.001),.35+blur).r;
    float sunrise=exp2(-sq((uv.x-.595+.38*(uv.y-.65))/.143));
    vec3 sea=vec3(.044,.133,.232)+vec3(.45,.21,.082)*sunrise;
    vec3 light=mix(vec3(.44,.59,.78),vec3(1.,.77,.57),sunrise);
    vec3 liveClouds=mix(sea,light,saturate(deck*.96+relief*.5));
    base=mix(base,liveClouds,.69*mapped*influence);
  }
  float exposure=.5+.5*sin(clock*.32);
  float metal=smoothstep(.015,.34,base.r-base.b);
  float sweep=haze((uv-vec2(.73+.15*sin(clock*.22),.35))*vec2(1.,.22),.089);
  base+=metal*gold*(.23*sweep-.045);
  base+=vec3(.17,.39,.84)*exp2(-abs(altitude)*380.)*windowMask*(.28+.38*exposure);
  float diffraction=exp2(-abs(sun.y)*120.)*haze(sun,.31);
  base+=vec3(1.,.54,.21)*(haze(sun,.125)*.32+.22*diffraction)*(.55+.94*exposure);
  base+=vec3(1.,.24,.07)*(beacon(uv,vec2(.64149,.04735),0.)
    +beacon(uv,vec2(.73055,.24464),.28)+beacon(uv,vec2(.6522,.36077),.57));
  return base;
}

vec3 desert(vec3 base,vec2 uv) {
  vec2 light=(uv-vec2(.74859,.13416))*aspect;
  float wind=clock*.38;
  float glow=smoothstep(.04,.5,luminance(base));
  float spread=light.x/max(.07,light.y+.08);
  float shafts=mist(vec2(spread*6.+.31*wind,light.y*1.2+wind*.18));
  float rays=haze(light*vec2(1.,.68),.43)*smoothstep(.0,.19,light.y);
  float cloudShade=mist(uv*vec2(12.,5.)+vec2(.39*wind,-.09*wind));
  base*=1.+glow*(.43*(cloudShade-.52)+.68*rays*(shafts-.5));
  base+=gold*rays*glow*pow(shafts,2.)*.43;
  // Two drifting layers of sediment in the valley and close to the lens.
  float nearDust=mist(uv*vec2(21.,24.)+vec2(wind*1.7,.24*wind));
  float farDust=mist(uv*vec2(13.,16.)+vec2(.72*wind,.15*wind));
  float valley=haze((uv-vec2(.75,.579))*vec2(.34,1.),.111);
  float dust=valley*farDust*farDust*glow+.75*sq(nearDust)*smoothstep(.64,.81,uv.y);
  base=mix(base,vec3(.97,.47,.17),.48*dust*smoothstep(.23,.76,uv.x));
  vec2 lamps=(uv-vec2(.807,.631))*aspect;
  float forward=smoothstep(-.016,.045,lamps.x);
  float beam=exp2(-sq((lamps.y+.028*lamps.x)/(.016+.16*abs(lamps.x))));
  base+=vec3(1.,.64,.27)*(.24*haze(lamps*vec2(.48,1.),.033)
    +forward*beam*(.16+.46*nearDust)*haze(lamps,.208));
  base+=gold*beacon(uv,vec2(.89346,.13303),.1);
  return base;
}

vec2 lightCenter(int id,vec4 rect) {
  vec2 point=id==0 ? vec2(.74972,.41037) : (id==1 ? vec2(.61443,.64262) : vec2(.74859,.13416));
  return clamp((point-rect.xy)/rect.zw,vec2(.14,.1),vec2(.90,.76));
}
vec3 photograph(sampler2D source,int id,vec4 rect,float movement,float blur) {
  float drift=clock*.135+float(id)*1.65;
  float scale=1.019+.014*sin(drift)+.093*abs(movement);
  vec2 focus=vec2(.68+.1*cos(.83*drift),.47+.11*sin(.78*drift));
  vec2 view=focus+(screen-focus)/scale;
  view.x+=movement*.017;
  vec2 uv=view*rect.zw+rect.xy;
  vec3 plate=texture(source,uv,blur).rgb;
  vec3 lit;
  if(id==0) lit=glacial(plate,uv,blur);
  else if(id==1) lit=orbital(plate,uv,blur);
  else lit=desert(plate,uv);
  // Keep the brightest details diffuse while pulling focus across the cut.
  lit=mix(lit,plate,smoothstep(1.,4.,blur)*.81);
  if(rect.y<0.) lit=mix(vec3(.027,.051,.094),lit,smoothstep(0.,.1,uv.y));
  return lit;
}
void main() {
  // Quintic acceleration drives the dolly, with a shorter exposure
  // dissolve inside it. Both position and velocity match at the edit.
  float p=phase*phase*phase*(phase*(phase*6.-15.)+10.);
  float focusLoss=4.*p*(1.-p);
  float direction=shots.y==(shots.x+1)%3 ? 1. : -1.;
  float defocus=sq(focusLoss)*4.35;
  vec3 result=photograph(outgoing,shots.x,rectA,direction*p,defocus*(.75+.5*p));
  if(shots.x!=shots.y) {
    vec3 next=photograph(incoming,shots.y,rectB,direction*(p-1.),defocus*(1.25-.5*p));
    float lightBias=(luminance(next)-luminance(result))*.11;
    float pan=direction*(screen.x-.5)*.31;
    float blend=smoothstep(.09,.91,p+focusLoss*(pan+lightBias));
    result=sqrt(mix(result*result,next*next,blend));
    vec2 center=mix(lightCenter(shots.x,rectA),lightCenter(shots.y,rectB),smoothstep(.07,.93,p));
    vec2 flare=(screen-center)*vec2(rectA.z*2./rectA.w,1.);
    float veil=.29*haze(flare,.385)+.28*haze(flare,.134)
              +.135*exp2(-abs(flare.y)*28.)*haze(flare,.61);
    result+=vec3(1.,.72,.52)*veil*sq(focusLoss);
  }
  // A soft shoulder on the highlights avoids hard white clipping.
  vec3 excess=max(vec3(0.),result-.83);
  color=vec4(min(result,vec3(.83))+.17*(1.-exp(-excess/.17)),1.);
}`

// Additive, depth-dependent ice crystals, stars and wind-driven dust.
export const grainVertex = `#version 300 es
precision highp float;
uniform vec4 wind;
out vec4 tint;
float random(float seed) { return fract(43758.5453*sin(seed)); }
void main() {
  float i=float(gl_VertexID)+.1;
  float t=wind.x, orbit=wind.y, dust=wind.z;
  float depth=random(i*23.35);
  vec2 pos=vec2(random(i*3.37),random(i*6.78));
  vec2 flow=mix(vec2(.009,-.026),vec2(-.093,.009),dust)*(1.-orbit);
  pos=fract(pos+t*flow*(.13+depth*depth)+.003*vec2(sin(i+t),cos(i+t*.46))*(1.-orbit));
  float pulse=.52+.48*sin(t*(.65+depth)+i);
  float alpha=(.11+.47*depth)*pulse;
  alpha*=mix(.36+.64*(1.-pos.y),smoothstep(.3,.7,pos.y),orbit);
  alpha*=mix(1.,smoothstep(.12,.55,1.-pos.y),dust);
  tint=vec4(mix(vec3(.64,.82,1.),vec3(1.,.49,.16),dust),alpha);
  gl_PointSize=wind.w*(1.35+pow(depth,4.)*mix(3.1,1.5,orbit));
  gl_Position=vec4(pos*2.-1.,0.,1.);
}`

export const grainFragment = `#version 300 es
precision mediump float;
in vec4 tint;
out vec4 color;
void main() {
  color=vec4(tint.rgb,tint.a*(1.-smoothstep(.02,.5,length(gl_PointCoord-.5))));
}`
