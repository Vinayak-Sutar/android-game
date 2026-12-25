// Air that moves. Smoke, steam, gas and the heat of the flames drift in a small
// fluid solver on the graphics chip, so they curl round corners, billow out of
// explosions and are pushed about by the bellows.
//
// Pictures only: what burns and what floats where is decided in sim.js, cell by
// cell, the same way every time. The fluid is fed from those cells and never
// feeds back. Without float textures it switches itself off and gl.js falls back
// to simpler smoke.
//
// Also here: the surface of oil and water, as one smooth skin over their cells.

import { W, H } from './sim.js';

const DW = W * 2;                              // colour is finer than wind
const DH = H * 2;
const ROUNDS = 14;                             // pressure passes a frame
const HITS = 4;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uGrid;
const vec2 S = vec2(${W}., ${H}.);
int mat(ivec2 c){ return int(texelFetch(uGrid, clamp(c, ivec2(0), ivec2(S) - 1), 0).r * 255. + .5); }
bool solid(ivec2 c){ int m = mat(c); return m != 0 && !(m >= 7 && m <= 9) && m != 15; }
out vec4 o;
`;

const WIND = `${HEAD}
uniform sampler2D uVel, uDye;
uniform float uDt, uTime;
uniform vec4 uHit[${HITS}];                    // x, y, radius, push
uniform vec4 uGust[2];                         // the box a bellows blows through
uniform vec2 uGustV[2];
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
vec2 vel(vec2 p){ return texture(uVel, p / S).xy; }
float curl(vec2 p){ return vel(p + vec2(1,0)).y - vel(p - vec2(1,0)).y - vel(p + vec2(0,1)).x + vel(p - vec2(0,1)).x; }
void main(){
  vec2 p = gl_FragCoord.xy;
  o = vec4(0.);
  if (solid(ivec2(p))) return;
  vec2 v = vel(p - vel(p) * uDt) * exp(-uDt * 1.3);
  vec4 d = texture(uDye, p / S);
  v.y -= (d.r * 210. + d.g * 16. + d.b * 46. + d.a * 14.) * uDt;
  /* Spin that the coarse grid would lose is put back. */
  float c = curl(p);
  vec2 g = vec2(abs(curl(p + vec2(1,0))) - abs(curl(p - vec2(1,0))), abs(curl(p + vec2(0,1))) - abs(curl(p - vec2(0,1))));
  g /= length(g) + .001;
  v += vec2(g.y, -g.x) * c * 7. * uDt;
  float any = min(1., d.r + d.g + d.b + d.a);
  v += (vec2(noise(p * .11 + vec2(uTime * .9, 0.)), noise(p * .11 + vec2(40., uTime * .8))) - .5) * 60. * any * uDt;
  for (int k = 0; k < ${HITS}; k++) {
    vec2 e = p - uHit[k].xy; float r = length(e) / max(uHit[k].z, .01);
    if (r < 1.) v += e / (length(e) + .5) * uHit[k].w * (1. - r * r);
  }
  for (int k = 0; k < 2; k++) {
    vec4 b = uGust[k];
    if (p.x > b.x && p.x < b.z && p.y > b.y && p.y < b.w) v = mix(v, uGustV[k], .5);
  }
  float l = length(v); if (l > 230.) v *= 230. / l;
  o = vec4(v, 0., 0.);
}`;

const DIV = `${HEAD}
uniform sampler2D uVel;
vec2 v(ivec2 c){ return solid(c) ? vec2(0.) : texelFetch(uVel, clamp(c, ivec2(0), ivec2(S) - 1), 0).xy; }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  o = vec4(.5 * (v(c + ivec2(1,0)).x - v(c - ivec2(1,0)).x + v(c + ivec2(0,1)).y - v(c - ivec2(0,1)).y), 0., 0., 0.);
}`;

const PRESS = `${HEAD}
uniform sampler2D uP, uDiv;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  float me = texelFetch(uP, c, 0).r, sum = 0.;
  ivec2 e[4] = ivec2[4](ivec2(1,0), ivec2(-1,0), ivec2(0,1), ivec2(0,-1));
  for (int k = 0; k < 4; k++) {
    ivec2 q = c + e[k];
    bool out_ = q.x < 0 || q.y < 0 || q.x >= int(S.x) || q.y >= int(S.y);
    sum += out_ ? 0. : solid(q) ? me : texelFetch(uP, q, 0).r;
  }
  o = vec4((sum - texelFetch(uDiv, c, 0).r) * .25, 0., 0., 0.);
}`;

const GRAD = `${HEAD}
uniform sampler2D uP, uVel;
float me;
float pr(ivec2 c){ return solid(c) ? me : texelFetch(uP, clamp(c, ivec2(0), ivec2(S) - 1), 0).r; }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  o = vec4(0.);
  if (solid(c)) return;
  me = texelFetch(uP, c, 0).r;
  vec2 v = texelFetch(uVel, c, 0).xy - .5 * vec2(pr(c + ivec2(1,0)) - pr(c - ivec2(1,0)), pr(c + ivec2(0,1)) - pr(c - ivec2(0,1)));
  if (solid(c + ivec2(1,0))) v.x = min(v.x, 0.); if (solid(c - ivec2(1,0))) v.x = max(v.x, 0.);
  if (solid(c + ivec2(0,1))) v.y = min(v.y, 0.); if (solid(c - ivec2(0,1))) v.y = max(v.y, 0.);
  o = vec4(v, 0., 0.);
}`;

/* r heat, g smoke, b steam, a gas */
const DYE = `${HEAD}
uniform sampler2D uVel, uDye;
uniform float uDt;
uniform vec4 uHit[${HITS}];
void main(){
  vec2 p = gl_FragCoord.xy * .5;
  vec2 q = p - texture(uVel, p / S).xy * uDt;
  vec4 d = texture(uDye, q / S) * exp(-uDt * vec4(5.6, .85, 1.1, 4.5));
  /* What the cells right here give off. */
  vec2 b = p - .5; ivec2 c = ivec2(floor(b)); vec2 f = fract(b);
  vec4 s = vec4(0.);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec4 t = texelFetch(uGrid, clamp(c + ivec2(i, j), ivec2(0), ivec2(S) - 1), 0);
    int m = int(t.r * 255. + .5);
    float w = (i == 0 ? 1. - f.x : f.x) * (j == 0 ? 1. - f.y : f.y);
    if (m == 7) s += w * vec4(.35 + t.g * .75, .10, 0., 0.);
    else if (m == 8) s.b += w * .62;
    else if (m == 9) s.g += w * .34;
    else if (m == 15) s.a += w;
    else if (t.g > .5 && (m == 2 || m == 3 || m == 6 || m == 12 || m == 16)) s += w * vec4(m == 3 ? .80 : .88, .06, 0., 0.);
  }
  d.r = max(d.r, s.r);
  d.g = min(1.1, max(d.g, s.g * .8) + s.g * uDt * 1.2);
  d.b = min(1., max(d.b, s.b));
  d.a = min(1., d.a + s.a * uDt * 6.5);
  if (s.a > .5) d.a = max(d.a, s.a * .55);
  for (int k = 0; k < ${HITS}; k++) {
    if (uHit[k].w <= 0.) continue;
    float r = length(p - uHit[k].xy) / max(uHit[k].z * .62, .01);
    if (r < 1.) { d.r = max(d.r, 1.25 - .5 * r); d.g = max(d.g, .85 * (1. - r * r)); }
  }
  if (solid(ivec2(p))) d *= .55;
  o = d;
}`;

/* r oil, g water, b how much it is moving, a oil on fire. Each cell is a small
   round blob; blobs that touch run together. */
const SKIN = `${HEAD}
uniform sampler2D uOld;
uniform float uDt;
void main(){
  vec2 p = gl_FragCoord.xy * .5; ivec2 c = ivec2(floor(p));
  vec2 t = vec2(0.); float lit = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 e = vec2(c + ivec2(i, j)) + .5 - p; float r = dot(e, e) / 3.7;
    if (r >= 1.) continue;
    vec4 g = texelFetch(uGrid, clamp(c + ivec2(i, j), ivec2(0), ivec2(S) - 1), 0);
    int m = int(g.r * 255. + .5); float k = (1. - r) * (1. - r);
    if (m == 3) { t.x += k; lit += k * step(.5, g.g); } else if (m == 4) t.y += k;
  }
  t = min(t / 3., 1.); lit = min(lit / 3., 1.);
  vec4 was = texelFetch(uOld, ivec2(gl_FragCoord.xy), 0);
  vec2 k = mix(vec2(1. - exp(-uDt * 15.)), vec2(1. - exp(-uDt * 60.)), step(was.xy, t));
  vec2 n = was.xy + (t - was.xy) * k;
  n = mix(n, t, step(abs(t - n), vec2(.012)));
  float stir = max(was.b * exp(-uDt * 2.6) - .004, min(1., 1.5 * (abs(t.x - was.x) + abs(t.y - was.y))));
  o = vec4(n, stir, mix(was.a, lit, 1. - exp(-uDt * 9.)));
}`;

export function createFluid(gl, program, vert, quad) {
  const float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const UNIT = 9;                              // texture units below this belong to gl.js
  const target = (w, h, exact) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (exact) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, ok };
  };
  const pair = (w, h, exact) => { const a = [target(w, h, exact), target(w, h, exact)]; return { get now() { return a[0]; }, get next() { return a[1]; }, flip() { a.reverse(); }, all: a }; };
  const skin = pair(DW, DH, true);
  let vel; let dye; let press; let div;
  let on = float;
  if (on) {
    vel = pair(W, H); dye = pair(DW, DH); press = pair(W, H); div = target(W, H);
    on = [vel, dye, press].every((q) => q.all.every((a) => a.ok)) && div.ok;
  }
  const make = (src, names) => {
    const p = program(vert, src);
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u, a: gl.getAttribLocation(p, 'a') };
  };
  const skinP = make(SKIN, ['uGrid', 'uOld', 'uDt']);
  const P = on ? {
    wind: make(WIND, ['uGrid', 'uVel', 'uDye', 'uDt', 'uTime', 'uHit', 'uGust', 'uGustV']),
    div: make(DIV, ['uGrid', 'uVel']), press: make(PRESS, ['uGrid', 'uP', 'uDiv']),
    grad: make(GRAD, ['uGrid', 'uP', 'uVel']), dye: make(DYE, ['uGrid', 'uVel', 'uDye', 'uDt', 'uHit']),
  } : null;

  function pass(prog, to, inputs, rest) {
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, to.w, to.h);
    gl.uniform1i(prog.u.uGrid, 0);
    Object.entries(inputs).forEach(([n, from], k) => {
      gl.activeTexture(gl.TEXTURE0 + UNIT + k);
      gl.bindTexture(gl.TEXTURE_2D, from.t);
      gl.uniform1i(prog.u[n], UNIT + k);
    });
    if (rest) rest(prog.u);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(prog.a);
    gl.vertexAttribPointer(prog.a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let hits = [];
  let gusts = [];
  let wipe = false;
  const hitV = new Float32Array(HITS * 4);
  const gustB = new Float32Array(8);
  const gustV = new Float32Array(4);

  return {
    get on() { return on; },
    get dye() { return on ? dye.now.t : null; },
    get skin() { return skin.now.t; },
    /** An explosion shoves the air away. */
    hit(x, y, r) { hits.push([x, y, r, Math.min(190, 70 + r * 6)]); if (hits.length > HITS) hits.shift(); },
    gust(g) { gusts.push({ g, t: 0.4 }); },
    calm() { wipe = true; hits = []; gusts = []; },
    /** dt: how much time passed for the world, less in slow motion. real: on the clock. */
    step(dt, real, time) {
      gl.disable(gl.BLEND);
      if (wipe) {
        wipe = false;
        gl.clearColor(0, 0, 0, 0);
        for (const t of [...skin.all, ...(on ? [...vel.all, ...dye.all, ...press.all] : [])]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.clear(gl.COLOR_BUFFER_BIT); }
      }
      pass(skinP, skin.next, { uOld: skin.now }, (u) => gl.uniform1f(u.uDt, Math.max(real, 0.004)));
      skin.flip();
      if (on) {
        const h = Math.min(0.034, Math.max(dt, 0.0005));
        hitV.fill(0); gustB.fill(0); gustV.fill(0);
        hits.forEach((q, k) => hitV.set(q, k * 4));
        gusts = gusts.filter((q) => q.t > 0).slice(-2);
        gusts.forEach(({ g }, k) => {
          const far = g.x + g.dir * g.reach;
          gustB.set([Math.min(g.x, far), g.y - g.tall / 2, Math.max(g.x, far), g.y + g.tall / 2], k * 4);
          gustV.set([g.dir * 170, 0], k * 2);
        });
        pass(P.wind, vel.next, { uVel: vel.now, uDye: dye.now }, (u) => {
          gl.uniform1f(u.uDt, h); gl.uniform1f(u.uTime, time % 600);
          gl.uniform4fv(u.uHit, hitV); gl.uniform4fv(u.uGust, gustB); gl.uniform2fv(u.uGustV, gustV);
        });
        vel.flip();
        pass(P.div, div, { uVel: vel.now });
        for (let k = 0; k < ROUNDS; k++) { pass(P.press, press.next, { uP: press.now, uDiv: div }); press.flip(); }
        pass(P.grad, vel.next, { uP: press.now, uVel: vel.now }); vel.flip();
        pass(P.dye, dye.next, { uVel: vel.now, uDye: dye.now }, (u) => { gl.uniform1f(u.uDt, h); gl.uniform4fv(u.uHit, hitV); });
        dye.flip();
        for (const q of gusts) q.t -= dt;
        hits = [];
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.BLEND);
    },
  };
}
