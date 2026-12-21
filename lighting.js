export const filmVertex = `#version 300 es
out vec2 screen;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  screen = vec2(p.x,1.-p.y);
  gl_Position = vec4(p*2.-1.,0.,1.);
}`

// All plates have a 16:9 colour image. A full- or half-size matte
// sits below it. Derive the boundary from the decoded video width.
export const orbitMatte = `
vec3 matteAt(vec2 p) {
  vec2 size=vec2(textureSize(negative,0));
  float height=size.x*9./16.;
  vec2 span=(size.y-height)*vec2(16./9.,1.);
  vec2 texel=clamp(p*span,vec2(.5),span-.5);
  return texture(negative,(texel+vec2(0.,height))/size).rgb;
}`

export const filmFragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 color;
uniform sampler2D outgoing, incoming, earth, clouds, turbulence;
uniform sampler2D atmosphere, negative;
uniform float exposureMix;
uniform vec4 gate, sphere;
uniform vec2 sourceSun;
uniform bool inCloud;
uniform ivec2 shots;
uniform float clock, phase, mapped;
uniform vec4 rectA, rectB, globe;
uniform vec2 sunEnd;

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
// Warped, elongated noise follows the prevailing wind along the ridges.
// Far spindrift is backlit, close sheets pass in front of the traveller.
float streamers(vec2 point,float speed) {
  vec2 q=point+vec2(clock*speed,0.);
  float roll=mist(q*.42+vec2(-.17*clock,.24*clock));
  q.y+=1.7*(roll-.5);
  q.x+=.3*sin(.39*clock+q.y*.6);
  return smoothstep(.39,.82,.64*mist(q)+.36*roll);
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
  if(uv.y>.35) {
    float streaks=streamers(uv*vec2(13.,49.)+vec2(0.,uv.x*2.1),1.67);
    float ridge=exp2(-sq((uv.y-.61+.12*(uv.x-.62))/.084));
    float frost=streamers(uv*vec2(9.,26.),2.56);
    float nearField=smoothstep(.6,.87,uv.y)*(1.-smoothstep(.9,1.08,uv.y));
    float light=haze(sun,.48);
    float suit=1.-.92*haze((uv-vec2(.76,.665))*vec2(3.6,1.),.118);
    vec3 tint=mix(vec3(.38,.62,.83),vec3(1.16,.9,.67),light);
    base=mix(base,tint,(.5*ridge*streaks*suit+.28*nearField*frost));
    base+=vec3(.83,.9,1.)*.08*streaks*smoothstep(.35,.6,uv.y);
  }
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
  if(uv.y>.27) {
    float bank=streamers(uv*vec2(11.,14.)+vec2(0.,uv.x*3.1),.88);
    float gust=streamers(uv*vec2(17.,53.)+vec2(0.,uv.x*7.8),3.78);
    float dune=exp2(-sq((uv.y-.618+.28*(uv.x-.73))/.132));
    float rover=1.-.92*haze((uv-vec2(.735,.643))*vec2(1.5,1.),.109);
    float blast=bank*dune*rover*.68+gust*smoothstep(.62,.78,uv.y)*.52;
    vec3 litDust=mix(vec3(.54,.198,.074),vec3(1.26,.68,.27),glow);
    base=mix(base,litDust,blast);
    base+=vec3(1.,.54,.15)*.23*bank*beam*forward;
  }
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
vec3 starField(vec2 grid,float threshold) {
  vec2 cell=floor(grid);
  float seed=noiseAt(cell+.5);
  vec2 center=.19+.62*vec2(noiseAt(cell+1.5),noiseAt(.5-cell));
  vec2 delta=fract(grid)-center;
  float d2=dot(delta,delta);
  float width=clamp(length(fwidth(grid))*.47,.042,.14);
  float star=exp2(-d2/(width*width))*.061/width;
  float shine=.095*exp2(-d2*46.)+star;
  return mix(vec3(.53,.76,1.),vec3(1.,.8,.61),center.x)
         *smoothstep(threshold,.999,seed)*shine;
}
vec3 stars(vec2 v) {
  // Separate lattices keep zoomed stars round, even as the camera banks.
  float band=mist(vec2(v.x*1.7,(v.y+.36*v.x)*4.6));
  float gas=mist(v*vec2(6.,9.)+vec2(.022*clock,0.));
  vec3 sky=vec3(.006,.013,.03)+vec3(.083,.13,.195)*sq(band)*gas;
  sky+=starField(v*73.,.88)+.32*starField(v*161.+.37,.92);
  return sky;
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
    float sunrise=exp2(-sq((coord.x-.60+.39*(coord.y-.65))/.119));
    world*=.96-.64*diffuse;
    world*=mix(vec3(.45,.69,.99),vec3(1.,.78,.57),sunrise);
    world+=light*sunrise*(.34+.47*cover)*exp2(-edge*5.);
    world+=vec3(.57,.49,.37)*max(0.,relief)*sunrise*.34;
    result=mix(result,world,smoothstep(.0,.006,edge));
  }
  result+=vec3(.15,.42,.96)*exp2(-abs(edge)*44.)*.73;
  result+=vec3(.43,.66,.91)*exp2(-abs(edge)*234.);
  result+=light*scatter*(.14+.43*exp2(-abs(edge)*14.));
  return result;
}
vec3 solar(vec2 delta) {
  float brightness=.91+.11*sin(clock*.49);
  vec3 halo=vec3(1.,.51,.21)*(.45*haze(delta,.151)+.25*haze(delta*vec2(.18,9.),.077));
  halo+=vec3(1.,.76,.47)*(.84*haze(delta,.06)+1.46*haze(delta,.024));
  halo+=vec3(.85,.49,.31)*exp2(-abs(delta.y)*570.)*haze(delta,.38)*.23;
  return halo*brightness;
}
vec3 orbital(vec2 uv) {
  vec2 sun=vec2(.61443,.64262);
  vec3 sky=stars((uv-vec2(.0,.69))*aspect+vec2(0.,-.27));
  return limb(uv,sky,sun)+solar((uv-sun)*aspect);
}
// Keep the tangent at sunrise as the anchor of the dolly. Interpolate
// apparent radius logarithmically from the close horizon to a full sphere.
vec3 retreat(vec2 uv) {
  float t=globe.w;
  vec2 start=vec2(.61443,.64262);
  vec2 resolution=vec2(2.*rectA.z/rectA.w,1.);
  vec2 normalToSun=(earthCenter-start)*aspect/earthRadius;
  vec2 origin=(uv-start)*aspect;
  float unitScale=rectA.w/(1.019+.014*sin(clock*.135+1.65));
  float r=exp(mix(log(earthRadius),log(globe.z*unitScale),t));
  vec2 offset=mix(origin,(screen-globe.xy)*resolution*unitScale,t)-normalToSun*r*(1.-t);
  vec2 d=offset/r;
  vec2 lightPos=mix(origin,(screen-sunEnd)*resolution*unitScale,t);
  // The photosphere comes out from behind the limb, never through the ground.
  vec2 toSun=lightPos-offset;
  lightPos=offset+normalize(toSun)*max(length(toSun),r);
  vec2 field=(uv-vec2(0.,.69))*aspect+vec2(-.082*t,-.27+.18*t);
  vec3 sky=stars(field);
  float cloudBand=mist(turn(.48)*field*vec2(2.3,9.)+.012*clock);
  float misty=exp2(-sq((field.y+.58*field.x-.30)/.28))*pow(cloudBand,3.);
  sky+=t*(misty*vec3(.14,.23,.38)+.28*starField(field*37.,.93));
  vec3 result=sky;
  float depth=1.-length(d);
  float aa=min(.08,fwidth(depth));
  float daylight=smoothstep(.0,.6,t);
  if(daylight<1.){
    result=limb(earthCenter+d*earthRadius/aspect,sky,start);
  }
  if(daylight>0.){
    vec3 n=surfaceNormal(d);
    vec3 key=normalize(vec3(-.87,.48,.28));
    float sunlit=dot(n,key);
    float bright=smoothstep(-.13,.17,sunlit);
    vec3 distant=sky;
    if(depth> -aa){
      vec2 atlas=longitudeLatitude(n,.67-clock*.00086-.024*t);
      vec2 vapor=longitudeLatitude(surfaceNormal(d/1.009),.67-clock*.00086-.024*t-.00018*clock*t);
      float lod=clamp(log2(.24*aa*2048.),.15,4.);
      vec3 rock=textureLod(earth,atlas,lod).rgb;
      float cover=textureLod(clouds,vapor,lod).r;
      float shadow=textureLod(clouds,vapor+vec2(-.0028,-.0019),lod+.3).r;
      float water=smoothstep(.01,.15,rock.b-rock.r);
      vec3 sea=mix(rock*vec3(.79,.81,.88)+vec3(.028,.078,.145),vec3(.023,.16,.36),.76*water);
      float gloss=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),105.);
      sea+=vec3(1.,.85,.653)*gloss*water*.81;
      vec3 ground=mix(sea*(1.-.56*shadow),vec3(.91,.938,1.),saturate(cover*1.31)*mapped);
      ground*=.08+.94*pow(max(0.,sunlit),.56);
      float rim=pow(1.-n.z,2.);
      ground+=vec3(.066,.22,.52)*(.22+.85*rim)*(.17+.83*bright);
      ground+=vec3(.63,.85,1.)*pow(rim,2.)*bright;
      ground+=vec3(.011,.021,.035);
      distant=mix(sky,ground,smoothstep(-aa*.61,aa*.61,depth));
    }
    float shell=exp2(-abs(depth)/(aa+.016));
    distant+=(vec3(.42,.78,1.3)*shell+vec3(.09,.34,.84)*exp2(-abs(depth)*7.))*(.24+.76*bright);
    result=mix(result,distant,daylight);
  }
  float scale=mix(1.,.43,t);
  vec2 flare=lightPos/scale;
  result+=solar(flare);
  result+=gold*t*(.13*haze(flare,.39)+.24*exp2(-abs(flare.y)*148.)*haze(flare,.85));
  return result;
}

${orbitMatte}
// Red and green store total coverage. Blue isolates the station.
float coverage(vec2 p) {
  return matteAt(p).r;
}
vec3 developed(vec2 uv) {
  const vec2 filmSize=vec2(1.77777778,1.);
  vec2 p=gate.xy+screen*gate.zw;
  vec2 size=vec2(textureSize(negative,0));
  vec2 inset=.5/vec2(size.x,size.x*9./16.);
  vec2 sampleUV=clamp(p,inset,1.-inset);
  float valid=step(0.,min(p.x,p.y))*step(max(p.x,p.y),1.);
  float colourHeight=(size.x*9./16.)/size.y;
  vec3 plate=texture(negative,sampleUV*vec2(1.,colourHeight)).rgb*valid;
  vec3 masks=matteAt(sampleUV)*valid;
  float matte=masks.g;
  vec2 field=(uv-vec2(0.,.69))*aspect+vec2(-.082*sphere.w,-.27+.18*sphere.w);
  vec3 sky=stars(field)+.23*starField(field*37.,.92);
  vec2 light=(p-sourceSun)*filmSize;
  vec2 radial=(p-sphere.xy)*filmSize;
  float radius=sphere.z;
  float altitude=length(radial)-radius;
  float exposure=smoothstep(.07,.53,sphere.w);
  float incidence=dot(normalize(radial),normalize((sourceSun-sphere.xy)*filmSize));
  float day=smoothstep(-.25,.70,incidence);
  float nearSun=haze(light,.301);
  // As the camera leaves the glare at the horizon the exposure opens
  // up. The terrestrial specular lobe and cloud shadows are in the plate.
  plate*=mix(vec3(.38,.51,.64)+nearSun*vec3(.73,.41,.13),vec3(1.),exposure);
  vec3 rgb=plate+(1.-matte)*sky;
  float width=clamp(.011*radius,.00092,.014);
  float atmosphere=exp2(-abs(altitude)/width);
  float outer=exp2(-abs(altitude)/(width*3.7));
  float occlusion=1.-smoothstep(.05,.95,masks.b);
  vec3 scatter=vec3(.067,.29,.76)*(.83*atmosphere+.31*outer);
  scatter+=vec3(.51,.82,1.)*exp2(-abs(altitude)*2.6/width)*.44;
  rgb+=scatter*(.135+.93*day)*occlusion;
  rgb+=vec3(.024,.066,.138)*smoothstep(.62,1.,incidence)*exp2(-abs(altitude)/max(.02,.15*radius))*occlusion;
  // Narrow optical streak and soft veiling light around the actual sun.
  float scale=mix(1.,.43,sphere.w);
  vec2 q=light/scale;
  float direct=1.-.76*matte*smoothstep(.0,.11,sphere.w);
  // Resolve the disk behind the trusses. A partial eclipse dims the
  // entire lens streak, including the regions away from the silhouette.
  if(length((sourceSun-sphere.xy)*filmSize)>radius+.015){
    vec2 dx=vec2(.0022,0.),dy=vec2(0.,.0039);
    float eclipse=coverage(sourceSun)*.36;
    eclipse+=.16*(coverage(sourceSun+dx)+coverage(sourceSun-dx)+coverage(sourceSun+dy)+coverage(sourceSun-dy));
    direct*=1.-.93*eclipse;
  }
  vec3 bloom=solar(q)*(.62+.36*(1.-sphere.w));
  bloom+=vec3(1.,.603,.301)*(.084*haze(q,.38)+.13*exp2(-abs(q.y)*256.)*haze(q,.69));
  rgb+=bloom*direct;
  rgb+=vec3(1.,.74,.41)*nearSun*(.081+.33*exp2(-abs(altitude)*14.))*(1.-sphere.w);
  return rgb;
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
  high+=solar(glow);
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
  return world;
}
vec3 reentry(float p) {
  // Bank beneath the truss and follow the tangent into the weather layer.
  float dive=ease(p/.64);
  vec2 approach=viewRay(rectA,1,exp2(2.65*dive),.10*dive,-.15*dive,vec2(.488,.728));
  vec3 orbit=orbital(approach);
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
    if(shots.x==0) result=mountains(outgoing,uv,stars(uv*aspect));
    else if(shots.x==1) {
      if(exposureMix<=0.) result=retreat(uv);
      else if(exposureMix>=1.) result=developed(uv);
      else result=mix(retreat(uv),developed(uv),exposureMix);
    }
    else result=desert(textureLod(outgoing,uv,0.).rgb,uv);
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
