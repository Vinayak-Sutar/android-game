// The world, drawn on the graphics chip.
//
// The simulation is 120 x 180 cells. Here each cell is only a sample: the
// shader blends every 3 x 3 of them into smooth shapes, fills those with
// painted textures, lights their edges, and turns heat into flames. Smoke, gas,
// flames and the skin of the liquids come from fluid.js.
//
// Pictures (the vaults, Flick, coins) are drawn before and after it as sprites
// from one sheet that is put together when the game starts.

import { W, H, tiltCells } from './sim.js';
import { createFluid } from './fluid.js';
import {
  EMPTY, FIRE, STEAM, SMOKE, OIL, WATER, POWDER, WOOD, FUSE, GOLD, VAULT, GAS, SALT, COPPER, HEAVY, PLATE,
} from './materials.js';
import { SPRITES, pics } from './assets.js';

const LW = W / 4;                              // the soft light map is 4 x 4 cells a dot
const LH = H / 4;

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const WORLD = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uGrid, uField, uLight, uRock, uMats, uMats2, uDye, uSkin;
uniform float uFluid;                          // 1 when the fluid runs, 0 for the simple smoke
uniform int uWall;                             // how this place builds its walls
uniform vec2 uOrg, uRes;
uniform float uPer, uTime;
uniform vec3 uTint;
out vec4 o;
const vec2 SIZE = vec2(${W}., ${H}.);
const int STONE=1, WOOD=2, OIL=3, WATER=4, ICE=5, POWDER=6, GOLD=10, VAULT=11, FUSE=12, SCRAP=13, IRON=14,
  GAS=15, SALT=16, COPPER=17, GLASS=18, HEAVY=19, GATE=20, PLATE=21;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
vec3 mats(vec2 p, vec2 quarter, float size){
  vec2 uv = p / size;
  return textureGrad(uMats, quarter*.5 + fract(uv)*.49 + .005, dFdx(uv)*.5, dFdy(uv)*.5).rgb;
}
/* The second sheet is laid out mirrored, so it has no seams. */
vec3 metal(vec2 p, vec2 quarter, float size){
  vec2 uv = p / size;
  return textureGrad(uMats2, quarter*.5 + abs(fract(uv*.5)*2. - 1.)*.49 + .005, dFdx(uv)*.5, dFdy(uv)*.5).rgb;
}
vec4 field(vec2 p){ return texture(uField, p / SIZE); }

/* Blocks laid in rows. x: 0 in a joint, 1 on a block. y: lean of its edge, up to
   the light or away. z: a number of its own for every block. */
vec3 laid(vec2 p, vec2 size, float shift, float gap){
  float row = floor(p.y / size.y);
  vec2 q = vec2(p.x + shift * size.x * mod(row, 2.), p.y);
  vec2 id = floor(q / size), f = q - id * size, r = size - f;
  float k = min(min(f.x, f.y), min(r.x, r.y));
  float lit = max(1. - f.y / (gap * 3.), 1. - f.x / (gap * 3.)), dim = max(1. - r.y / (gap * 3.), 1. - r.x / (gap * 3.));
  return vec3(smoothstep(gap * .35, gap, k), clamp(lit, 0., 1.) - clamp(dim, 0., 1.), hash(id + 3.7));
}

/* The painted face of one block: a patch of the rock, far enough in that a
   block shows brushwork and not a whole cobble. */
vec3 patch_(vec2 p, float id, float size){
  vec2 uv = p / size + vec2(fract(id * 7.13), fract(id * 3.71));
  return textureGrad(uRock, uv, dFdx(p) / size, dFdy(p) / size).rgb;
}

/* The walls of each place, and what grows, lies or shines along their tops. */
vec3 wall(vec2 p, float d, vec2 gd, float glow){
  const vec2 e = vec2(.55, 0.);
  const vec3 L = vec3(.33);
  vec3 b = vec3(1., 0., .5);
  float zoom = 52., id = 0.;
  if (uWall == 0) { b = laid(p, vec2(17., 8.5), .5, .62); zoom = 170.; }
  else if (uWall == 2) { b = laid(p, vec2(24., 12.), .5, .75); zoom = 190.; }
  else if (uWall == 4) { b = laid(p, vec2(24., 20.), 0., .6); zoom = 120.; }
  else if (uWall == 5) { b = laid(p, vec2(12., 6.), .5, .5); zoom = 150.; }
  if (zoom > 60.) id = b.z;
  vec3 c = patch_(p, id, zoom);
  vec2 lean = vec2(dot(c - patch_(p + e.xy, id, zoom), L), dot(c - patch_(p + e.yx, id, zoom), L)) * (zoom > 60. ? 9. : 5.);
  float deep = mix(1.6, .62, smoothstep(0., 15., d));
  if (uWall == 0) {                                        /* bank: big dressed bricks */
    c = mix(vec3(.30,.27,.50), c, .46) * (.78 + .46 * b.z);
  } else if (uWall == 1) {                                 /* ice: blue veins that catch the light */
    float v = abs(noise(p * .085 + 3.) + .5 * noise(p * .19) - .78);
    c += vec3(.10,.30,.42) * (1. - smoothstep(.0, .045, v)) * .55;
  } else if (uWall == 2) {                                 /* lab: great blocks, damp in the joints */
    c = mix(vec3(.27,.33,.40), c, .6) * (.80 + .40 * b.z);
    c = mix(c, vec3(.20,.44,.20), smoothstep(.45, .85, noise(p * .16) + .35 * (1. - b.x)) * .5);
  } else if (uWall == 3) {                                 /* treasury: marble with gold run into the cracks */
    c = patch_(p, .3, 120.);
    c = mix(vec3(.36,.27,.50), c, .5) * 1.05;
    float n = noise(p * .045) * 2.4 + noise(p * .13) * .9 + noise(p * .4) * .18;
    float v = abs(fract(n) - .5);
    c *= .82 + .36 * smoothstep(.0, .30, v);
    float g = 1. - smoothstep(.008, .034, v);
    c = mix(c, vec3(1.,.74,.28) * (.8 + .5 * noise(p * .9 + uTime * .3)), g * .9);
  } else if (uWall == 4) {                                 /* boiler room: riveted plates */
    c = mix(c, vec3(dot(metal(p, vec2(1,0), 30.), L)) * vec3(1.22,.86,.68), .72) * (.80 + .42 * b.z);
    c += vec3(.20,.07,.01) * smoothstep(.55, .85, noise(p * vec2(.30,.08) + 9.)) * .6;
    vec2 q = min(mod(p, vec2(24., 20.)), vec2(24., 20.) - mod(p, vec2(24., 20.))) - vec2(2.7);
    float n = length(q);
    c = mix(c, c * .4, 1. - smoothstep(.95, 1.5, n));
    c = mix(c, vec3(.96,.70,.50) * (.95 - .35 * n), 1. - smoothstep(.75, .98, n));
  } else {                                                 /* clock tower: narrow bricks, some of brass */
    c = mix(vec3(.26,.30,.46), c, .55) * (.76 + .48 * b.z);
    c = mix(c, vec3(.98,.70,.30) * (.5 + 1.1 * dot(c, L)), step(.91, b.z) * .9);
  }
  c *= uTint * deep;
  c *= 1. + clamp(dot(lean, vec2(.6, 1.)), -.4, .6);       /* the grain of the stone, lit from above */
  c *= mix(.34, 1., b.x) * (1. + .42 * b.y * b.x);
  /* Firelight rakes over the grain and glows in the joints. */
  vec2 k = vec2(4., 0.);
  vec2 to = vec2(texture(uLight, (p + k.xy) / SIZE).r - texture(uLight, (p - k.xy) / SIZE).r, texture(uLight, (p + k.yx) / SIZE).r - texture(uLight, (p - k.yx) / SIZE).r);
  c += vec3(1.,.50,.16) * clamp(-dot(lean, to) * 5., 0., .5) * glow;
  c += vec3(1.,.36,.10) * (1. - b.x) * glow * .30;
  /* Along the tops. */
  float top = smoothstep(.45, .8, gd.y), n = noise(vec2(p.x * .55, 3.)) * .65 + noise(vec2(p.x * 1.6, 9.)) * .35;
  if (uWall == 1) {
    float t = 1.1 + 2.6 * n;
    c = mix(c, mix(vec3(.62,.80,.98), vec3(.96,.99,1.), smoothstep(t, 0., d)), top * (1. - smoothstep(t - .35, t, d)));
  } else if (uWall == 2) {
    float t = .7 + 2.9 * n * n;
    c = mix(c, mix(vec3(.16,.42,.16), vec3(.52,.84,.30), smoothstep(t, 0., d) * (.6 + .5 * noise(p * 1.8))), top * (1. - smoothstep(t - .3, t, d)));
  } else if (uWall == 3) {
    c = mix(c, vec3(1.,.78,.30) * (1.12 - .32 * d) + .35 * smoothstep(.93, 1., sin(p.x * .35 - uTime * 1.5)), top * (1. - smoothstep(1.35, 1.6, d)));
  } else if (uWall == 4) {
    c = mix(c, vec3(.55,.30,.18) * (1.25 - .3 * d), top * (1. - smoothstep(1.2 + n, 1.6 + n, d)) * .8);
  } else {
    vec3 lip = uWall == 0 ? vec3(.80,.74,1.) : vec3(.72,.76,1.06);
    float seam = smoothstep(.0, .35, abs(mod(p.x, 10.) - 5.) * -1. + 4.95);
    c = mix(c, lip * (.98 - .18 * d) * mix(.6, 1., seam), top * (1. - smoothstep(1.7, 1.95, d)) * .72);
    c *= 1. - .35 * top * smoothstep(1.7, 2.0, d) * (1. - smoothstep(2.0, 3.6, d));
  }
  return c;
}

/* One material at one point. A: how far inside (0.5 = edge). f: which way the
   edge faces the light, 1 = towards it. d: cells below the surface. */
/* The powder grain nearest this point: distance, its own shade. */
vec2 grain;
vec4 paint(int m, vec2 p, vec4 cell, float A, float f, float d, vec2 gd, float heat, float glow){
  float rim = 1. - smoothstep(.5, .95, A);
  float up = max(f, 0.), down = max(-f, 0.);
  float wide = dot(gd, vec2(.45, .89));
  vec3 c; float al = 1.;
  if (m == STONE) {
    if (cell.a > 0.) {
      c = texture(uRock, p / 52.).rgb;
      c = vec3(.60, .66, .80) * (.55 + 1.5 * dot(c, vec3(.33)));
      c += vec3(.20,.21,.24) * up * rim; c *= 1. - .5 * down * rim;
    } else {
      c = wall(p, d, gd, glow);
      c += uTint * vec3(.13, .14, .20) * max(wide, 0.) * (1. - smoothstep(.6, 3.2, d));
      c += uTint * vec3(.26, .28, .38) * up * rim;
      c *= 1. - .5 * max(-wide, 0.) * (1. - smoothstep(.4, 5., d));
      c *= 1. - .45 * (1. - up) * rim;
      /* Soot stays where a fire or a blast has been. */
      float soot = texture(uLight, p / SIZE).a * (.55 + .7 * noise(p * .35));
      c = mix(c, vec3(.05,.035,.05), clamp(soot * (1. - smoothstep(3., 11., d)), 0., .82));
    }
  } else if (m == IRON || m == VAULT || m == SCRAP) {
    c = mats(p, vec2(0,1), m == SCRAP ? 9. : 26.) * (m == VAULT ? .82 : 1.02);
    c += vec3(.32,.36,.42) * up * rim; c *= 1. - .55 * down * rim;
  } else if (m == HEAVY) {
    c = metal(p, vec2(1,0), 24.) * 1.5;
    c += vec3(.26,.28,.38) * up * rim; c *= 1. - .6 * down * rim;
  } else if (m == COPPER) {
    c = metal(p, vec2(0,0), 22.) * 1.12;
    c += vec3(.42,.30,.20) * up * rim; c *= 1. - .5 * down * rim;
    c = mix(c, vec3(1.,.50,.14) * (1.05 + .2 * sin(uTime * 9. + p.x * .5)), cell.g * .75);
  } else if (m == GATE) {
    vec2 uv = p / 13.;
    c = textureGrad(uMats2, vec2(.505) + fract(uv)*.49, dFdx(uv)*.5, dFdy(uv)*.5).rgb * 1.12;
    c += vec3(.25) * up * rim; c *= 1. - .5 * down * rim;
  } else if (m == PLATE) {
    c = cell.g > .5 ? vec3(.30,.86,.42) : vec3(.95,.27,.27);
    c *= 1. + .35 * up * rim - .45 * down * rim;
  } else if (m == GLASS) {
    c = metal(p, vec2(0,1), 20.);
    float streak = smoothstep(.80, .93, c.r);
    c = c * 1.02 + .22 * streak;
    al = .34 + .45 * rim + .26 * streak;
  } else if (m == WOOD) {
    c = mats(p, vec2(0,0), 25.) * 1.08;
    c += vec3(.30,.20,.10) * up * rim; c *= 1. - .5 * down * rim;
  } else if (m == ICE) {
    c = mats(p, vec2(1,0), 30.) * vec3(.80,.95,1.08);
    c += vec3(.35) * up * rim + vec3(.12,.16,.18) * rim; al = .93;
  } else if (m == POWDER || m == SALT) {
    float s = grain.y;
    c = (m == SALT ? mix(vec3(.56,.80,.90), vec3(.88,.97,1.), s) : mix(vec3(.86,.17,.20), vec3(1.,.36,.30), s)) * (1.10 - .34 * smoothstep(.25, .85, grain.x));
    if (fract(s * 9.) < .12) c = mix(c, m == SALT ? vec3(1.) : vec3(1.,.78,.62), .7 * (1. - smoothstep(.25, .6, grain.x)));
    c *= mix(1.08, .70, smoothstep(0., 10., d));
    c += vec3(.25,.14,.10) * up * rim; c *= 1. - .35 * down * rim;
  } else if (m == GOLD) {
    c = mats(p, vec2(1,1), 17.) * mix(1.25, .85, smoothstep(0., 9., d));
    c += vec3(.38,.30,.10) * up * rim; c *= 1. - .4 * down * rim;
    float tw = fract(cell.b * 7. + uTime * .45);
    c += vec3(1.,.95,.7) * smoothstep(.965, 1., tw) * (1. - smoothstep(.1,.6, length(fract(p)-.5))) * 1.4;
  } else if (m == FUSE) {
    float tw = sin((p.x * .9 + p.y) * 2.6);
    c = mix(vec3(.63,.44,.24), vec3(.97,.86,.62), smoothstep(-.5, .6, tw));
    c *= mix(.42, 1., smoothstep(.52, .74, A));
  }
  if (m == WOOD || m == FUSE || m == POWDER || m == SALT) {
    c = mix(c, vec3(.13,.07,.06), smoothstep(.22, .6, heat) * (m == POWDER || m == SALT ? .2 : .85));
    c += vec3(1.,.40,.07) * smoothstep(.35, .95, heat) * (.35 + .9 * noise(p * 1.7 + vec2(0., uTime * 3.)));
  }
  return vec4(c, al);
}

vec4 skin(vec2 p){ return texture(uSkin, p / SIZE); }

/* Oil is thick and glossy, honey over treacle. Water is thin and quick. */
vec4 liquid(vec2 p, vec4 k, float aa, float d, float glow, float heat){
  bool oil = k.x > k.y;
  float v = max(k.x, k.y) + min(k.x, k.y) * .8;
  float edge = .150;
  float a = smoothstep(edge - .035 - aa * .04, edge + .035 + aa * .04, v);
  if (a <= 0.) return vec4(0.);
  vec2 e = vec2(.7, 0.);
  vec2 n = vec2(dot(skin(p + e.xy).xy, vec2(1.)) - dot(skin(p - e.xy).xy, vec2(1.)), dot(skin(p + e.yx).xy, vec2(1.)) - dot(skin(p - e.yx).xy, vec2(1.)));
  float slope = clamp(length(n) * 1.5, 0., 1.);
  n /= max(length(n), .02);
  float up = max(n.y, 0.);
  float in_ = smoothstep(edge, .62, v);
  float stir = k.z;
  vec3 c; float al;
  if (oil) {
    /* Slow folds, like syrup turning over. */
    vec2 q = p * .085 + vec2(0., uTime * .05);
    q += 1.6 * vec2(noise(q * 1.7 + uTime * .11), noise(q * 1.7 + vec2(7.3, -uTime * .13)));
    float f = noise(q * 2.3);
    float fold = 1. - abs(2. * f - 1.);
    c = mix(vec3(.44,.17,.035), vec3(.88,.47,.06), smoothstep(.15, .95, f) * mix(1., .55, smoothstep(2., 13., d)));
    c = mix(c, vec3(.27,.10,.03), smoothstep(3., 15., d) * .55);
    c += vec3(.55,.34,.08) * pow(fold, 7.) * .5;
    c = mix(c, vec3(.36,.14,.03), slope * (1. - up) * .55);
    c += vec3(1.,.84,.46) * slope * up * .55;
    float shine = smoothstep(.60, .92, slope * up) * smoothstep(.35, .75, noise(vec2(p.x * .22 - uTime * .25, p.y * .1)));
    c += vec3(1.,.96,.82) * shine * .75;
    c += vec3(1.,.40,.06) * k.a * .7;
    al = mix(.90, .985, in_);
  } else {
    vec2 q = p * .15 + vec2(uTime * .10, -uTime * .07);
    float a1 = noise(q * 1.6 + vec2(uTime * .35, 0.)), a2 = noise(q * 1.6 + vec2(3.7, -uTime * .31));
    float web = pow(1. - abs(a1 - a2), 9.);
    c = mix(vec3(.16,.60,.98), vec3(.04,.24,.66), smoothstep(0., 13., d));
    c += vec3(.35,.62,.62) * web * .34 * (1. - smoothstep(4., 14., d) * .6);
    c += vec3(.62,.80,.82) * slope * up * .8;
    c = mix(c, vec3(.03,.20,.56), slope * (1. - up) * .4);
    float bub = noise(p * .42 + vec2(0., -uTime * 3.)) * .6 + noise(p * .95 + vec2(uTime, -uTime * 4.)) * .4;
    float foam = smoothstep(.12, .8, stir) * (smoothstep(.52, .74, bub) * .55 + slope * .45);
    c = mix(c, vec3(.86,.96,1.), foam * .8);
    al = mix(.74, .90, in_);
  }
  c *= 1. + glow * (oil ? vec3(.45, .22, .10) : vec3(1.2, .72, .34));
  return vec4(c, al * a);
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = uOrg + px * uPer;
  ivec2 c0 = ivec2(floor(p));
  vec2 f = fract(p) - .5;
  vec3 wx = vec3(.5*(.5-f.x)*(.5-f.x), .75-f.x*f.x, .5*(.5+f.x)*(.5+f.x));
  vec3 wy = vec3(.5*(.5-f.y)*(.5-f.y), .75-f.y*f.y, .5*(.5+f.y)*(.5+f.y));
  vec3 dx = vec3(f.x-.5, -2.*f.x, f.x+.5), dy = vec3(f.y-.5, -2.*f.y, f.y+.5);
  float w[22]; for (int k = 0; k < 22; k++) w[k] = 0.;
  int ms[9]; vec4 cs[9]; float ws[9];
  float A = 0., fog = 0.; vec2 g = vec2(0.);
  grain = vec2(9., .5);
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
    int k = j*3+i;
    vec4 t = texelFetch(uGrid, clamp(c0 + ivec2(i-1, j-1), ivec2(0), ivec2(SIZE) - 1), 0);
    int m = int(t.r * 255. + .5);
    float q = wx[i]*wy[j];
    if (m == 15) fog += q;
    if ((m >= 7 && m <= 9) || m == 3 || m == 4 || m == 15) m = 0;
    ms[k] = m; cs[k] = t; ws[k] = q; w[m] += q;
    if (m == POWDER || m == SALT) {
      vec2 at = vec2(i-1, j-1) + (vec2(fract(t.b * 37.), fract(t.b * 91.)) - .5) * .8;
      float r = length(f - at) * (.8 + .5 * fract(t.b * 53.));
      if (r < grain.x) grain = vec2(r, t.b);
    }
    if (m > 0) { A += q; g += vec2(dx[i]*wy[j], wx[i]*dy[j]); }
  }
  int m1 = 0, m2 = 0; float b1 = 0., b2 = 0.;
  for (int k = 0; k < 9; k++) { int m = ms[k]; if (m > 0 && w[m] > b1) { b1 = w[m]; m1 = m; } }
  for (int k = 0; k < 9; k++) { int m = ms[k]; if (m > 0 && m != m1 && w[m] > b2) { b2 = w[m]; m2 = m; } }
  vec4 t1 = cs[4], t2 = cs[4]; float q1 = -1., q2 = -1.;
  for (int k = 0; k < 9; k++) {
    if (ms[k] == m1 && ws[k] > q1) { q1 = ws[k]; t1 = cs[k]; }
    if (ms[k] == m2 && ws[k] > q2) { q2 = ws[k]; t2 = cs[k]; }
  }

  vec4 fl = field(p);
  vec3 li = texture(uLight, p / SIZE).rgb;
  float glow = li.r * 1.6;

  /* A soft shadow on the room behind, away from the light. */
  float sh = texture(uLight, (p - vec2(3., 5.)) / SIZE).g;
  float sa = .50 * smoothstep(.05, .95, sh);
  o = vec4(vec3(.03,.015,.07) * sa, sa);

  float aa = uPer * .55;

  /* Nothing is known above the board: what drifts out of the top thins away. */
  float sky = smoothstep(-16., 0., p.y + 5. * noise(vec2(p.x * .3, uTime * 2.)) - 2.5);
  vec4 dye = uFluid > .5 ? texture(uDye, p / SIZE) : vec4(fl.r, fl.g, fl.b, fog);
  dye *= sky; fl.rgb *= sky;

  /* Gas: marsh green, curling, brighter where it thins out. */
  float ga = dye.a;
  if (ga > .015) {
    float n = noise(p * .20 + vec2(uTime * .22, uTime * .35)) * .6 + noise(p * .47 - vec2(uTime * .3, -uTime * .1)) * .4;
    float t = smoothstep(.03, .62, ga * (.55 + .9 * n));
    vec3 c = mix(vec3(.72,1.,.42), vec3(.16,.62,.36), smoothstep(.10, .85, ga));
    c += vec3(.35,.40,.12) * smoothstep(.62, .80, n) * (1. - ga * .5);
    c *= 1. + glow * vec3(1.1, .6, .2);
    float al = t * mix(.62, .74, n);
    o = vec4(c * al, al) + o * (1. - al);
  }

  vec4 sk = skin(p);
  if (p.y > -1. && max(sk.x, sk.y) > .08) {
    vec4 c = liquid(p, sk, aa, fl.a * 16., glow, fl.r);
    o = vec4(c.rgb * c.a, c.a) + o * (1. - c.a);
  }

  if (A > .3) {
    float d = fl.a * 16.;
    vec2 e = vec2(1.2, 0.);
    vec2 gd = vec2(field(p+e.xy).a - field(p-e.xy).a, field(p+e.yx).a - field(p-e.yx).a) * 16.;
    gd /= max(length(gd), .6);
    float face = dot(g / max(length(g), .001), normalize(vec2(.45, .89)));
    vec4 c = paint(m1, p, t1, A, face, d, gd, fl.r, glow);
    if (m2 > 0) c = mix(paint(m2, p, t2, A, face, d, gd, fl.r, glow), c, smoothstep(-aa, aa, (b1 - b2) * .5));
    c.rgb *= 1. + glow * vec3(1.5, .85, .35);
    c.a *= smoothstep(.5 - aa, .5 + aa, A);
    o = vec4(c.rgb * c.a, c.a) + o * (1. - c.a);
  }

  /* Smoke and steam, broken up by drifting noise. */
  float n0 = noise(p * .13 + vec2(uTime * .3, uTime * 1.1));
  float sm = clamp(dye.g * (.45 + n0) * 1.1, 0., .74), st = clamp(dye.b * (.45 + n0) * .9, 0., .62);
  o = vec4(mix(vec3(.17,.14,.22), vec3(.75,.42,.25), min(glow, 1.)) * sm, sm) + o * (1. - sm);
  o = vec4(vec3(.86,.92,1.) * st, st) + o * (1. - st);

  /* Flames look for heat a little below themselves, so they lick upwards. */
  float n1 = noise(vec2(p.x * .50, p.y * .32 + uTime * 8.));
  float n2 = noise(vec2(p.x * .20 + 7., p.y * .14 + uTime * 4.5));
  float h = uFluid > .5 ? max(texture(uDye, (p + vec2((n2 - .5) * 2.6, n1 * 2.2)) / SIZE).r, fl.r * .62)
    : max(field(p + vec2((n2 - .5) * 3.4, n1 * 3.0)).r, fl.r * .72);
  h *= sky;
  float fi = h * (.62 + .72 * n1);
  vec3 fc = mix(vec3(.90,.15,.03), vec3(1.,.47,.08), smoothstep(.16,.38,fi));
  fc = mix(fc, vec3(1.,.83,.28), smoothstep(.38,.62,fi));
  fc = mix(fc, vec3(1.,.98,.86), smoothstep(.68,.95,fi));
  float fa = smoothstep(.12, .32, fi) * .95;
  o = vec4(fc * fa, fa * .9) + o * (1. - fa);
  o.rgb += vec3(1.,.42,.12) * glow * .30 + vec3(1.,.85,.6) * li.b * .8;
  o = min(o, vec4(1.));
}`;

const SVERT = `#version 300 es
in vec2 pos; in vec2 uv; in vec4 tint; out vec2 vUv; out vec4 vT;
uniform vec4 uMap;
void main(){ vUv = uv; vT = tint; gl_Position = vec4(pos * uMap.xy + uMap.zw, 0., 1.); }`;
const SFRAG = `#version 300 es
precision mediump float;
in vec2 vUv; in vec4 vT; uniform sampler2D uSheet; out vec4 o;
void main(){ vec4 c = texture(uSheet, vUv); float hot = max(vT.r - 1., 0.);
  o = vec4(c.rgb * min(vT.rgb, vec3(1.)) + vec3(1.,.55,.2) * hot * c.a, c.a) * vT.a; }`;

let gl = null;
let cv = null;
let world; let sprite; let quad; let sbuf; let sheet;
let air = null;
const tex = {};
const U = {};
const where = {};                              // sprite name -> place on the sheet

const grid = new Uint8Array(W * H * 4);
const fieldPx = new Uint8Array(W * H * 4);
const lightPx = new Uint8Array(LW * LH * 4);
const heat = new Float32Array(W * H);
const smoke = new Float32Array(W * H);
const steam = new Float32Array(W * H);
const soot = new Float32Array(LW * LH);
const dist = new Uint8Array(W * H);
let la = new Float32Array(LW * LH * 3);
let lb = new Float32Array(LW * LH * 3);

const MAXQ = 3600;
const verts = new Float32Array(MAXQ * 6 * 8);
let nq = 0;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

function texture(unit, filter, wrap) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

function start() {
  world = program(VERT, WORLD);
  sprite = program(SVERT, SFRAG);
  for (const n of ['uGrid', 'uField', 'uLight', 'uRock', 'uMats', 'uMats2', 'uOrg', 'uRes', 'uPer', 'uTime', 'uTint', 'uDye', 'uSkin', 'uFluid', 'uWall']) U[n] = gl.getUniformLocation(world, n);
  U.uMap = gl.getUniformLocation(sprite, 'uMap');
  U.uSheet = gl.getUniformLocation(sprite, 'uSheet');
  quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  sbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
  gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  tex.grid = texture(0, gl.NEAREST, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  tex.field = texture(1, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  tex.light = texture(2, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, LW, LH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [unit, name] of [[3, 'rock'], [4, 'mats'], [6, 'mats2']]) {
    tex[name] = texture(unit, gl.LINEAR_MIPMAP_LINEAR, name === 'rock' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pics[name]);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  // The sprite sheet, packed in rows.
  if (!sheet) {
    sheet = document.createElement('canvas');
    sheet.width = 2048; sheet.height = 2048;
    const g = sheet.getContext('2d');
    let x = 8; let y = 8; let row = 0;
    for (const n of SPRITES) {
      const i = pics[n];
      if (x + i.width + 8 > sheet.width) { x = 8; y += row + 12; row = 0; }
      g.drawImage(i, x, y);
      where[n] = { u0: x / 2048, v0: y / 2048, u1: (x + i.width) / 2048, v1: (y + i.height) / 2048, w: i.width, h: i.height };
      x += i.width + 12; row = Math.max(row, i.height);
    }
  }
  tex.sheet = texture(5, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  air = createFluid(gl, program, VERT, quad);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

/** False when this browser has no WebGL 2. */
export function setup(canvas) {
  cv = canvas;
  gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return false;
  // Phones take the graphics chip away from apps in the background.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', start);
  start();
  return true;
}

export const sizeOf = (name) => where[name];

/** Queue a picture, in cells, centred on (x, y). r above 1 makes it glow hot. */
export function put(name, x, y, w, h, rot = 0, r = 1, g = 1, b = 1, a = 1) {
  if (nq >= MAXQ) return;
  const s = where[name];
  const c = Math.cos(rot); const n = Math.sin(rot);
  let o = nq++ * 48;
  for (const [i, j] of CORNERS) {
    const px = (i - 0.5) * w; const py = (j - 0.5) * h;
    verts[o++] = x + px * c - py * n; verts[o++] = y + px * n + py * c;
    verts[o++] = i ? s.u1 : s.u0; verts[o++] = j ? s.v1 : s.v0;
    verts[o++] = r; verts[o++] = g; verts[o++] = b; verts[o++] = a;
  }
}
const CORNERS = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]];

function flush(map) {
  if (!nq) return;
  gl.useProgram(sprite);
  gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts.subarray(0, nq * 48));
  [['pos', 2, 0], ['uv', 2, 8], ['tint', 4, 16]].forEach(([n, size, off]) => {
    const l = gl.getAttribLocation(sprite, n);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, 32, off);
  });
  gl.uniform1i(U.uSheet, 5);
  gl.uniform4f(U.uMap, ...map);
  gl.drawArrays(gl.TRIANGLES, 0, nq * 6);
  nq = 0;
}

export function calm() { heat.fill(0); smoke.fill(0); steam.fill(0); soot.fill(0); bursts.length = 0; if (air) air.calm(); }
/** A bellows blows: the smoke goes with it. */
export function gust(g) { if (air) air.gust(g); }

const bursts = [];
/** An explosion's flash and the smoke it leaves. */
export function burst(x, y, r) {
  bursts.push({ x: x / 4, y: y / 4, r: r / 4 + 2, t: 1 });
  if (air) air.hit(x, y, r * 1.15);
  for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) {
    const d = Math.hypot(i * 4 + 2 - x, j * 4 + 2 - y) / (r + 3);
    if (d < 1) soot[j * LW + i] = Math.min(1, soot[j * LW + i] + 0.75 * (1 - d * d));
  }
  const q = Math.min(14, r * 0.75) | 0;
  for (let j = -q; j <= q; j++) {
    for (let i = -q; i <= q; i++) {
      const cx = Math.round(x) + i; const cy = Math.round(y) + j;
      if (i * i + j * j > q * q || cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
      const k = 1 - (i * i + j * j) / (q * q + 1);
      const c = cy * W + cx;
      heat[c] = Math.max(heat[c], 0.5 + 0.7 * k);
      smoke[c] = Math.max(smoke[c], 0.75 * k);
    }
  }
}

let weights = {};                              // where each weight is: [x0, y0, x1, y1]

/** Turns the cells into the four pictures the shader reads. */
function prepare(s, dt) {
  const { mat, aux, shade, own } = s;
  const n = W * H;
  weights = {};
  const cool = Math.exp(-dt * 9);
  const thin = Math.exp(-dt * 1.5);
  const up = Math.min(0.9, dt * 26);
  for (let i = 0; i < n; i++) {
    const m = mat[i];
    const o = i * 4;
    const burning = aux[i] && (m === OIL || m === WOOD || m === FUSE || m === POWDER || m === SALT);
    grid[o] = m; grid[o + 1] = m === FIRE ? Math.min(255, aux[i] * 17) : burning || (m === COPPER && aux[i]) || (m === PLATE && s.plates[aux[i]].on) ? 255 : 0; grid[o + 2] = shade[i];
    grid[o + 3] = own[i] === 0 || own[i] === 255 ? 0 : 100;
    if (m === HEAVY && own[i]) {
      const b = weights[own[i]] || (weights[own[i]] = [W, H, 0, 0]);
      const x = i % W; const y = (i / W) | 0;
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
    }
    let h = heat[i] * cool;
    if (m === FIRE) h = Math.max(h, 0.62 + aux[i] * 0.035); else if (burning) h = Math.max(h, m === OIL ? 0.62 : 0.72);
    heat[i] = h > 1.2 ? 1.2 : h;
    const below = i + W < n ? i + W : i;
    let v = (smoke[i] + (smoke[below] - smoke[i]) * up) * thin;
    if (m === SMOKE) v = Math.max(v, 0.3);
    smoke[i] = v;
    v = (steam[i] + (steam[below] - steam[i]) * up) * thin;
    if (m === STEAM) v = Math.max(v, 0.5);
    steam[i] = v;
  }
  for (let k = 0; k < s.fly; k++) {
    if (s.fm[k] !== FIRE && !(s.fm[k] === OIL && s.fa[k])) continue;
    const x = s.fx[k] >> 8; const y = s.fy[k] >> 8;
    if (x >= 0 && y >= 0 && x < W && y < H) heat[y * W + x] = Math.max(heat[y * W + x], 0.95);
  }
  // Drops in the air are part of the liquid, and powder of the powder.
  for (let k = 0; k < s.fly; k++) {
    if (s.fm[k] === GOLD || s.fm[k] === FIRE) continue;
    const x = s.fx[k] >> 8; const y = s.fy[k] >> 8;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const o = (y * W + x) * 4;
    if (grid[o] === EMPTY || grid[o] === FIRE || grid[o] === SMOKE || grid[o] === STEAM) { grid[o] = s.fm[k]; grid[o + 1] = s.fa[k] ? 255 : 0; grid[o + 2] = s.fs[k]; grid[o + 3] = 0; }
  }
  for (const e of s.embers) {
    const x = e.x >> 8; const y = e.y >> 8;
    if (x >= 0 && y >= 0 && x < W && y < H) { heat[y * W + x] = 1.1; const o = (y * W + x) * 4; if (grid[o] === EMPTY) { grid[o] = FIRE; grid[o + 1] = 160; } }
  }
  // Trays are drawn as pictures, so that they can swing.
  for (const g of s.gads) if (g.type === 'tilt') for (const i of tiltCells(g, g.side)) grid[i * 4] = EMPTY;
  // A shut vault keeps its gold to itself: steel either side of the door.
  for (const v of s.vaults) {
    if (v.open) continue;
    for (let y = v.y; y < v.y + v.h; y++) for (let x = v.x; x < v.x + v.w; x++) if (mat[y * W + x] === GOLD) grid[(y * W + x) * 4] = VAULT;
  }
  // Cells to the nearest air, two passes.
  for (let i = 0; i < n; i++) {
    const m = mat[i];
    if (m === EMPTY || m === FIRE || m === STEAM || m === SMOKE || m === GAS) { dist[i] = 0; continue; }
    const x = i % W;
    let d = 45;
    if (i >= W) { d = Math.min(d, dist[i - W] + 3); if (x) d = Math.min(d, dist[i - W - 1] + 4); if (x < W - 1) d = Math.min(d, dist[i - W + 1] + 4); }
    if (x) d = Math.min(d, dist[i - 1] + 3);
    dist[i] = d;
  }
  for (let i = n - 1; i >= 0; i--) {
    let d = dist[i];
    if (!d) continue;
    const x = i % W;
    if (i < n - W) { d = Math.min(d, dist[i + W] + 3); if (x) d = Math.min(d, dist[i + W - 1] + 4); if (x < W - 1) d = Math.min(d, dist[i + W + 1] + 4); }
    if (x < W - 1) d = Math.min(d, dist[i + 1] + 3);
    dist[i] = d;
  }
  // Heat, softened a little so flames are not made of squares.
  la.fill(0);
  for (let i = 0; i < n; i++) {
    const x = i % W; const y = (i / W) | 0;
    const l = x ? heat[i - 1] : 0; const r = x < W - 1 ? heat[i + 1] : 0;
    const t = y ? heat[i - W] : 0; const b = y < H - 1 ? heat[i + W] : 0;
    const o = i * 4;
    fieldPx[o] = Math.min(255, (heat[i] * 0.46 + (l + r + t + b) * 0.155) * 255);
    fieldPx[o + 1] = smoke[i] * 255;
    fieldPx[o + 2] = steam[i] * 255;
    fieldPx[o + 3] = Math.min(255, dist[i] * 5.3);
    const q = ((y >> 2) * LW + (x >> 2)) * 3;
    if (heat[i] > 0.4 && soot[q / 3] < 0.6) soot[q / 3] += heat[i] * dt * 0.018;
    la[q] += mat[i] === COPPER && aux[i] ? 0.09 : heat[i] / 9;
    if (dist[i]) la[q + 1] += 1 / 16;
  }
  for (let k = bursts.length - 1; k >= 0; k--) {
    const b = bursts[k];
    b.t -= dt * 4.5;
    if (b.t <= 0) { bursts.splice(k, 1); continue; }
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
      const d = Math.hypot(x - b.x, y - b.y) / b.r;
      if (d < 1.6) { const v = b.t * (1.6 - d); la[(y * LW + x) * 3] += v * 0.7; la[(y * LW + x) * 3 + 2] += v * v * 0.35; }
    }
  }
  for (let r = 0; r < 4; r++) {
    const wide = r & 1;
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) for (let c = 0; c < 3; c++) {
      const i = (y * LW + x) * 3 + c;
      const a = wide ? (x ? i - 3 : i) : (y ? i - LW * 3 : i);
      const b = wide ? (x < LW - 1 ? i + 3 : i) : (y < LH - 1 ? i + LW * 3 : i);
      lb[i] = la[i] * 0.4 + (la[a] + la[b]) * 0.3;
    }
    [la, lb] = [lb, la];
  }
  for (let i = 0; i < LW * LH; i++) for (let c = 0; c < 3; c++) lightPx[i * 4 + c] = Math.min(255, la[i * 3 + c] * 255);
  for (let i = 0; i < LW * LH; i++) lightPx[i * 4 + 3] = soot[i] * 255;
}

function upload(unit, t, w, h, data) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
}

/**
 * cam: { x, y } the cell at the top left of the screen, per = cells per canvas
 * pixel. behind() and front() queue sprites with put().
 */
export function draw(s, { cam, per, time, dt, flow, tint, wall, behind, front }) {
  if (!gl || gl.isContextLost()) return;
  prepare(s, dt);
  upload(0, tex.grid, W, H, grid);
  upload(1, tex.field, W, H, fieldPx);
  upload(2, tex.light, LW, LH, lightPx);
  air.step(flow, dt, time);
  gl.viewport(0, 0, cv.width, cv.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const sx = 2 / (cv.width * per);
  const sy = 2 / (cv.height * per);
  const map = [sx, -sy, -1 - cam.x * sx, 1 + cam.y * sy];
  nq = 0;
  behind();
  flush(map);
  gl.useProgram(world);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  const l = gl.getAttribLocation(world, 'a');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  ['uGrid', 'uField', 'uLight', 'uRock', 'uMats'].forEach((n, k) => gl.uniform1i(U[n], k));
  gl.uniform1i(U.uMats2, 6);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, air.dye || tex.field); gl.uniform1i(U.uDye, 7);
  gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, air.skin); gl.uniform1i(U.uSkin, 8);
  gl.uniform1f(U.uFluid, air.on ? 1 : 0);
  gl.uniform1i(U.uWall, wall);
  gl.uniform2f(U.uOrg, cam.x, cam.y);
  gl.uniform2f(U.uRes, cv.width, cv.height);
  gl.uniform1f(U.uPer, per);
  gl.uniform1f(U.uTime, time % 600);
  gl.uniform3f(U.uTint, ...tint);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  for (const [x0, y0, x1, y1] of Object.values(weights)) put('p-weight', (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, x1 - x0 + 1.6, y1 - y0 + 1.6);
  front();
  // Gold in the air is coins, turning as they fly.
  for (let k = 0; k < s.fly; k++) {
    if (s.fm[k] !== GOLD) continue;
    const t = s.fs[k];
    const z = 2.1 + (t & 3) * 0.45;
    const turn = ((s.tick >> 2) + t) & 3;
    const name = turn === 0 ? 'coin1' : turn === 2 ? 'coin3' : 'coin2';
    const p = where[name];
    put(name, s.fx[k] / 256, s.fy[k] / 256, (z * p.w) / p.h, z, (t & 15) * 0.4);
  }
  flush(map);
}
