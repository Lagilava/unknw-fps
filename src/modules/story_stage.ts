// The picture behind the story scenes: one small WebGL2 canvas over the game, drawing people as
// soft signed-distance figures seen through glass. Blur grows with distance from the glass, so a
// hand pressed on it is sharp and the person behind it is not; leaning in makes a face clear.
// Three sets: the visitors' window, the night bus, and the bed under the studio.
// It is separate from the game's renderer, so it adds no lights and compiles no game shaders.
// The last pass, FILM, makes it a print rather than a render: the scene is "shot" on worn 16 mm at
// FILM_FPS, so grade, halation, weave, grain, scratches and dust all belong to one strip of film.

export type SetName = "visit" | "bus" | "bed";
const SET: Record<SetName, number> = { visit: 0, bus: 1, bed: 2 };

/** Twenty pictures a second: three screen refreshes each at 60 Hz, so the stutter is even. */
const FILM_FPS = 20;

/** Everything that moves. Values ease towards what a scene asks for. */
export const REST = {
  x: 0, near: 0, yaw: 0, pitch: 0, roll: 0, talk: 0, shake: 0,
  hand: 0, handX: .2, handY: 1.5, yours: 0, child: 0, wave: 0, childTurn: 0, lids: 1, focus: 0, light: 1, here: 1,
};
export type Pose = typeof REST;

export interface Look {
  /** 0 ponytail, 1 curls, 2 bob, 3 cropped, 4 white and set. */
  hair: number; grey: number; coat: [number, number, number]; shirt?: [number, number, number];
  height?: number; stoop?: number; glasses?: boolean; paper?: boolean; skin?: [number, number, number];
}

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const HAND = `
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 q=p-a, d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r; }
float smin(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
// An open hand, palm to the glass, fingers up. s mirrors it.
float palm(vec3 p, float s){
  p.x *= s;
  vec3 q = abs(p-vec3(0.,-.012,0.))-vec3(.026,.032,.004);
  float d = length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.013;
  d = smin(d, cap(p, vec3(-.029,.03,0.), vec3(-.041,.083,-.002), .0088), .012);
  d = smin(d, cap(p, vec3(-.010,.036,0.), vec3(-.014,.102,-.002), .0092), .012);
  d = smin(d, cap(p, vec3(.010,.035,0.), vec3(.013,.097,-.002), .0090), .012);
  d = smin(d, cap(p, vec3(.028,.028,0.), vec3(.038,.075,-.002), .0080), .012);
  return smin(d, cap(p, vec3(-.026,-.022,0.), vec3(-.068,.020,-.004), .0105), .018);
}`;

const SCENE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform float uSet, uTime, uAspect;
uniform vec4 uBody;   // x, z, height, stoop
uniform vec4 uHead;   // yaw, pitch, roll, talk
uniform vec4 uHair;   // style, grey, glasses, paper
uniform vec4 uArm;    // hand on glass 0..1, x, y, shake
uniform vec4 uChild;  // here, wave, turn, light
uniform vec3 uCoat, uShirt, uSkin;
uniform float uHere;
${HAND}
float ell(vec3 p, vec3 r){ float k=length(p/r); return k*(k-1.)/length(p/(r*r)); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
vec3 headLocal(vec3 q, out vec3 hc){
  hc = vec3(0., uBody.z-.12, -uBody.w*.30);
  vec3 h = q-hc;
  h.xz *= rot(uHead.x); h.yz *= rot(uHead.y); h.xy *= rot(uHead.z);
  return h;
}
float hair(vec3 h){
  float s = uHair.x, d;
  float face = ell(h-vec3(0.,-.035,-.085), vec3(.066,.098,.09));
  if (s < .5) { d = ell(h-vec3(0.,.018,.014), vec3(.088,.112,.105)); d = max(d,-face); d = smin(d, ell(h-vec3(.055,-.045,.105), vec3(.04,.12,.045)), .03); }
  else if (s < 1.5) { d = ell(h-vec3(0.,.02,.03), vec3(.135,.142,.125)) + .005*sin(h.x*95.)*sin(h.y*88.)*sin(h.z*90.); d = max(d,-face); }
  else if (s < 2.5) { // a bob: parted, swinging clear of the jaw, neck showing under it
    d = ell(h-vec3(0.,.012,.018), vec3(.098,.120,.106));
    d = smin(d, ell(vec3(abs(h.x),h.yz)-vec3(.072,-.040,.022), vec3(.032,.062,.068)), .03);
    d = max(d, -ell(h-vec3(.012,-.045,-.095), vec3(.071,.118,.105)));
    d = max(d, -h.y-.086); }
  else if (s > 3.5) { // an old lady's set: soft, short, more air than hair
    d = ell(h-vec3(0.,.026,.024), vec3(.112,.112,.112)) + .0045*sin(h.x*110.)*sin(h.y*104.)*sin(h.z*108.);
    d = max(d, -ell(h-vec3(0.,-.040,-.095), vec3(.078,.108,.105)));
    d = max(d, -h.y-.062); }
  else { // cropped: close to the skull, high hairline
    d = ell(h-vec3(0.,.012,.016), vec3(.0815,.1035,.0985));
    d = max(d, -ell(h-vec3(0.,-.030,-.085), vec3(.080,.112,.088)));
    d = max(d, -h.y-.055);
    d += .0012*sin(h.x*160.); }
  return d;
}
// material: 1 skin, 2 hair, 3 coat, 4 paper, 5 child coat, 6 child hair, 7 chair
vec2 near2(vec2 a, float d, float m){ return d < a.x ? vec2(d,m) : a; }
vec2 map(vec3 p){
  vec2 r = vec2(1e3,0.);
  if (uHere > .01) {
    vec3 q = p-vec3(uBody.x,0.,uBody.y);
    q.y += (1.-uHere)*.0;
    q.x += uArm.w*.006*sin(uTime*21.);
    q.y += uArm.w*.008*sin(uTime*17.)-.0035*sin(uTime*1.6);
    float H = uBody.z;
    vec3 hc; vec3 h = headLocal(q, hc);
    float sk = ell(h, vec3(.075,.106,.093));
    sk = smin(sk, ell(h-vec3(0.,-.058+uHead.w*-.008,-.018), vec3(.054,.058,.066)), .035);
    sk = smin(sk, ell(h-vec3(0.,-.014,-.096), vec3(.012,.024,.018)), .012);
    sk = min(sk, ell(vec3(abs(h.x),h.yz)-vec3(.077,-.012,.008), vec3(.012,.026,.017)));
    vec3 nb = vec3(0.,H-.33,.02);
    sk = smin(sk, cap(q, hc+vec3(0.,-.07,.012), nb, .043), .03);
    r = near2(r, sk, 1.);
    r = near2(r, hair(h), 2.);
    vec3 b = q; b.z += uBody.w*.30*smoothstep(H-.9,H-.2,q.y);
    float c = cap(b, vec3(0.,H-.335,.01), vec3(-.150,H-.395,.01), .058); c = smin(c, cap(b, vec3(0.,H-.335,.01), vec3(.150,H-.395,.01), .058), .04);
    c += .006*sin(b.y*31.+b.x*19.)*sin(b.x*27.+b.z*23.);
    c = smin(c, ell(b-vec3(0.,H-.55,.01), vec3(.185,.28,.125)), .09);
    c = smin(c, cap(b, vec3(0.,H-.72,.01), vec3(0.,H-1.3,.02), .17), .10);
    // collar
    c = smin(c, max(ell(b-vec3(0.,H-.305,.012), vec3(.088,.035,.082)), -ell(b-vec3(0.,H-.27,-.02), vec3(.06,.05,.075))), .02);
    // the arm that comes up to the glass, bent at the elbow
    vec3 S = vec3(.185,H-.385,0.), rest = vec3(.235,H-.95,-.05);
    vec3 G = vec3(uArm.y-uBody.x, uArm.z, .030-uBody.y);
    float up = smoothstep(0.,1.,uArm.x);
    vec3 T = mix(rest,G,up); T.z -= .10*sin(up*3.14159)*(1.-up);
    vec3 W = T-vec3(0.,.075*up,-.012*up);
    vec3 m = (S+W)*.5, dir = W-S; float L = length(dir);
    float bend = sqrt(max(.0001,.085-L*L*.25));
    vec3 E = m+normalize(vec3(.35,-1.,.25)-dir*dot(vec3(.35,-1.,.25),dir)/max(L*L,1e-4))*bend;
    c = smin(c, min(cap(b,S,E,.047),cap(b,E,W,.036)), .035);
    c = smin(c, cap(b, vec3(-.185,H-.385,0.), vec3(-.225,H-.68,.03), .047), .035);
    c = smin(c, cap(b, vec3(-.225,H-.68,.03), mix(vec3(-.12,H-.86,-.14),vec3(-.09,H-.66,-.20),max(uHair.w,uChild.x)), .036), .03);
    r = near2(r, c, 3.);
    if (length(q-T) < .2) r = near2(r, mix(length(q-T)-.035, palm(q-T,1.), smoothstep(.45,.8,up)), 1.);
    if (uHair.w > .5) { vec3 a = q-vec3(-.05,H-.60,-.215); a.yz *= rot(-.5); vec3 e = abs(a)-vec3(.105,.075,.001); r = near2(r, length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.)-.002, 4.); }
    if (uChild.x > .01) {
      vec3 k = q-vec3(-.225,H-.30-(1.-uChild.x)*.5,-.055);
      vec3 kh = k; kh.xz *= rot(uChild.z*1.5); 
      float ks = ell(kh, vec3(.066,.082,.076));
      ks = smin(ks, ell(kh-vec3(0.,-.04,-.012), vec3(.050,.042,.056)), .03);
      r = near2(r, ks, 1.);
      float kf = ell(kh-vec3(0.,-.024,-.07), vec3(.056,.075,.07));
      float hd = max(ell(kh-vec3(0.,.014,.012), vec3(.078,.086,.085)), -kf);
      hd = min(hd, length(vec3(abs(kh.x),kh.yz)-vec3(.080,.052,.025))-.036);
      r = near2(r, hd, 6.);
      float kb = ell(k-vec3(.01,-.24,.02), vec3(.092,.17,.085));
      vec3 kh2 = mix(vec3(-.11,-.30,-.06), vec3(-.16+.035*sin(uTime*9.),.02,-.10), uChild.y);
      kb = smin(kb, cap(k, vec3(-.07,-.13,0.), kh2, .026), .03);
      r = near2(r, kb, 5.);
      r = near2(r, length(k-kh2-vec3(0.,.03*uChild.y,0.))-.027, 1.);
    }
  }
  if (uSet > 1.5) { // the chair by the bed
    vec3 c = p-vec3(uBody.x,uBody.z-.74,uBody.y+.22);
    vec3 e = abs(c)-vec3(.27,.34,.02);
    r = near2(r, length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.)-.04, 7.);
  }
  return r;
}
vec3 nrm(vec3 p){ vec2 e=vec2(.0015,-.0015); return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x); }
float box(vec2 p, vec2 c, vec2 s, float k){ vec2 d=abs(p-c)-s; return smoothstep(k,-k,max(d.x,d.y)); }

vec3 visitBack(vec2 p){ // the corridor on her side
  vec3 c = mix(vec3(.006,.008,.012), vec3(.030,.027,.026), smoothstep(-.6,.7,p.y));
  c += vec3(1.25,.72,.32)*box(p, vec2(-.60,-.02), vec2(.150,.40), .012)*(.55+.35*smoothstep(-.4,.4,p.y)); // open door
  c += vec3(1.,.60,.28)*exp(-3.2*length((p-vec2(.10,.10))*vec2(.8,1.)))*.16; // haze behind her
  c += vec3(.9,.50,.22)*exp(-5.*length((p-vec2(-.60,.0))*vec2(1.,.55)))*.28;
  for (int i=0;i<3;i++){ float k=float(i); c += vec3(1.5,1.35,1.15)*box(p, vec2(.30+.36*k,.44-.05*k), vec2(.085,.009), .008); }
  c += vec3(.03,.30,.20)*box(p, vec2(.70,.20), vec2(.075,.030), .006);                  // exit sign
  c *= 1.-.45*box(p, vec2(.0,-.52), vec2(3.,.16), .03);
  return c;
}
vec3 busBack(vec2 p){ // the city going past
  vec3 c = mix(vec3(.010,.014,.026), vec3(.022,.026,.040), p.y+.5);
  for (int i=0;i<26;i++){
    float k=float(i), d=.35+hash(vec2(k,3.))*1.2;
    float x = mod(hash(vec2(k,1.))*4.+uTime*.55/d, 4.)-2.;
    float y = (hash(vec2(k,2.))-.55)*.55/d+.08;
    vec3 t = hash(vec2(k,7.))<.6 ? vec3(1.,.58,.22) : hash(vec2(k,8.))<.5 ? vec3(1.,.16,.12) : vec3(.45,.75,1.);
    c += t*smoothstep(.030/d,.018/d,length(p-vec2(x,y)))*(.45+.5*hash(vec2(k,5.)));
  }
  return c;
}
vec3 bedBack(vec2 p){
  vec3 c = mix(vec3(.004,.006,.009), vec3(.012,.016,.020), smoothstep(-.5,.5,p.y));
  c += vec3(1.7,1.12,.62)*(exp(-22.*dot(p-vec2(.60,.12),p-vec2(.60,.12)))*.55+box(p,vec2(.60,.12),vec2(.075,.055),.015)*.9);
  c += vec3(.16,.34,.42)*box(p, vec2(-.72,.22), vec2(.10,.07), .008)*(.8+.2*sin(uTime*2.));
  return c;
}
void main(){
  vec2 p = (uv-.5)*vec2(uAspect,1.);
  bool bed = uSet > 1.5, bus = uSet > .5 && !bed;
  vec3 ro = bed ? vec3(0.,1.02,-.80) : vec3(0.,1.52,-1.05);
  vec3 rd = normalize(vec3(p, bed ? 1.42 : bus ? 2.1 : 1.85));
  if (bed) { rd.yz *= rot(-.20); rd.xy *= rot(.10); }
  vec3 col = bed ? bedBack(p) : bus ? busBack(p) : visitBack(p);
  float far = 1.;
  float t = bed ? .3 : .8; vec2 h = vec2(0.);
  bool hit = false;
  for (int i=0;i<72;i++){ h = map(ro+rd*t); if (h.x<.0012){ hit=true; break; } t += h.x*.85; if (t>3.6) break; }
  if (hit) {
    vec3 q = ro+rd*t, n = nrm(q), alb = uCoat;
    if (h.y<1.5) alb = uSkin;
    else if (h.y<2.5) alb = mix(vec3(.022,.016,.013), vec3(.33,.30,.265), uHair.y);
    else if (h.y<3.5) { vec2 w=vec2(q.x-uBody.x,uBody.z-.33-q.y); if (w.y>-.02 && abs(w.x)<.052-w.y*.22 && n.z<-.2) alb = mix(uCoat,uShirt,.045); }
    else if (h.y<4.5) alb = vec3(.86,.84,.78);
    else if (h.y<5.5) alb = vec3(.70,.42,.06);
    else if (h.y<6.5) alb = vec3(.022,.016,.013);
    else alb = vec3(.05,.045,.05);
    if (h.y<1.5) {
      vec3 hc, l = headLocal(q-vec3(uBody.x,0.,uBody.y), hc);
      if (l.z<-.02 && length(l)<.16) {
        float ax = abs(l.x);
        float eye = smoothstep(.019,.006,length((vec2(ax,l.y)-vec2(.031,.010))*vec2(.85,1.9)));
        float brow = smoothstep(.007,.002,abs(l.y-.036+ax*.12))*step(.014,ax)*step(ax,.052);
        float lips = smoothstep(.010,.003,length((l.xy-vec2(0.,-.062))*vec2(.36,1.+.0*uHead.w)));
        float open = smoothstep(.012,.004,length((l.xy-vec2(0.,-.063))*vec2(.6,1./(.25+uHead.w*1.6))))*smoothstep(.05,.4,uHead.w);
        alb = mix(alb, vec3(.030,.018,.014), eye*.85);
        alb = mix(alb, mix(vec3(.03,.02,.015),vec3(.4),uHair.y*.8), brow*.75);
        alb = mix(alb, uSkin*vec3(.78,.42,.40), lips*.7);
        alb = mix(alb, vec3(.03,.008,.008), open);
        if (uHair.z>.5) { float g=abs(length((vec2(ax,l.y)-vec2(.033,.008))*vec2(1.,1.15))-.024); alb = mix(alb, vec3(.02), smoothstep(.0045,.0015,g)); }
        alb *= 1.-.28*uHair.y*smoothstep(.004,.0,abs(abs(l.x)-.040+(-.03-l.y)*.35))*step(l.y,-.015);
      }
    }
    float ao = clamp(map(q+n*.05).x/.05,0.,1.)*.6+.4;
    vec3 key = normalize(bed ? vec3(.8,.35,-.1) : bus ? vec3(-.1,-.9,-.7) : vec3(-.75,.35,-.55));
    vec3 back = normalize(bed ? vec3(.7,.5,.6) : vec3(.35,.75,.6));
    vec3 kc = bed ? vec3(1.5,.86,.42) : bus ? vec3(.5,.8,1.2) : vec3(.34,.44,.56)*(1.+.08*sin(uTime*11.)*sin(uTime*3.7));
    vec3 bc = bed ? vec3(2.0,1.3,.7) : bus ? vec3(.25,.16,.08) : vec3(3.4,2.0,.95);
    float wrap = max((dot(n,key)+.35)/1.35,0.);
    float rim = pow(max(dot(n,back),0.),1.5)*.6+pow(1.-max(dot(n,-rd),0.),3.)*.45*max(dot(n,back)+.4,0.);
    vec3 lit = alb*(kc*wrap*1.1+vec3(.030,.030,.034)*ao)*ao + (alb*.7+.03)*bc*rim;
    if (h.y<2.5 && h.y>1.5) lit += pow(max(dot(reflect(rd,n),back),0.),14.)*.12*bc;
    float seen = smoothstep(0.,1.,uHere);
    col = mix(col, lit, seen);
    far = mix(1., clamp((q.z)/1.7,0.,1.), seen);
  }
  col *= uChild.w;
  o = vec4(sqrt(clamp(col/3.,0.,1.)), far);
}`;

const GLASS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform float uSet, uTime, uAspect, uLids, uFocus, uFade, uPrints;
uniform vec3 uYours; // your own hand: amount, x, y
uniform sampler2D uText; uniform float uTitle, uLamps; // title card strength; seconds since the studio lights came on, or -1
${HAND}
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 drops(vec2 p, float t){ // offset.xy, mask
  vec3 s = vec3(0.);
  for (int k=0;k<3;k++){
    float z = 11.+float(k)*13.; vec2 q = p*z; float col = floor(q.x);
    float lane = hash(vec2(col,4.+float(k)));
    q.y += k==0 ? t*(.25+lane*1.1)+lane*9. : lane*9.;
    vec2 c = floor(q), f = fract(q)-.5;
    vec2 j = (vec2(hash(c),hash(c+7.))-.5)*.4;
    float r = (.08+.20*hash(c+3.))*step(.45,hash(c+11.));
    if (r < .01) continue;
    vec2 d = (f-j)*vec2(1.,.8); float l = length(d);
    float m = smoothstep(r,r*.7,l);
    s = m > s.z ? vec3(-d/r*.045*m, m) : s;
  }
  return s;
}
void main(){
  vec2 p = (uv-.5)*vec2(uAspect,1.);
  bool bed = uSet>1.5, bus = uSet>.5 && !bed;
  vec2 at = uv; float wet = 0., clear = 0.;
  if (bus) { vec3 d = drops(p, uTime); at += d.xy; wet = min(d.z,1.); }
  // Fine ripple of the pane, and the smears of everyone who has leaned on it.
  if (!bed && !bus) at += (vec2(noise(p*150.),noise(p*150.+9.))-.5)*.0030;
  float smear = 0.;
  if (!bed && !bus) for (int i=0;i<7;i++){
    if (float(i) >= uPrints) break;
    float k = float(i);
    vec2 c = vec2(mix(.10,.42,hash(vec2(k,1.))), mix(-.30,.06,hash(vec2(k,2.))));
    vec2 q = p-c; float a=(hash(vec2(k,3.))-.5)*.7; q = mat2(cos(a),-sin(a),sin(a),cos(a))*q;
    float d = palm(vec3(q/1.6,0.),1.);
    smear += smoothstep(.004,-.006,d)*(.35+.65*noise(q*90.))*(.25+.45*hash(vec2(k,6.)));
  }
  float depth = texture(tex,at).a;
  float R = bed ? mix(.075,.016,uFocus)*(.4+depth) : bus ? mix(.030,.004,wet) : (.0010+.060*pow(depth,.92));
  float turn = hash(gl_FragCoord.xy+fract(uTime)*17.)*6.283;
  vec3 sum = vec3(0.); float w = 0.;
  for (int i=0;i<40;i++){
    float k=float(i)+.5, r=sqrt(k/40.), a=k*2.39996+turn;
    vec2 off = vec2(cos(a),sin(a))*r*R;
    vec4 s = texture(tex, at+off*vec2(1./uAspect,1.));
    // a sharp thing at the glass must not smear over the soft thing behind it
    float reach = bed||bus ? 1. : smoothstep(0.,.006,(.0010+.060*pow(s.a,.92))-r*R+.006);
    vec3 c = s.rgb*s.rgb*3.;
    float g = reach*(1.+2.*dot(c,vec3(.33)));
    sum += c*g; w += g;
  }
  vec3 col = sum/max(w,1e-4);
  if (!bed && !bus) {
    col += vec3(.010,.012,.015)*(1.-.35*noise(p*3.));                       // light caught in the frosting
    col = col*(1.+.5*smear)+vec3(.012,.014,.017)*smear;
    col += vec3(.02,.05,.065)*smoothstep(.55,.0,length((p-vec2(-.95,-.45))*vec2(1.,.8)))*.5; // your side's cold light
  }
  if (bus) col += vec3(.05,.06,.08)*wet*.35;
  if (uYours.x > .01) { // your glove, this side of the glass: it does not age
    vec2 q = (p-uYours.yz-vec2(0.,(1.-uYours.x)*-.5));
    float d = palm(vec3(q/1.62,0.),-1.);
    d = min(d, cap(vec3(q/1.62,0.), vec3(0.,-.05,0.), vec3(-.05,-.42,0.), .034));
    float a = smoothstep(.0035,-.0015,d);
    vec3 glove = vec3(.004,.005,.007)+vec3(.012,.026,.032)*smoothstep(-.006,.0,d)*(.5+.5*smoothstep(-.1,.1,q.x));
    col = mix(col, glove, a*.96);
    col *= 1.-.35*smoothstep(.05,.0,d)*(1.-a);
  }
  float lid = bed ? smoothstep(uLids*.62+.02,uLids*.62-.10,abs(p.y+.02)+.10*p.x*p.x) : 1.;
  col *= lid*uFade;
  if (uLamps >= 0.) { // three studio lamps straight into the lens
    col = vec3(.004,.003,.002);
    float hot = 1.+5.*exp(-uLamps*3.);
    for (int i=0;i<3;i++) { vec2 c = vec2((float(i)-1.)*.50, i==1 ? .20 : .14); float d = length(p-c)-.034;
      col += hot*(vec3(3.,2.7,2.2)*smoothstep(.006,-.004,d) + vec3(1.,.66,.34)*(.34*exp(-max(d,0.)*16.)+.10*exp(-max(d,0.)*3.6)) + vec3(.5,.62,1.)*.10*exp(-abs(p.y-c.y)*130.-abs(p.x-c.x)*2.6)); }
  }
  // Printed into the picture, so the film ages it too.
  vec4 ink = texture(uText, vec2(uv.x,1.-uv.y)); col = mix(col, ink.rgb*ink.rgb*1.5, ink.a*uTitle);
  o = vec4(sqrt(clamp(col/3.,0.,1.)), 1.);
}`;

// One frame of a print that has been through a projector too many times.
const FILM = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D pic; uniform float uAspect, uSet, uAge, uCalm, uLines; uniform int uFrame;
float h1(float n){ return fract(sin(n*127.1+31.7)*43758.5453); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float wander(float t, float k){ float i=floor(t), f=t-i; f=f*f*(3.-2.*f); return mix(h1(i+k*57.),h1(i+1.+k*57.),f)-.5; }
vec3 lin(vec2 at){ vec3 c = texture(pic, at).rgb; return c*c*3.; }
void main(){
  float f = float(uFrame), t = f/20.;
  vec2 p = (uv-.5)*vec2(uAspect,1.);
  // The gate: a worn aperture with soft, round corners and lint on its edge.
  vec2 gate = vec2(min(uAspect*.5-.03,.75), .418);
  vec2 g = abs(p)-gate+.045;
  float edge = length(max(g,0.))+min(max(g.x,g.y),0.)-.045+.0035*(noise(p*46.)-.5)+.0015*(noise(p*170.)-.5);
  // The strip never sits still in it, and now and then a perforation slips.
  vec2 weave = vec2(wander(t*2.3,1.), wander(t*3.1,2.)*1.5)*.0055*uCalm + vec2(h1(f)-.5,h1(f+9.)-.5)*.0011*uCalm;
  float slip = step(.988,h1(floor(f/2.)+400.))*uCalm; weave.y += slip*(.018+.02*h1(f+3.));
  // Handheld, creeping in: the operator is breathing too.
  vec2 hand = vec2(wander(t*.33,5.),wander(t*.41,6.))*.022 + vec2(wander(t*1.1,7.),wander(t*1.3,8.))*.005;
  float push = 1.-.05*smoothstep(0.,45.,uAge);
  vec2 q = p*push; float rr = dot(q,q);
  q = q*(1.-.055+.13*rr)+weave+hand*uCalm;
  vec2 inv = vec2(1./uAspect,1.);
  // An old lens: colours part and the picture smears towards the corners.
  float bend = .0016+.017*rr; vec3 c = vec3(0.);
  for (int i=0;i<4;i++){ float k = (float(i)-1.5)*.5;
    c.r += lin(q*(1.+bend*(1.+k*.8))*inv+.5).r; c.g += lin(q*(1.+bend*k*.8)*inv+.5).g; c.b += lin(q*(1.-bend*(1.2-k*.8))*inv+.5).b; }
  c *= .25;
  // Halation: light goes through the emulsion, bounces off the base and comes back red.
  vec3 halo = vec3(0.), veil = vec3(0.);
  float turn = h2(gl_FragCoord.xy+f)*6.283;
  for (int i=0;i<22;i++){ float k=float(i)+.5, r=sqrt(k/22.), a=k*2.39996+turn; vec2 d=vec2(cos(a),sin(a))*r;
    halo += max(lin((q+d*.034)*inv+.5)-.30,0.)*(1.-r*.6); veil += lin((q+d*.15)*inv+.5); }
  halo /= 22.; veil /= 22.;
  float glow = dot(halo,vec3(.4,.4,.2));
  c += vec3(1.5,.36,.07)*glow*1.5 + halo*.30 + veil*vec3(.09,.07,.05);
  // Exposure is never quite the same twice.
  c *= 1.+uCalm*((h1(f+70.)-.5)*.10+wander(t*1.7,9.)*.16);
  c *= uSet>1.5 ? 1.15 : uSet>.5 ? 1.15 : .92;
  // Burnt start of the roll, and a leak in the magazine that comes and goes.
  float burn = exp(-uAge*2.6)*.9*uCalm, side = wander(t*.21,11.);
  float leak = smoothstep(.16,.5,abs(side))*smoothstep(.95,.05,abs(p.x-sign(side)*(gate.x+.02))*1.9+.25*noise(vec2(p.y*3.,t*1.2)));
  c += vec3(1.,.30,.05)*(leak*.20+burn*(.35+.9*noise(vec2(p.x*2.5+t*3.,p.y*2.)))*.5);
  // Develop it hard: a toe that swallows the shadows, a short straight line, a hot shoulder.
  vec3 x = c*1.18;
  x = (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
  x = pow(clamp(x,0.,1.),vec3(1./2.2));
  float y = dot(x,vec3(.30,.59,.11));
  // Bleach bypass: silver left in the print, so contrast doubles up and colour drains out.
  vec3 silver = mix(2.*x*y, 1.-2.*(1.-x)*(1.-y), smoothstep(.35,.65,y));
  x = mix(x, silver, .88);
  y = dot(x,vec3(.30,.59,.11));
  x = mix(vec3(y), x, .62);
  x = clamp((x-.06)/.80,0.,1.); y = clamp((y-.06)/.80,0.,1.);
  // Faded dyes: green-blue in the blacks, tobacco in the lights.
  x *= mix(vec3(.72,1.02,1.06), vec3(1.10,1.0,.76), smoothstep(.04,.62,y));
  x += vec3(.010,.028,.030)*(1.-smoothstep(0.,.40,y));
  x *= 1.-1.05*(1.-.45*smoothstep(.6,1.,y))*smoothstep(.10,.95,rr*1.05+.05);
  // Grain in clumps, thickest in the middle greys.
  vec2 gp = gl_FragCoord.xy+vec2(h1(f+1.),h1(f+2.))*719.;
  float gr = (noise(gp*.62)-.5)*1.15+(h2(gp)-.5)*.55;
  vec3 dye = vec3(noise(gp*.55+31.),noise(gp*.55+77.),noise(gp*.55+131.))-.5;
  x += (gr+dye*.45)*mix(.075,.22,smoothstep(0.,.30,y)*(1.-.65*smoothstep(.45,1.,y)));
  // Scratches: they stay on one track for a while, and break up.
  float sx = p.x+weave.x*.4, mark = 0.;
  for (int i=0;i<4;i++){ float k=float(i), roll=floor(t*(.32+.13*k)+k*.37), on=step(.42,h1(roll*3.7+k*19.));
    float at=(h1(roll*1.9+k*7.)-.5)*1.45+.003*wander(t*2.,20.+k);
    float cut=smoothstep(.36,.62,noise(vec2(k*9.,p.y*2.6+f*1.7)));
    mark += on*cut*smoothstep(.0016,.0003,abs(sx-at))*(h1(roll+k*3.)<.6?.30:-.45); }
  x += mark*uLines;
  // Dirt: specks for a single frame, now and then a hair; white on the print, dark in the gate.
  float dirt = 0.;
  for (int i=0;i<7;i++){ float k=float(i); if (h1(f*1.31+k*17.)<.62) continue;
    vec2 at=vec2(h1(f+k*3.1)-.5,h1(f*1.7+k*5.3)-.5)*vec2(1.5,.84), d=p-at;
    float r=.0012+.0052*pow(h1(f+k*8.),4.);
    dirt += smoothstep(r,r*.45,length(d*vec2(1.,.6+.8*h1(k+f)))+.0022*(noise(d*420.+k)-.5))*(h1(f*2.+k)<.62?.75:-.8); }
  if (h1(floor(f/2.)*2.3)>.94) { vec2 d=p-vec2(h1(f*.5+4.)-.5,h1(f*.5+6.)-.5)*vec2(1.2,.6); float a=6.283*h1(floor(f/2.)); d=mat2(cos(a),-sin(a),sin(a),cos(a))*d;
    dirt += .6*smoothstep(.0015,.0005,abs(d.y-3.2*d.x*d.x-.01*sin(d.x*50.)))*smoothstep(.07,.05,abs(d.x)); }
  { float stuck=floor(t/6.5); vec2 d=p-vec2((h1(stuck*3.)-.5)*1.1,-gate.y); // lint caught in the gate, shivering
    dirt -= step(.45,h1(stuck*5.))*smoothstep(.0021,.0008,abs(d.x-.35*d.y-.020*sin(d.y*38.+.35*sin(f*1.3))))*smoothstep(.075,.055,d.y); }
  x += dirt*uLines;
  x += slip*.05;
  float open = smoothstep(.0045,-.0045,edge);
  vec3 rebate = vec3(.020,.012,.007)*(.6+.4*h1(f))+vec3(.5,.13,.02)*glow*.10*smoothstep(.05,.0,edge); // light creeping round the aperture
  o = vec4(mix(rebate, clamp(x,0.,1.), open), 1.);
}`;

export function createStage() {
  const canvas = document.createElement("canvas");
  canvas.className = "rb-stage";
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const build = (frag: string) => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    const at = new Map<string, WebGLUniformLocation | null>();
    return { program, u: (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name)); return at.get(name)!; } };
  };
  const scene = build(SCENE), glass = build(GLASS), film = build(FILM);
  for (const { program } of [scene, glass, film]) {
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue;
    console.warn("Story stage: shader failed", gl.getProgramInfoLog(program), gl.getAttachedShaders(program)!.map(s => gl.getShaderInfoLog(s)).join("\n"));
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const target = gl.createTexture(), frame = gl.createFramebuffer();
  const negative = gl.createTexture(), camera = gl.createFramebuffer(), lettering = gl.createTexture();
  const surface = (texture: WebGLTexture | null, buffer: WebGLFramebuffer | null, tw: number, th: number) => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (!buffer) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  };
  let w = 0, h = 0, sw = 0, sh = 0;
  // The title card and the LIVE bug are drawn once into a texture and photographed with the rest.
  let words = { big: "", small: "", live: false };
  const letter = () => {
    if (!w) return;
    const page = document.createElement("canvas"); page.width = w; page.height = h;
    const c = page.getContext("2d")!, face = getComputedStyle(document.documentElement).getPropertyValue("--slab") || "Georgia, serif";
    c.textAlign = "center"; c.fillStyle = "#f3ead6";
    const line = (text: string, weight: number, px: number, y: number) => {
      c.font = `${weight} ${px}px ${face}`;
      const wide = c.measureText(text).width, most = Math.min(w, h * 1.5) * .88;
      if (wide > most) c.font = `${weight} ${px * most / wide}px ${face}`;
      c.fillText(text, w / 2, y);
    };
    line(words.big, 600, h * .078, h * .5);
    c.globalAlpha = .72; line(words.small, 500, h * .032, h * .57); c.globalAlpha = 1;
    if (words.live) {
      const x = w / 2 - Math.min(w / 2 - h * .03, h * .75) + h * .14;
      c.fillStyle = "#a50d22"; c.fillRect(x, h * .69, h * .21, h * .09);
      c.fillStyle = "#c9c2b4"; c.font = `700 ${h * .068}px ${face}`; c.fillText("LIVE", x + h * .105, h * .758);
    }
    surface(lettering, null, 1, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
  };
  const size = () => {
    // Everything here is soft, so it never needs the display's full resolution.
    const aspect = Math.max(.6, innerWidth / Math.max(1, innerHeight));
    const nh = Math.min(810, Math.round(innerHeight * Math.min(devicePixelRatio || 1, 1.25))), nw = Math.round(nh * aspect);
    if (nw === w && nh === h) return;
    w = canvas.width = nw; h = canvas.height = nh; sh = Math.min(486, h); sw = Math.round(sh * aspect);
    surface(target, frame, sw, sh); surface(negative, camera, w, h);
    letter();
  };

  const pose: Pose = { ...REST }, want: Pose = { ...REST };
  let look: Look = { hair: 0, grey: 0, coat: [.1, .1, .1] }, set: SetName = "visit", time = 0, prints = 0, speed = 3;
  let shown = -1, lamps = -1, title = 0, titleTo = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;

  return {
    canvas, pose,
    begin(name: SetName, person: Look, start: Partial<Pose> = {}, smears = 0) {
      set = name; look = person; time = 0; prints = smears; speed = 3; shown = -1;
      Object.assign(want, REST, start); Object.assign(pose, want);
    },
    /** Ask for a pose; it is eased into. `rate` is how briskly. */
    to(next: Partial<Pose>, rate = 3) { Object.assign(want, next); speed = rate; },
    snap(next: Partial<Pose>) { Object.assign(want, next); Object.assign(pose, next); },
    /** The words on the card, or nothing to take it away. */
    async title(big?: string, small = "") {
      titleTo = big ? 1 : 0;
      if (!big) return;
      words = { big, small, live: false };
      await document.fonts?.load(`600 40px ${getComputedStyle(document.documentElement).getPropertyValue("--slab") || "Georgia"}`).catch(() => {});
      letter();
    },
    /** Studio lights in your eyes, and the channel's bug in the corner. */
    lamps(on: boolean) { lamps = on ? 0 : -1; words = { big: "", small: "", live: on }; title = titleTo = on ? 1 : 0; letter(); },
    draw(dt: number, fade: number) {
      time += dt; if (lamps >= 0) lamps += dt;
      title += (titleTo - title) * (1 - Math.exp(-dt * 6));
      const k = 1 - Math.exp(-dt * speed);
      for (const key of Object.keys(pose) as Array<keyof Pose>) pose[key] += (want[key] - pose[key]) * (key === "talk" ? 1 - Math.exp(-dt * 14) : k);
      const picture = Math.floor(time * FILM_FPS);
      if (picture === shown) return; // the same frame is still in the gate
      shown = picture;
      size();
      const aspect = w / h, H = look.height ?? 1.66;
      // Nobody holds still: small drifts under whatever the scene asks for.
      const yaw = pose.yaw + .035 * Math.sin(time * .9) + .02 * Math.sin(time * 2.3), pitch = pose.pitch + .02 * Math.sin(time * 1.3) + pose.talk * .05 * Math.sin(time * 5.1);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, sw, sh);
      gl.useProgram(scene.program);
      gl.uniform1f(scene.u("uSet"), SET[set]); gl.uniform1f(scene.u("uTime"), time); gl.uniform1f(scene.u("uAspect"), aspect);
      const z = set === "bed" ? .62 - .30 * pose.near : .62 - .22 * pose.near;
      gl.uniform4f(scene.u("uBody"), pose.x + .006 * Math.sin(time * .7), z, H, look.stoop ?? 0);
      gl.uniform4f(scene.u("uHead"), yaw, pitch, pose.roll + .015 * Math.sin(time * .8), pose.talk);
      gl.uniform4f(scene.u("uHair"), look.hair, look.grey, look.glasses ? 1 : 0, look.paper ? 1 : 0);
      gl.uniform4f(scene.u("uArm"), pose.hand, pose.handX, pose.handY, pose.shake);
      gl.uniform4f(scene.u("uChild"), pose.child, pose.wave, pose.childTurn, pose.light);
      gl.uniform3fv(scene.u("uCoat"), look.coat); gl.uniform3fv(scene.u("uShirt"), look.shirt ?? [.55, .52, .48]); gl.uniform3fv(scene.u("uSkin"), look.skin ?? [.36, .185, .105]);
      gl.uniform1f(scene.u("uHere"), pose.here);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, camera); gl.viewport(0, 0, w, h);
      gl.useProgram(glass.program);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lettering); gl.uniform1i(glass.u("uText"), 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, target);
      for (const [name, value] of [["uSet", SET[set]], ["uTime", time], ["uAspect", aspect], ["uLids", pose.lids], ["uFocus", pose.focus], ["uFade", fade], ["uPrints", prints], ["uTitle", title], ["uLamps", lamps]] as const) gl.uniform1f(glass.u(name), value);
      // Her palm in the picture: the camera is 1.05 m back, so this is where yours has to go.
      const lens = 1.85 / (1.05 + .03);
      gl.uniform3f(glass.u("uYours"), pose.yours, pose.handX * lens + .004, (pose.handY - 1.52) * lens - .018);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(film.program);
      gl.bindTexture(gl.TEXTURE_2D, negative);
      gl.uniform1i(film.u("uFrame"), picture);
      for (const [name, value] of [["uAspect", aspect], ["uSet", SET[set]], ["uAge", time], ["uCalm", calm], ["uLines", .85]] as const) gl.uniform1f(film.u(name), value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() { gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.remove(); },
  };
}
export type Stage = NonNullable<ReturnType<typeof createStage>>;
