// A perspective camera traverses a 3D noise volume. Integrate front to back
// into premultiplied RGBA so that openings reveal the world behind the fog.
export const cloudFragment = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
uniform vec3 leg;
uniform vec3 storm;
in vec2 screen;
out vec4 color;

float value(vec3 p) {
  return textureLod(field,p/64.,0.).r;
}
float coarse(vec3 p) {
  return .64*value(p)+.36*value(p*2.16+vec3(17.4,2.,3.5));
}
float density(vec3 p) {
  return .72*coarse(p)+.16*value(p*4.47)+.08*value(p*9.22)+.04*value(p*19.5);
}
// Low, turbulent sheets illuminated from behind. Integrate different depths
// so the nearest sand and powder overtake the distant veils.
vec4 surfaceWind() {
  float amount=storm.y+storm.z;
  if(amount<=0. || screen.y<.22) return vec4(0.);
  float sand=storm.z/amount;
  float time=storm.x;
  vec2 uv=vec2((screen.x-.5)*leg.z,screen.y-.62);
  float gust=.5+.5*sin(time*.96+uv.x*3.);
  float speed=mix(1.29,2.02,sand);
  float drift=speed*(time+.28*sin(.96*time));
  float light=exp2(-abs(uv.x-.22*leg.z)*1.74);
  vec3 shade=mix(vec3(.26,.41,.58),vec3(.64,.22,.057),sand);
  vec3 bright=mix(vec3(.95,.92,.82),vec3(1.19,.665,.219),sand);
  vec4 air=vec4(0.);
  for(int i=0;i<9;i++) {
    float z=.56+float(i)*.27;
    vec3 p=vec3(uv.x*z*2.6+drift,uv.y*z*8.4,z*1.39+.12*time);
    p.y+=.71*sin(.59*p.x+.92*p.z)+.19*time;
    float n=coarse(p);
    float curl=value(p*4.27+vec3(.12*time,n*3.,.24*time));
    float height=abs((uv.y-.19/z)*z*2.9+.46*(n-.5));
    float density=smoothstep(.4,.87,n+.23*(curl-.5)-.24*height);
    float extinction=(.031+.079*sand)*(.62+.88*gust)*density;
    float shadow=coarse(p+vec3(.56,-.45,.14));
    vec3 scatter=mix(shade,bright,clamp((n-shadow)*.83+light*.84,0.,1.));
    air+=vec4(scatter,1.)*extinction*(1.-air.a);
  }
  return air*amount*smoothstep(.22,.49,screen.y);
}
void main() {
  bool rising=leg.x<.5, falling=leg.x==1.;
  float p=leg.y;
  vec2 q=(vec2(screen.x,1.-screen.y)-.5)*vec2(leg.z,1.);
  float progress=rising?smoothstep(.025,.613,p):
                 falling?smoothstep(.205,.91,p):smoothstep(.035,.97,p);
  float pass=sin(progress*3.14159265);
  vec4 wind=surfaceWind();
  if(pass<.0001) {color=wind;return;}

  float pitch=falling ? -.52*(1.-smoothstep(.34,.89,p)) : (rising?.20:.045);
  float bank=pass*(falling?.14:(rising?-.07:-.055));
  q=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*q;
  vec3 ray=normalize(vec3(q,.95));
  ray.yz=mat2(cos(pitch),-sin(pitch),sin(pitch),cos(pitch))*ray.yz;
  vec3 eye = rising ? vec3(-1.2*progress,-2.5+progress*6.,progress*3.8) :
             falling ? vec3(1.8*progress,3.6-progress*7.,progress*8.4) :
                       vec3(-6.*progress,.55*pass,progress*5.);
  float warmth=rising ? 1.-smoothstep(.08,.43,p) :
               falling ? smoothstep(.33,.735,p):1.-smoothstep(.24,.76,p);
  vec3 light=normalize(vec3(.49-progress*.34,.54,.77));
  float silver=pow(max(0.,dot(ray,light)),9.);
  vec3 shade=mix(vec3(.042,.103,.207),vec3(.235,.089,.035),warmth);
  vec3 sun=mix(vec3(.84,.92,1.),vec3(1.,.691,.348),warmth);
  vec3 tint=mix(vec3(.48,.64,.82),vec3(.86,.41,.17),warmth);
  float thick=rising?.86:(falling?1.45:2.35);
  float depth=rising ? 1.46 : (falling?1.91:1.32);
  float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  vec3 scatter=vec3(0.);
  float transmission=1.;
  for(int i=0;i<26;i++) {
    float f=(float(i)+.36+.31*dither)/26.;
    float distance=.08+f*f*8.2;
    float ds=.024+f*.63;
    vec3 world=eye+distance*ray;
    if(abs(world.y)>thick+1.21) continue;
    vec3 cell=world*vec3(1.13,1.46,1.08)+vec3(14.,2.74,17.);
    float n=density(cell);
    float height=smoothstep(thick-.53,thick+1.18,abs(world.y)+.67*(n-.46));
    float fog=max(.0,(n-.416-height*.36)*3.62);
    fog*=smoothstep(.04,.98,distance);
    if(fog<.002) continue;
    float upper=coarse(cell+light*.56);
    float illumination=clamp(.42+(n-upper)*2.92+.21*world.y,.04,1.);
    vec3 lit=mix(shade,sun,illumination);
    lit=mix(lit,tint,.27+.25*f)+sun*silver*(.12+.41*illumination);
    float absorb=1.-exp(-fog*ds*depth);
    scatter+=lit*(absorb*transmission);
    transmission*=1.-absorb;
    if(transmission<.012) break;
  }
  float fade=rising ? pass*.72 : (falling ? min(1.,pass*1.45) : .76*pass*pass);
  color=wind+(1.-wind.a)*vec4(scatter,1.-transmission)*fade;
}`
