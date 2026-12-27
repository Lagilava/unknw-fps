// The picture behind the story scenes: one small WebGL2 canvas over the game, drawing people
// (story_people.ts: modelled in Blender) seen through glass. Blur grows with distance from the glass, so a
// hand pressed on it is sharp and the person behind it is not; leaning in makes a face clear.
// Three sets with somebody in them: the visitors' window, the night bus, and the bed under the studio. Between them,
// SHOTS: cutaways rendered in Blender (scripts/build-story-shots.py), filmed by the same camera on the same stock.
// It is separate from the game's renderer, so it adds no lights and compiles no game shaders.
// The last pass, FILM, makes it a print rather than a render: the scene is "shot" on worn 16 mm at
// FILM_FPS, so grade, halation, weave, grain, scratches and dust all belong to one strip of film.

import { createCast } from "./story_people";
import type { Performance } from "./story_acting";

export type SetName = "visit" | "bus" | "bed";
const SET: Record<SetName, number> = { visit: 0, bus: 1, bed: 2 };

/** How a scene is printed: tint of the shadows, tint of the lights, how much colour survives, and how hard it is. */
interface Grade { shadow: [number, number, number]; light: [number, number, number]; colour: number; hard: number }
const GRADES = {
  glass: { shadow: [.50, 1.02, 1.22], light: [1.14, 1.0, .74], colour: .95, hard: 1.35 },   // cold room, warm corridor
  night: { shadow: [.48, .92, 1.34], light: [1.16, 1.0, .72], colour: 1.05, hard: 1.0 },    // sodium lamps on a blue street
  home: { shadow: [.92, .84, .80], light: [1.18, 1.0, .66], colour: 1.05, hard: .85 },      // one bulb over a table
  show: { shadow: [.55, .80, 1.20], light: [1.20, 1.02, .70], colour: 1.0, hard: 1.15 },    // straight into the lamps
  ice: { shadow: [.44, 1.0, 1.30], light: [.86, 1.04, 1.12], colour: .80, hard: 1.1 },
  gone: { shadow: [.66, .96, 1.10], light: [1.0, 1.0, .92], colour: .42, hard: 1.4 },       // after Juno: the colour has left
  morning: { shadow: [.70, .92, 1.12], light: [1.12, 1.02, .84], colour: .80, hard: .8 },
} satisfies Record<string, Grade>;
export type GradeName = keyof typeof GRADES;

/** The cutaways. `from` and `to` are [x, y, zoom] of the framing, eased over `over` seconds. */
interface Move { grade: GradeName; from: [number, number, number]; to: [number, number, number]; over: number }
export const SHOTS = {
  table: { grade: "home", from: [.0, -.03, 1.06], to: [.02, .05, 1.30], over: 9 },
  sunday: { grade: "home", from: [0, 0, 1.04], to: [.05, .02, 1.22], over: 11 },
  gone: { grade: "home", from: [.05, .02, 1.22], to: [.06, .02, 1.30], over: 8 },
  bus: { grade: "night", from: [.05, .0, 1.12], to: [-.05, .0, 1.12], over: 7 },
  phone: { grade: "night", from: [0, 0, 1.05], to: [0, -.03, 1.30], over: 7 },
  studio: { grade: "show", from: [0, 0, 1.0], to: [0, -.02, 1.20], over: 14 },
  frozen: { grade: "ice", from: [0, -.02, 1.05], to: [0, .05, 1.38], over: 11 },
  library: { grade: "night", from: [0, 0, 1.02], to: [0, -.02, 1.45], over: 14 },
  kerb: { grade: "night", from: [-.03, .05, 1.0], to: [0, .04, 1.14], over: 11 },
  lights: { grade: "night", from: [0, .04, 1.14], to: [.01, .04, 1.22], over: 4 },
  drawer: { grade: "gone", from: [-.04, -.05, 1.12], to: [.05, .04, 1.24], over: 14 },
  shoes: { grade: "home", from: [0, 0, 1.04], to: [-.02, 0, 1.24], over: 10 },
  empty: { grade: "morning", from: [0, -.06, 1.2], to: [0, 0, 1.0], over: 9 },
  crowd: { grade: "show", from: [0, .06, 1.24], to: [0, 0, 1.0], over: 10 },
  crowd_off: { grade: "ice", from: [0, 0, 1.0], to: [0, -.04, 1.14], over: 12 },
  calendar: { grade: "home", from: [-.10, .10, 1.2], to: [.30, -.17, 1.62], over: 6 },
  answer: { grade: "morning", from: [0, -.08, 1.12], to: [.0, -.12, 1.30], over: 16 },
  ringing: { grade: "night", from: [0, 0, 1.0], to: [.02, -.12, 1.4], over: 12 },
  plates: { grade: "home", from: [0, -.10, 1.35], to: [0, .07, 1.2], over: 9 },
  alone: { grade: "morning", from: [0, 0, 1.22], to: [0, 0, 1.0], over: 20 },
  supper: { grade: "home", from: [0, 0, 1.0], to: [.01, .02, 1.16], over: 14 },
} satisfies Record<string, Move>;
export type ShotName = keyof typeof SHOTS;

const pictures = new Map<string, Promise<ImageBitmap | null>>();
/** Fetch cutaways before they are needed. */
export const fetchShot = (name: ShotName) => {
  let file = pictures.get(name);
  if (!file) {
    file = fetch(`../assets/textures/story/${name}.webp`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
      .then(blob => createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }))
      .catch(error => { console.warn(`Story: shot ${name} could not be loaded`, error); pictures.delete(name); return null; });
    pictures.set(name, file);
  }
  return file;
};

/** Twenty pictures a second: three screen refreshes each at 60 Hz, so the stutter is even. */
const FILM_FPS = 20;

/** Everything that moves. Values ease towards what a scene asks for. */
export const REST = {
  x: 0, near: 0, yaw: 0, pitch: 0, roll: 0, talk: 0, shake: 0,
  hand: 0, handX: .2, handY: 1.5, lids: 1, focus: 0, light: 1, here: 1,
  smile: 0, sad: .2, cry: 0, angry: 0, brows: 0, tired: 0,
  /** The camera: how close, what it is centred on (in heights of the picture), and how far round their head it stands. */
  zoom: 1, panX: 0, panY: 0, orbit: 0,
};
export type Pose = typeof REST;

export interface Look {
  /** Which model: a file in assets/models/story. Hair, clothes, face and age come with it. */
  who: string; grey: number; coat: [number, number, number]; shirt?: [number, number, number];
  height?: number; stoop?: number; skin?: [number, number, number];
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

// What is behind them. Alpha is how far off a thing is; the people are laid over this.
const SCENE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform float uSet, uTime, uAspect, uLight;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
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
  vec3 col = (bed ? bedBack(p) : bus ? busBack(p) : visitBack(p))*uLight;
  o = vec4(sqrt(clamp(col/3.,0.,1.)), 1.);
}`;

const GLASS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform float uSet, uTime, uAspect, uLids, uFocus, uFade, uPrints, uBare, uKeen;
uniform sampler2D uStill; uniform vec4 uFrame; uniform float uShot; // framing (x, y, zoom) and picture shape; 1 on a cutaway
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
  if (uBare > .5) { o = texture(tex, uv); return; }
  if (uShot > .5) { // a cutaway: fill the picture whatever its shape, and move about in it
    vec2 q = p/uFrame.z*min(1.,uFrame.w/max(uAspect,.001))+uFrame.xy;
    vec2 e = q/vec2(uFrame.w,1.)+.5;
    vec3 s = vec3(0.); for (int i=0;i<9;i++){ float a=float(i)*2.39996, r=sqrt(float(i)/9.); vec3 c = texture(uStill, e+vec2(cos(a),sin(a))*r*vec2(.0011/uFrame.w,.0011)).rgb; s += c*c*3.; }
    vec3 c = s/9.*uFade; vec4 ink = texture(uText, vec2(uv.x,1.-uv.y)); c = mix(c, ink.rgb*ink.rgb*1.5, ink.a*uTitle);
    o = vec4(sqrt(clamp(c/3.,0.,1.)), 1.); return;
  }
  vec2 at = (uv-.5-uFrame.xy*vec2(1./uAspect,1.))/uFrame.z+.5+uFrame.xy*vec2(1./uAspect,1.);
  p = (at-.5)*vec2(uAspect,1.); float wet = 0., clear = 0.;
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
  float veil = (.0010+.043*pow(depth,.92))*uKeen;
  float R = bed ? mix(.075,.016,uFocus)*(.4+depth) : bus ? mix(.030,.004,wet) : veil;
  float turn = hash(gl_FragCoord.xy+fract(uTime)*17.)*6.283;
  vec3 sum = vec3(0.); float w = 0.;
  for (int i=0;i<40;i++){
    float k=float(i)+.5, r=sqrt(k/40.), a=k*2.39996+turn;
    vec2 off = vec2(cos(a),sin(a))*r*R;
    vec4 s = texture(tex, at+off*vec2(1./uAspect,1.));
    // a sharp thing at the glass must not smear over the soft thing behind it
    float reach = bed||bus ? 1. : smoothstep(0.,.006,(.0010+.043*pow(s.a,.92))*uKeen-r*R+.006);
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
uniform sampler2D pic; uniform vec3 uShadow, uLight; uniform vec2 uPrint; uniform float uAspect, uSet, uAge, uCalm, uLines, uBare; uniform int uFrame;
float h1(float n){ return fract(sin(n*127.1+31.7)*43758.5453); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float wander(float t, float k){ float i=floor(t), f=t-i; f=f*f*(3.-2.*f); return mix(h1(i+k*57.),h1(i+1.+k*57.),f)-.5; }
vec3 lin(vec2 at){ vec3 c = texture(pic, at).rgb; return c*c*3.; }
void main(){
  if (uBare > .5) { vec3 c = texture(pic, uv).rgb; c = c*c*3.; o = vec4(pow(c/(c+.6)*1.5, vec3(.4545)), 1.); return; }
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
  c *= uSet>2.5 ? 1. : uSet>.5 ? 1.15 : .92;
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
  // One strong red is allowed through: Juno's coat.
  float red = smoothstep(.45,.80,(x.r-max(x.g,x.b))/max(x.r,.02))*smoothstep(.05,.20,x.r);
  x = mix(x, silver, .88);
  y = dot(x,vec3(.30,.59,.11));
  x = mix(vec3(y), x, uPrint.x*mix(.74,1.25,red));
  x = clamp((x-.06)/.80,0.,1.);
  // Then graded for contrast: an S about a dark middle, so faces hold and everything round them falls away.
  vec3 deep = x*x*(3.-2.*x); deep = mix(deep*sqrt(deep), deep, smoothstep(.0,.55,x));
  x = mix(x, deep, clamp(.62*uPrint.y,0.,1.)); y = dot(x,vec3(.30,.59,.11));
  // Shadows one way, lights the other: this pair is the mood of the scene (GRADES).
  float up = smoothstep(.05,.58,y);
  x *= mix(mix(uShadow, uLight, up), vec3(1.12,.86,.80), red*.75);
  x += (uShadow-.5)*vec3(.012,.018,.022)*(1.-smoothstep(0.,.30,y));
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
  const negative = gl.createTexture(), camera = gl.createFramebuffer(), lettering = gl.createTexture(), still = gl.createTexture();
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
      c.fillStyle = "#a50d22"; c.fillRect(x, h * .13, h * .21, h * .09);
      c.fillStyle = "#c9c2b4"; c.font = `700 ${h * .068}px ${face}`; c.fillText("LIVE", x + h * .105, h * .198);
    }
    surface(lettering, null, 1, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
  };
  const size = () => {
    // Everything here is soft, so it never needs the display's full resolution.
    const aspect = Math.max(.6, innerWidth / Math.max(1, innerHeight));
    const nh = Math.min(810, Math.round(innerHeight * Math.min(devicePixelRatio || 1, 1.25))), nw = Math.round(nh * aspect);
    if (nw === w && nh === h) return;
    w = canvas.width = nw; h = canvas.height = nh; sh = Math.min(648, h); sw = Math.round(sh * aspect);
    surface(target, frame, sw, sh); surface(negative, camera, w, h);
    letter();
  };
  const cast = createCast(gl, canvas);

  const pose: Pose = { ...REST }, want: Pose = { ...REST };
  let look: Look = { who: "", grey: 0, coat: [.1, .1, .1] }, set: SetName = "visit", time = 0, prints = 0;
  const rates = Object.fromEntries(Object.keys(REST).map(key => [key, 3])) as Record<keyof Pose, number>;
  let shot: Move | null = null, shotName = "", shotAge = 0, shape = 16 / 9, printed: Grade = GRADES.glass;
  const HOME: Record<SetName, GradeName> = { visit: "glass", bus: "night", bed: "home" };
  let shown = -1, lamps = -1, title = 0, titleTo = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;

  // An actor's take over the pose, eased in and out so that lines, cuts and silences join up.
  let played: Performance | null = null, wanted: Performance | null = null, share = 0;
  const stage = {
    canvas, pose,
    get look() { return look; },
    /** What the actor's face does this frame (story_acting.ts), or null for nobody acting. */
    play(next: Performance | null) { wanted = next; if (next && (!played || share < .02)) played = { ...next, shapes: { ...next.shapes } }; },
    /** Story lab only: no glass, no film, to judge the models. */
    bare: false,
    begin(name: SetName, person: Look, start: Partial<Pose> = {}, smears = 0, mood?: GradeName) {
      set = name; look = person; time = 0; prints = smears; shown = -1; shot = null;
      printed = GRADES[mood || HOME[name]]; played = wanted = null; share = 0;
      for (const key in rates) rates[key as keyof Pose] = 3;
      Object.assign(want, REST, start); Object.assign(pose, want);
      cast.cast(name, person);
    },
    /** Ask for a pose; it is eased into. `rate` is how briskly. */
    to(next: Partial<Pose>, rate = 3) { Object.assign(want, next); for (const key in next) rates[key as keyof Pose] = rate; if (rate >= 99) Object.assign(pose, next); }, // 99 is a cut
    /** Cut to a cutaway, or back to whoever is in the scene. Resolves once it is on the screen. */
    async cut(name: ShotName | "") {
      shotName = name;
      if (!name) { shot = null; shown = -1; return; }
      const picture = await fetchShot(name);
      if (shotName !== name || !picture) return;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, still); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      shot = SHOTS[name]; shotAge = 0; shape = picture.width / picture.height; shown = -1;
    },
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
      time += dt; shotAge += dt; if (lamps >= 0) lamps += dt;
      if (wanted && played) { // close behind the take, so the join from one line to the next never jumps
        const k = 1 - Math.exp(-dt * 26);
        for (const key in wanted.shapes) played.shapes[key] += (wanted.shapes[key] - played.shapes[key]) * k;
        for (const key of ["turn", "up", "tilt"] as const) played[key] += (wanted[key] - played[key]) * k;
      }
      share += ((wanted ? 1 : 0) - share) * (1 - Math.exp(-dt * (wanted ? 7 : 2.2)));
      title += (titleTo - title) * (1 - Math.exp(-dt * 6));
      for (const key of Object.keys(pose) as Array<keyof Pose>) pose[key] += (want[key] - pose[key]) * (1 - Math.exp(-dt * (key === "talk" ? 14 : rates[key])));
      const picture = Math.floor(time * FILM_FPS);
      if (picture === shown) return; // the same frame is still in the gate
      shown = picture;
      size();
      const aspect = w / h;
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, sw, sh);
      gl.useProgram(scene.program);
      gl.uniform1f(scene.u("uSet"), SET[set]); gl.uniform1f(scene.u("uTime"), time); gl.uniform1f(scene.u("uAspect"), aspect);
      gl.uniform1f(scene.u("uLight"), pose.light);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const people = !shot && lamps < 0 && cast.draw(target!, sw, sh, set, look, pose, time, played, share) || target;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, camera); gl.viewport(0, 0, w, h);
      gl.useProgram(glass.program);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lettering); gl.uniform1i(glass.u("uText"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, still); gl.uniform1i(glass.u("uStill"), 2);
      let framing = [pose.panX, pose.panY, pose.zoom];
      if (shot) { const { from, to, over } = shot, t = Math.min(1, shotAge / over), e = t * t * (3 - 2 * t) * .5 + t * .5; framing = from.map((a, i) => a + (to[i] - a) * (calm ? e : .5)); }
      gl.uniform4f(glass.u("uFrame"), framing[0], framing[1], framing[2], shape); gl.uniform1f(glass.u("uShot"), +(!!shot && lamps < 0));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, people);
      for (const [name, value] of [["uSet", SET[set]], ["uTime", time], ["uAspect", aspect], ["uLids", pose.lids], ["uFocus", pose.focus], ["uFade", fade], ["uKeen", 1 - .42 * share * Math.min(1, Math.max(0, (pose.zoom - 1) / .5))], ["uPrints", prints], ["uTitle", title], ["uLamps", lamps], ["uBare", +stage.bare]] as const) gl.uniform1f(glass.u(name), value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(film.program);
      gl.bindTexture(gl.TEXTURE_2D, negative);
      gl.uniform1i(film.u("uFrame"), picture);
      const print = lamps >= 0 ? GRADES.show : shot ? GRADES[shot.grade] : printed;
      gl.uniform3f(film.u("uShadow"), ...print.shadow); gl.uniform3f(film.u("uLight"), ...print.light); gl.uniform2f(film.u("uPrint"), print.colour, print.hard);
      for (const [name, value] of [["uAspect", aspect], ["uSet", shot ? 3 : SET[set]], ["uAge", time], ["uCalm", calm], ["uLines", .85], ["uBare", +stage.bare]] as const) gl.uniform1f(film.u(name), value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** True once whoever is in the scene can be seen. */
    get ready() { return cast.ready; },
    dispose() { cast.dispose(); gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.remove(); },
  };
  return stage;
}
export type Stage = NonNullable<ReturnType<typeof createStage>>;
