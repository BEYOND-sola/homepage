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
uniform sampler2D atmosphere;
uniform bool inCloud;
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

// Pixel coordinates on the view plane are projected through a pinhole. Use
// one focal length in both axes, even when a portrait crop is very narrow.
mat2 turn(float angle) {
  float s=sin(angle), c=cos(angle);
  return mat2(c,s,-s,c);
}
float ease(float x) {
  x=saturate(x);
  return x*x*x*(x*(x*6.-15.)+10.);
}
vec2 viewRay(vec4 rect,int id,float lens,float pitch,float bank,vec2 center) {
  float drift=clock*.135+float(id)*1.65;
  float scale=1.019+.014*sin(drift);
  vec2 focus=vec2(.68+.1*cos(.83*drift),.47+.11*sin(.78*drift));
  vec2 film=(focus+(screen-focus)/scale)*rect.zw+rect.xy;
  vec3 ray=vec3(turn(bank)*((film-center)*aspect)/lens,1.36);
  ray.yz=turn(-pitch)*ray.yz;
  return center+ray.xy*1.36/(aspect*max(.5,ray.z));
}
vec3 stars(vec2 v) {
  float n=noiseAt(v*362.);
  float speck=max(n-.857,.0);
  float band=mist(vec2(v.x*1.7,(v.y+.36*v.x)*4.6));
  return vec3(.008,.016,.036)+vec3(.047,.073,.104)*sq(band)
         +vec3(.57,.77,1.)*sq(speck)*48.;
}
vec3 mountains(sampler2D frame,vec2 uv,vec3 sky) {
  vec3 rock=textureLod(frame,uv,0.).rgb;
  // Above the source frame continue the same celestial sphere to the zenith.
  vec2 moon=(uv-vec2(1.10283,-.34239))*aspect/1.01898;
  float rim=abs(length(moon)-1.);
  vec3 extension=sky+vec3(.24,.52,.78)*exp2(-rim*74.);
  if(length(moon)<1.) extension+=vec3(.024,.064,.101);
  rock=mix(extension,rock,smoothstep(-.005,.083,uv.y));
  return glacial(rock,uv,0.);
}

// Extend the orbital panorama around the planet. Surface, airglow and the
// station use the same centre of rotation; there is no cut between them.
const vec2 earthCenter=vec2(1.09929,3.70606);
const float earthRadius=3.21067;
vec3 limb(vec2 coord,vec3 space,vec2 sun) {
  vec2 disk=(coord-earthCenter)*aspect/earthRadius;
  float edge=(1.-length(disk))*earthRadius;
  vec3 light=vec3(1.,.572,.29);
  float scatter=haze((coord-sun)*aspect,.29);
  vec3 result=space;
  if(edge>0.) {
    vec3 normal=surfaceNormal(disk);
    vec2 atlas=longitudeLatitude(normal,.67-clock*.00086);
    vec2 cloudsUV=atlas+vec2(.0003,.001);
    float cover=textureLod(clouds,atlas,.16).r;
    float relief=cover-textureLod(clouds,cloudsUV,.58).r;
    vec3 coast=textureLod(earth,atlas,.45).rgb;
    float diffuse=smoothstep(-.13,.725,normal.z);
    vec3 sea=vec3(.061,.17,.285)+coast*vec3(.39,.33,.29);
    vec3 white=vec3(.59,.72,.83)+light*scatter*.42;
    vec3 world=mix(sea,white,clamp(cover+relief*.57,.0,1.)*mapped);
    world*=.97-.53*diffuse;
    result=mix(result,world,smoothstep(.0,.006,edge));
  }
  result+=vec3(.15,.42,.96)*exp2(-abs(edge)*44.)*.73;
  result+=vec3(.43,.66,.91)*exp2(-abs(edge)*234.);
  result+=light*scatter*(.14+.43*exp2(-abs(edge)*14.));
  return result;
}
vec3 solar(vec2 delta) {
  return vec3(1.,.52,.23)*(.24*haze(delta,.145)+.18*haze(delta*vec2(.2,9.),.061))
       +vec3(1.,.79,.53)*(.57*haze(delta,.046)+.86*haze(delta,.016));
}
vec3 launch(float p) {
  float rise=ease(p/.59);
  float roll=sin(3.14159265*rise);
  float track=1.-ease((p-.375)/.625);
  vec2 ground=viewRay(rectA,0,1.+.41*rise,-.38*rise,-.052*roll,vec2(.64,.49));
  ground.x-=rise*.155+.27*ease((p-.224)/.375);
  vec2 orbit=viewRay(rectB,1,1.+.10*track,0.,0.,vec2(.62,.65));
  float angle=-.362*track;
  vec2 planet=earthCenter+turn(angle)*((orbit-earthCenter)*aspect)/aspect;
  vec3 sky=stars((orbit-vec2(.0,.69))*aspect+vec2(-.42*track,-.27*rise));
  vec3 low=mountains(outgoing,ground,sky);
  float day=ease((p-.19)/.382);
  // The distant peaks fall behind a bank of high-altitude haze. Its leading
  // edge follows the curved horizon as we gain altitude.
  float sunAngle=angle*.54*(1.-smoothstep(.305,.59,p));
  vec2 sun=earthCenter+turn(sunAngle)*((vec2(.61443,.64262)-earthCenter)*aspect)/aspect;
  vec3 high=limb(planet,sky,sun);
  vec2 glow=(planet-sun)*aspect;
  float sunTravel=ease((p-.49)/.145);
  high+=solar(glow)*(1.-sunTravel);
  float stripe=length((planet-earthCenter)*aspect)-earthRadius;
  float skyway=day*(1.-day)*4.;
  float wave=mist(planet*vec2(4.,12.)+vec2(.23*clock,-.08*clock));
  float spread=exp2(-abs(stripe)*6.)*(.42+.67*wave);
  float through=smoothstep(.0,1.,day+skyway*(-stripe*.32+.23*(wave-.5)));
  // The far disk must be occluded by the nearer horizon, not ghost through it.
  float edge=length((ground-vec2(1.10283,-.34239))*aspect)-1.01898;
  float disk=(1.-smoothstep(-.03,.08,edge))*(1.-smoothstep(.34,.425,ground.y));
  float occlusion=(1.-smoothstep(-.018,.012,stripe))*smoothstep(.228,.318,p);
  through=mix(through,max(occlusion,smoothstep(.445,.595,p)),disk);
  vec3 world=mix(low,high,through);
  world+=skyway*spread*vec3(.29,.46,.62);
  // We enter the station's field from the open side of the ring.
  if(p>.45) {
    vec3 station=orbital(textureLod(incoming,planet,0.).rgb,planet,0.);
    float gate=smoothstep(.418,.519,planet.x)*(1.-smoothstep(.924,1.,planet.y));
    float land=smoothstep(.45,.63,p);
    float overlay=mix(gate,1.,ease((p-.74)/.26))*land;
    world=mix(world,station,overlay);
  }
  return world;
}
vec3 reentry(float p) {
  // Bank beneath the truss and follow the tangent into the weather layer.
  float dive=ease(p/.64);
  vec2 approach=viewRay(rectA,1,exp2(2.65*dive),.10*dive,-.15*dive,vec2(.488,.728));
  vec3 orbit=orbital(textureLod(outgoing,approach,0.).rgb,approach,0.);
  float descend=1.-ease((p-.428)/.572);
  vec2 canyon=viewRay(rectB,2,1.+.81*descend,-.138*descend,.037*descend,vec2(.68,.515));
  vec3 valley=desert(textureLod(incoming,canyon,0.).rgb,canyon);
  // Extinction hides both landscapes inside the cloud deck. Only scattered
  // light survives in the gap; the two horizons never overlap.
  float layer=mist(approach*vec2(13.,22.)+vec2(.09*clock,.06*clock));
  float depth=p+.055*(layer-.5)+.084*(screen.y-.5);
  vec3 dustLight=mix(vec3(.39,.565,.73),vec3(.89,.375,.133),smoothstep(.40,.66,p));
  vec3 result=mix(orbit,dustLight,smoothstep(.295,.50,depth));
  return mix(result,valley,smoothstep(.502,.733,depth));
}
vec3 crossing(float p) {
  // Follow the same wind across the ridge as ochre grit turns to snow.
  float drift=ease(p);
  vec2 ridge=viewRay(rectA,2,1.+.57*drift,-.074*drift,.042*drift,vec2(.62,.55));
  vec2 ice=viewRay(rectB,0,1.+.24*(1.-drift),.055*(1.-drift),-.031*(1.-drift),vec2(.715,.46));
  ridge.x-=.19*drift;
  ice.x+=.043*(1.-drift);
  vec3 warm=desert(textureLod(outgoing,ridge,0.).rgb,ridge);
  vec3 cold=mountains(incoming,ice,stars(ice*aspect));
  float plume=mist(ice*vec2(13.,4.)+vec2(p*6.5,.18*clock));
  float depth=p+(.5-screen.x)*.39+(plume-.5)*.14;
  vec3 fog=mix(vec3(.72,.278,.086),vec3(.193,.326,.465),smoothstep(.317,.667,p));
  float exposure=exp2(-sq((depth-.49)/.164));
  fog*=.42+.68*plume;
  vec2 sunPath=mix(vec2(.76,.19),vec2(.756,.412),ease((p-.18)/.55));
  vec2 light=(screen-sunPath)*vec2(2.*rectA.z/rectA.w,1.);
  fog+=gold*.66*haze(light,.23);
  vec3 path=mix(mix(warm,fog,smoothstep(.342,.492,depth)),cold,smoothstep(.50,.674,depth));
  return path+.12*gold*exposure*plume*haze(light*vec2(.26,8.),.082);
}
void main() {
  vec3 result;
  if(shots.x==shots.y) {
    vec2 uv=viewRay(rectA,shots.x,1.,0.,0.,vec2(.5));
    vec3 base=textureLod(outgoing,uv,0.).rgb;
    if(shots.x==0) result=mountains(outgoing,uv,stars(uv*aspect));
    else if(shots.x==1) result=orbital(base,uv,0.);
    else result=desert(base,uv);
  } else if(shots.x==0) result=launch(phase);
  else if(shots.x==1) result=reentry(phase);
  else result=crossing(phase);
  if(inCloud) {
    vec4 cloud=texture(atmosphere,vec2(screen.x,1.-screen.y));
    result=result*(1.-cloud.a)+cloud.rgb;
  }
  // A soft shoulder on the highlights avoids hard white clipping.
  vec3 excess=max(vec3(0.),result-.83);
  color=vec4(min(result,vec3(.83))+.17*(1.-exp(-excess/.17)),1.);
}`

// Additive, depth-dependent ice crystals, stars and wind-driven dust.
export const grainVertex = `#version 300 es
precision highp float;
uniform vec4 wind;
uniform vec2 travel;
out vec4 tint;
float random(float seed) { return fract(43758.5453*sin(seed)); }
void main() {
  float i=float(gl_VertexID)+.1;
  // Each field has an independent velocity. Only its opacity changes at a
  // boundary, so grains don't accelerate with the number of completed loops.
  int group=gl_VertexID%3;
  float t=wind.x, orbit=group==1?1.:0., dust=group==2?1.:0.;
  float weight=group==0?1.-wind.y-wind.z:group==1?wind.y:wind.z;
  float depth=random(i*23.35);
  vec2 pos=vec2(random(i*3.37),random(i*6.78));
  vec2 flow=mix(vec2(.009,-.026),vec2(-.093,.009),dust)*(1.-orbit);
  float u=travel.y;
  float speed=sin(3.14159265*u);
  vec2 motion=travel.x<.5?vec2(.1,-1.8):travel.x<1.5?vec2(.13,1.6):vec2(1.91,-.19);
  pos=fract(pos+t*flow*(.13+depth*depth)+motion*depth*speed*speed
      +.003*vec2(sin(i+t),cos(i+t*.46))*(1.-orbit));
  float pulse=.52+.48*sin(t*(.65+depth)+i);
  float alpha=(.11+.47*depth)*pulse;
  alpha*=mix(.36+.64*(1.-pos.y),smoothstep(.3,.7,pos.y),orbit);
  alpha*=mix(1.,smoothstep(.12,.55,1.-pos.y),dust);
  tint=vec4(mix(vec3(.64,.82,1.),vec3(1.,.49,.16),dust),alpha*weight*(1.-.76*speed));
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
