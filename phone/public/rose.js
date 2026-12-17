// HQ living rose (from ROSE v2): Claude orange, blooms open at launch, follows the pointer, rings on send. WebGL2, no libraries, everything computed on the GPU.
// A parametric 3D bloom. Per frame:
//  1 depth pass of the petals (half resolution)
//  2 petal skin: soft translucent surface, front layer only
//  3 fine particles on the surface; those hidden behind a petal are dimmed, so the
//    light seems to pass through. Sparks leave the petal edges, dust floats in the room
//    (not around the rose: it keeps no sparkles).
//  4 HDR bloom chain, then tonemap into a dark room with a faint floor reflection.
// States: uEnergy (think), uAmp (real voice amplitude), uHold (a card waits for him).
// One canvas for the whole window: the rose glides between the centre and the side.
// Five forms share every pass: the rose (Claude: loose petals that let go and drift down, light running out through
// its veins), a faceted crystal with a lattice inside (Codex), a medusa with ribbon tentacles (GLM), a dandelion clock
// whose seeds ride off on the wind (Free) and a four-point sparkle with a twin in orbit (Gemini). A switch is a
// morph: the points scatter, travel and gather into the new form while the palette crossfades; a bloom pulse marks
// the landing. A small companion form can orbit the main one.
const SHARED = `
const float PI = 3.14159265;
uniform float uTime, uSpin, uTilt, uYaw, uBreath, uR, uEnergy, uAmp, uSparkT, uHold, uOpen, uPulse;
uniform float uThink; // thinking time: the integral of uEnergy. A speed that rises with thinking goes in as
                      // uTime * base + uThink * extra, never uTime * (base + uEnergy * extra): with uTime in the
                      // thousands, that product jumps by thousands of radians while uEnergy ramps (the medusa spasm)
uniform float uFormA, uFormB, uMorph, uT0, uT1;
uniform vec3 uCore, uPink, uDeep, uHot;
uniform vec2 uC, uRes;
const float ZC = 0.56;
const float D = 4.6;
float hash(float n){ return fract(sin(n * 127.1) * 43758.5453); }
vec3 rosePoint(float x, float t){
  float wave = sin(uTime * 0.42 - t * 0.21);
  float p = (PI * 0.5) * exp(-t / (8.0 * PI));
  p *= 1.0 + uBreath * wave + uAmp * 0.05;
  // Opening: a closed bud at launch, inner petals first, the outer ones last.
  float oe = clamp(uOpen * 1.45 - t / (23.0 * PI) * 0.45, 0.0, 1.0);
  oe = oe * oe * (3.0 - 2.0 * oe);
  p *= mix(0.18, 1.0, oe);
  x *= mix(0.42, 1.0, oe);
  float ch = sin(15.0 * t) / 170.0 + sin(4.0 * t + 1.3) * x * x * 0.012;
  float m = mod(3.6 * t, 2.0 * PI);
  float k = 1.0 - m / PI;
  float u = 1.0 - k * k * k * k * 0.5 + ch;
  float xx = x * x - x;
  float y = 2.0 * xx * xx * sin(p);
  float sp = sin(p), cp = cos(p);
  float r = u * (x * sp + y * cp);
  float h = u * (x * cp - y * sp);
  return vec3(r * cos(t), r * sin(t), h);
}
vec3 toView(vec3 P){
  vec3 q = P - vec3(0.0, 0.0, ZC);
  float c = cos(uSpin), s = sin(uSpin);
  q.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  float ct = cos(uTilt), st = sin(uTilt);
  q = vec3(q.x, ct * q.y + st * q.z, -st * q.y + ct * q.z);
  float cy = cos(uYaw), sy = sin(uYaw);
  return vec3(cy * q.x + sy * q.z, q.y, -sy * q.x + cy * q.z);
}
vec2 toPx(vec3 q){ return uC + q.xy * (D / (D - q.z)) * uR; }
vec3 rosePointN(float x, float t, out vec3 N){
  vec3 P = rosePoint(x, t);
  vec3 a = rosePoint(max(x - 0.012, 0.0), t);
  vec3 b = rosePoint(x, t + 0.012);
  N = normalize(cross(P - a, b - P) + 1e-5);
  return P;
}
#define CORE uCore
#define PINK uPink
#define DEEP uDeep
#define HOT uHot
// An integer hash for positions: the sine hash clumps into streaks when it places hundreds of thousands of points.
float uh(float s, uint k){
  uint v = floatBitsToUint(s) * 747796405u + k * 2891336453u;
  v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  v = (v >> 22u) ^ v;
  return float(v) / 4294967295.0;
}
float easeS(float k){ k = clamp(k, 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }

// Across the strip: the inverse of a trapezoid's CDF (ramps o at both ends), so where two turns of the strip overlap
// their points add up to the same density as everywhere else: no stripes.
float gTrap(float x, float o){
  float k = o / (2.0 * (1.0 - o)), m = 2.0 * o * (1.0 - o);
  return x < k ? sqrt(m * x) : x > 1.0 - k ? 1.0 - sqrt(m * (1.0 - x)) : x * (1.0 - o) + o * 0.5;
}
// The rose is seen from above, like a flower on a table. The other forms stand up to face the viewer: they turn
// about their own axis (uSpin), then lean back (STAND) so that axis reads as up on screen.
const float STAND = 0.68;
// wind: added after the lean, so it keeps its direction on screen while the form turns (x right, y/z up and out).
vec3 standUpW(vec3 local, vec3 wind){
  float c = cos(uSpin), s = sin(uSpin);
  local.xy = vec2(c * local.x - s * local.y, s * local.x + c * local.y);
  float ca = cos(STAND), sa = sin(STAND);
  local = vec3(local.x, ca * local.y + sa * local.z, -sa * local.y + ca * local.z) + wind;
  local.xy = vec2(c * local.x + s * local.y, -s * local.x + c * local.y); // toView spins the world back
  return local + vec3(0.0, 0.0, 0.56);
}
vec3 standUp(vec3 local){ return standUpW(local, vec3(0.0)); }

// Codex: a quartz-like crystal, six flat faces and two points, wound as one spiral strip (like the petals).
// look: x = edge light, y = pattern, z = gather, w = 1 (drawn as skin).
const float SEC = PI / 3.0;
vec3 crystalPoint(float x, float t, out vec4 look){
  float turns = (uT1 - uT0) / (2.0 * PI);
  float u = (t - uT0) / (uT1 - uT0);
  float s = clamp(u + (x - 0.5) * 1.1 / turns, 0.0, 1.0);
  float lat = 1.0 - 2.0 * s;
  float oe = easeS(uOpen * 1.4 - abs(lat) * 0.4);
  float prof = lat > 0.0 ? clamp((1.0 - lat) / 0.42, 0.0, 1.0) : clamp((1.0 + lat) / 0.30, 0.0, 1.0);
  float th = t + uEnergy * 0.32 * sin(lat * 2.6 + uTime * 0.9); // thinking: the layers turn against each other
  float fm = mod(th, SEC) - 0.5 * SEC;
  float poly = cos(0.5 * SEC) / cos(fm);
  float swell = 1.0 + uBreath * 0.6 * sin(uTime * 0.42) + uAmp * 0.05;
  float R = 0.36 * prof * poly * swell * mix(0.3, 1.0, oe);
  float z = lat * 0.84 * mix(0.35, 1.0, oe);
  float edge = smoothstep(0.90, 1.0, abs(fm) / (0.5 * SEC));
  float ridge = max(1.0 - smoothstep(0.0, 0.03, abs(lat - 0.56)), 1.0 - smoothstep(0.0, 0.03, abs(lat + 0.70)));
  // rows of code: short dashes that flicker on and off, and one scan line running down the stone
  float row = floor(lat * 30.0);
  float col = floor(th * 2.9);
  float on = step(0.42, hash(row * 13.1 + col * 7.7 + floor(uTime * 0.7 + hash(row) * 9.0)));
  float scan = exp(-pow((lat - (1.0 - 2.0 * fract(uTime * 0.09))) * 12.0, 2.0));
  look = vec4(max(edge, ridge), 0.16 + 0.6 * on + 1.3 * scan, 1.9, 1.0);
  return standUp(vec3(R * cos(th), R * sin(th), z));
}

// GLM: a medusa. The first half of the strip is the bell (crown to scalloped margin); the rest are ribbon tentacles
// and four frilled oral arms that hang and drift (particles only: look.w far below 0.5 keeps them out of the skin and
// cuts the skin's in-between triangles to them at once, instead of a half-drawn sheet from the margin to the tentacles).
const float UB = 0.5;
float beat(){ return pow(0.5 + 0.5 * sin(uTime * 1.7 + uThink * 1.4), 3.0); } // a quick squeeze, a slow release
// One point of the bell: s runs from the crown (0) to the margin (1), t is the angle round the axis.
vec3 medusaBell(float s, float t, float oe, float sq, out vec4 look){
  float phi = s * mix(0.5, 1.74, oe);
  float squeeze = sq * (0.05 + 0.11 * s * s) - uAmp * 0.05 * s;
  float rad = 0.68 * (1.0 - squeeze) * (1.0 + 0.04 * sin(8.0 * t) * smoothstep(0.72, 1.0, s));
  float r = rad * sin(phi);
  float h = 0.50 * cos(phi) * (1.0 + squeeze * 0.5);
  float margin = smoothstep(0.86, 1.0, s);
  float canal = smoothstep(0.93, 1.0, 1.0 - abs(fract(t * 2.0 / PI) - 0.5) * 2.0) * smoothstep(0.1, 0.4, s);
  float wave = 0.55 + 0.45 * sin(s * 24.0 - uTime * 1.8);
  look = vec4(max(margin, canal * 0.8), wave, 1.3 + 0.8 * (1.0 - s), 1.0);
  return standUp(vec3(r * cos(t), r * sin(t), 0.30 + h));
}
vec3 medusaPoint(float x, float t, out vec4 look){
  float turns = (uT1 - uT0) / (2.0 * PI);
  float u = (t - uT0) / (uT1 - uT0);
  float oe = easeS(uOpen * 1.3 - u * 0.3);
  float sq = beat();
  if (u < UB) {
    // The strip's turns overlap a little (gTrap keeps the overlap's density even) and fold back past the crown and
    // the margin, as the sparkle's do: the margin is whole all the way round. A plain clamp left it a helix, a step
    // in the rim where the strip ended that showed as a tear when the bell turned (2026-12-12).
    float bt = turns * UB, wd = 1.3 / bt, step1 = (1.0 + wd) / bt;
    float s = u / UB * (1.0 + wd) + (gTrap(x, (wd - step1) / wd) - 1.0) * wd;
    return medusaBell(1.0 - abs(1.0 - abs(s)), t, oe, sq, look);
  }
  float w = x; // along the tentacle (the points are spread evenly over x); the angle picks the tentacle and the side
  float thick = fract((u - UB) / (1.0 - UB) * 5.0) - 0.5;
  float a = t / (2.0 * PI) * 16.0;
  float k = floor(a);
  float lc = fract(a);
  bool oral = mod(k, 4.0) < 0.5;
  float ang = (k + 0.5) / 16.0 * 2.0 * PI;
  vec2 dir = vec2(cos(ang), sin(ang));
  float drift = uTime * 0.45 + uThink * 0.7;
  float L = (oral ? 0.66 : 0.98) * mix(0.12, 1.0, oe);
  float root = oral ? 0.10 : 0.64 * (1.0 - sq * 0.12);
  vec2 sway = vec2(sin(drift + k * 1.7 + w * 3.4), cos(drift * 0.8 + k * 2.3 + w * 2.7)) * (oral ? 0.10 : 0.17) * pow(w, 1.35);
  vec2 c = dir * root * (1.0 - (oral ? 0.2 : 0.42) * w) + sway;
  float z = (oral ? 0.28 : 0.24) - w * L + sq * 0.05 * w;
  float width = oral ? 0.075 * (1.0 - 0.55 * w) * (1.0 + 0.45 * sin(w * 22.0 + drift * 2.0)) : 0.013 * (1.0 - 0.6 * w);
  float tw = w * (oral ? 9.0 : 5.0) + k + drift * 0.5;
  vec3 across = vec3(-dir.y * cos(tw), dir.x * cos(tw), sin(tw));
  float bead = pow(0.5 + 0.5 * sin(w * 58.0 - uTime * 2.6 + k * 1.3), 6.0);
  look = vec4(smoothstep(0.4, 1.0, 1.0 - abs(lc - 0.5) * 2.0), 0.7 + 1.3 * bead, (oral ? 2.6 : 3.4) * (1.0 - 0.55 * w), -20.0);
  return standUp(vec3(c, z) + across * (lc - 0.5) * width * 2.0 + vec3(dir, 0.0) * thick * 0.012);
}

// Free: a dandelion clock, the wild flower nobody pays for. A small seed head on a thin stem, 150 parachute seeds
// around it; now and then a seed lets go, rights itself (parachute up), rides the wind off screen and fades, and a new
// one unfurls in its place. Thinking raises the wind. Points only, except the seed head (look.w = 1; the rest sit far
// below 0.5 so no half-drawn skin joins the head to the stem).
const float DHZ = 0.24;    // the head's height on the axis; the light sits there (PALETTES axis)
const float DUC = 0.04;    // share of the strip on the seed head
const float DUS = 0.05;    // ... and on the stem; the rest are the seeds
const float NSEED = 150.0, NFIL = 12.0;
// One seed k: lc picks the piece (stalk, or one of the filaments), x runs along it from the head outward.
vec3 dandelionSeed(float k, float lc, float x, float oe, float puff, out vec4 look, out vec3 N){
  float zf = mix(0.97, -0.80, (k + 0.5) / NSEED) + (hash(k * 2.3) - 0.5) * 0.03;
  float az = k * 2.3999632 + (hash(k * 1.7) - 0.5) * 0.35;
  vec3 dir = vec3(sqrt(max(1.0 - zf * zf, 0.0)) * vec2(cos(az), sin(az)), zf);
  float fly = 0.0, grow = 1.0, fade = 1.0, f = 0.0;
  vec3 wind = vec3(0.0);
  if (hash(k * 7.31) < 0.14) { // one in seven seeds cycles: flight, an empty spot, a new seed unfurling
    float ph = fract(uSparkT * (0.026 + 0.022 * hash(k * 3.7)) + hash(k * 5.1));
    if (ph < 0.6) {
      f = ph / 0.6;
      fly = easeS(f * 2.2);
      float g = pow(f, 1.35) * (1.25 + 0.9 * hash(k * 9.1));
      wind = vec3(0.95 + 0.5 * (hash(k * 4.9) - 0.5), 0.80, 0.42) * g
           + vec3(sin(f * 6.0 + k), cos(f * 4.6 + k * 1.3), sin(f * 5.2 + k * 0.7)) * 0.07 * f;
      fade = 1.0 - smoothstep(0.5, 1.0, f);
    } else grow = easeS((ph - 0.6) / 0.25);
  }
  vec3 A = normalize(mix(dir, vec3(0.0, 0.0, 1.0), fly));
  vec3 e1 = normalize(cross(dir, vec3(0.0, 0.0, 1.0))); // stays square to A while the seed rights itself
  vec3 e2 = cross(A, e1);
  vec3 O = vec3(0.0, 0.0, DHZ) + dir * (0.06 + 0.22 * fly) * puff;
  float BL = 0.32 * grow * mix(0.45, 1.0, oe) * puff;
  vec3 local;
  if (lc < 0.24) { // the seed and its beak: a short dark spindle, then a fine stalk
    float ang = lc / 0.24 * 6.0 * PI;
    float wd = x < 0.3 ? 0.010 * sin(PI * x / 0.3) : 0.0015;
    local = O + A * x * BL + (e1 * cos(ang) + e2 * sin(ang)) * wd * grow;
    look = vec4(0.0, (x < 0.3 ? 0.4 : 0.8) * fade, 0.7, -20.0);
  } else { // the parachute: filaments fanning out from the tip, curving open like an umbrella
    float j = floor((lc - 0.24) / 0.76 * NFIL);
    float phi = (j + 0.6 * hash(k * 4.3)) / NFIL * 2.0 * PI + (hash(j * 3.1 + k) - 0.5) * 0.35
              + uEnergy * 0.16 * sin(uTime * 3.1 + k + j * 1.7) + uAmp * 0.2 * sin(uTime * 9.0 + j);
    float al = mix(0.18, 1.08, oe * grow) + 0.14 * fly;
    float a = al * (0.55 + 0.30 * x);
    float L = 0.23 * grow * mix(0.5, 1.0, oe) * puff;
    local = O + A * BL + (A * cos(a) + (e1 * cos(phi) + e2 * sin(phi)) * sin(a)) * x * L;
    look = vec4(max(smoothstep(0.55, 1.0, x), 0.6 * fly) * fade, (0.78 + 0.22 * sin(x * 31.0 + k)) * fade, 1.2, -20.0);
  }
  vec3 P = standUpW(local, wind);
  N = normalize(P - standUp(vec3(0.0, 0.0, DHZ)) + 1e-5);
  return P;
}
vec3 dandelionPoint(float x, float t, out vec4 look, out vec3 N){
  float u = (t - uT0) / (uT1 - uT0);
  float oe = easeS(uOpen * 1.3 - u * 0.3);
  float puff = 1.0 + uBreath * 0.5 * sin(uTime * 0.42) + uAmp * 0.06;
  vec3 H = vec3(0.0, 0.0, DHZ);
  if (u < DUC) { // the seed head: a small sphere, latitude across the strip, longitude along it
    float th = x * PI, ph = u / DUC * 2.0 * PI;
    look = vec4(0.0, 0.6, 0.9, 1.0);
    vec3 d = vec3(sin(th) * cos(ph), sin(th) * sin(ph), cos(th));
    vec3 P = standUp(H + d * 0.066 * mix(0.6, 1.0, oe) * puff);
    N = normalize(P - standUp(H) + 1e-5);
    return P;
  }
  if (u < DUC + DUS) { // the stem: a thin tube bowing down to the floor, fading as it goes
    float ang = fract((u - DUC) / DUS * 7.0) * 2.0 * PI;
    float w = x * mix(0.3, 1.0, oe);
    vec3 c = vec3(0.07 * sin(w * 2.4), 0.025 * w, DHZ - 0.06 - w * 1.06);
    vec3 tg = normalize(vec3(0.168 * cos(w * 2.4), 0.025, -1.06));
    vec3 b1 = normalize(cross(tg, vec3(0.0, 1.0, 0.0))), b2 = cross(tg, b1);
    look = vec4(0.0, 0.55 * (1.0 - 0.8 * x), 0.9, -20.0);
    vec3 P = standUp(c + (b1 * cos(ang) + b2 * sin(ang)) * 0.0075);
    N = normalize(standUp(c + b1 * cos(ang) + b2 * sin(ang)) - standUp(c) + 1e-5);
    return P;
  }
  float v = (u - DUC - DUS) / (1.0 - DUC - DUS) * NSEED;
  return dandelionSeed(min(floor(v), NSEED - 1.0), fract(v), x, oe, puff, look, N);
}

// Gemini: the four-point sparkle of its mark, as a bevelled solid that faces the viewer and sways slowly from side to
// side so its depth shows: four arms with a ridge down each, concave sides, its outline drawn in light. Light runs out
// from the heart along the arms and the tips glint in turn; a small twin sparkle orbits it, tied to the heart by a
// ribbon of light (the twins). One evaluation per point, with its own normal. The twin and the ribbon are points only:
// their look.w sits far below 0.5, so the skin's in-between triangles to them are cut at once instead of smearing.
const float GUS = 0.90, GUT = 0.955;      // the strip: the star, then the twin, then the ribbon
const float GP = 0.66;                    // the outline's exponent: below 1 the sides turn concave and the tips sharpen
const vec3 GSZ = vec3(0.60, 0.19, 0.80);  // half sizes: across, depth (at the heart), up
// A sparkle in its own frame (x across, y depth, z up): the surface N(x,z)^2 + (y/depth)^2 = 1, N the star outline's
// own norm. w runs from the top tip (1) to the bottom tip (-1); psi goes round each slice, x moving evenly across the
// back face, then back across the front (so no line crowds). The poles are the tips. Out: the normal n, and rho (1 on
// the outline).
vec3 sparkle(float w, float psi, vec3 sz, float p, out vec3 n, out float rho){
  float zc = w * (0.35 + 0.65 * abs(w)); // more of the strip on the waist, where the side arms are
  float zp = pow(abs(zc), p);
  float f = fract(psi / (2.0 * PI));
  float xa = pow(max(1.0 - zp, 0.0), 1.0 / p) * (abs(4.0 * f - 2.0) - 1.0); // x / half width
  rho = min(pow(pow(abs(xa), p) + zp, 1.0 / p), 1.0);
  vec3 P = vec3(sz.x * xa, sz.y * sqrt(max(1.0 - rho * rho, 0.0)) * (f < 0.5 ? 1.0 : -1.0), sz.z * zc);
  vec2 g = sign(vec2(xa, zc)) * pow(max(abs(vec2(xa, zc)), vec2(1e-4)), vec2(p - 1.0)) / sz.xz * pow(max(rho, 1e-4), 2.0 - p);
  n = normalize(vec3(g.x, P.y / (sz.y * sz.y), g.y) + 1e-6);
  return P;
}
float gPulse(float r){ return pow(0.5 + 0.5 * sin(r * 11.0 - uTime * 1.5 - uThink * 2.6), 6.0); }
// Edge light: the outline, the ridge down each arm, and a glint on each tip (its own phase, so they twinkle in turn).
float gEdge(vec3 P, float rho, vec3 sz){
  vec2 a = abs(P.xz) / sz.xz;
  float tip = smoothstep(0.5, 1.0, max(a.x, a.y));
  float arm = a.x > a.y ? (P.x > 0.0 ? 0.0 : 2.0) : (P.z > 0.0 ? 1.0 : 3.0);
  float glint = tip * tip * (0.5 + 0.5 * sin(uTime * 1.9 + uThink * 2.0 + arm * 2.4));
  float ridge = 1.0 - smoothstep(0.0, 0.022 * sz.z / GSZ.z, min(abs(P.x), abs(P.z)));
  return max(max(smoothstep(0.9, 1.0, rho) * 0.8, ridge * 0.45), glint);
}
// The sparkle's own frame to the form's: undo the form's turn so the face stays to the viewer (the sway shows depth).
vec3 gLocal(vec3 F){ float c = cos(uSpin), s = sin(uSpin); return vec3(c * F.x + s * F.y, -s * F.x + c * F.y, F.z); }
vec3 gTurn(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
vec3 gTwin(){ // the twin's centre: a slow orbit round the waist, in front and behind, quicker while thinking
  float a = uTime * 0.30 + uThink * 1.1;
  return vec3(1.0 * cos(a), 0.62 * sin(a), 0.24 + 0.06 * sin(uTime * 0.37 + uThink * 0.5));
}
vec3 starPoint(float x, float t, out vec4 look, out vec3 N){
  float u = (t - uT0) / (uT1 - uT0);
  float swell = 1.0 + uBreath * 0.6 * sin(uTime * 0.42) + uAmp * 0.05;
  vec3 n, F;
  if (u < GUS) {
    float turns = (uT1 - uT0) / (2.0 * PI) * GUS;
    float wd = 1.3 / turns, step1 = (1.0 + wd) / turns; // band width, and its advance per turn (less: they overlap)
    float s = u / GUS * (1.0 + wd) + (gTrap(x, (wd - step1) / wd) - 1.0) * wd;
    s = 1.0 - abs(1.0 - abs(s)); // past a tip it folds back over the surface: no gap, no pile on the point
    float oe = easeS(uOpen * 1.3 - 0.3 * abs(1.0 - 2.0 * s)); // a round bud of light whose arms reach out and sharpen
    vec3 sz = GSZ * vec3(mix(0.3, 1.0, oe), 1.0, mix(0.3, 1.0, oe)) * swell;
    float rho;
    F = sparkle(1.0 - 2.0 * s, t, sz, mix(2.0, GP, oe), n, rho);
    look = vec4(gEdge(F, rho, sz), 0.55 + 1.7 * gPulse(length(F.xz) / 0.8), 1.0 + 0.6 * rho, 1.0);
    float sway = 0.42 * sin(uTime * 0.21 + uThink * 0.25);
    F = gTurn(F, sway); n = gTurn(n, sway);
  } else if (u < GUT) {
    float v = (u - GUS) / (GUT - GUS);
    float oe = easeS(uOpen * 1.4 - 0.4);
    vec3 sz = GSZ * 0.27 * mix(0.2, 1.0, oe) * swell;
    float rho;
    F = sparkle(1.0 - 2.0 * x, v * 18.0 * PI, sz, GP, n, rho);
    look = vec4(0.3 + 0.7 * gEdge(F, rho, sz), 0.9 + 1.4 * gPulse(0.5), 2.2, -20.0);
    float spin = 0.9 * sin(uTime * 0.45 + uThink * 0.7); // the twin sways on its own, quicker
    F = gTurn(F, spin) + gTwin() * mix(0.4, 1.0, oe); n = gTurn(n, spin);
  } else { // the ribbon: a thin twisted band from the heart to the twin, packets of light running along it
    float w = x;
    float lc = fract((u - GUT) / (1.0 - GUT) * 7.0);
    vec3 C = gTwin(), dir = normalize(C);
    vec3 S0 = dir * 0.10, S1 = C - dir * 0.09;
    vec3 M = (S0 + S1) * 0.5 + vec3(0.0, 0.0, 0.14);
    vec3 tg = normalize(mix(M - S0, S1 - M, w) + 1e-5);
    vec3 b1 = normalize(cross(tg, vec3(0.0, 0.0, 1.0)) + 1e-5), b2 = cross(tg, b1);
    float tw = w * 9.0 + uTime * 0.8;
    vec3 across = b1 * cos(tw) + b2 * sin(tw);
    float oe = easeS(uOpen * 1.5 - 0.5);
    F = mix(S0, mix(mix(S0, M, w), mix(M, S1, w), w) + across * (lc - 0.5) * 0.028, oe);
    n = cross(tg, across);
    float bead = pow(0.5 + 0.5 * sin(w * 24.0 - uTime * 2.3 - uThink * 3.2), 8.0);
    look = vec4(0.25 * bead, (0.45 + 2.4 * bead) * oe * smoothstep(0.0, 0.25, w), 2.2, -20.0);
  }
  vec3 P = standUp(gLocal(F));
  N = normalize(standUp(gLocal(F + n)) - P + 1e-5);
  return P;
}
// Sparks leave from the tips: the top and bottom ones, and the two at the waist.
vec3 starEdge(float t, out vec3 N){
  float k = floor(hash(t * 1.9) * 4.0), h = hash(t * 2.3), h2 = hash(t * 2.9);
  float w = k < 1.5 ? (k < 0.5 ? 1.0 : -1.0) * (0.86 + 0.14 * h) : (h - 0.5) * 0.06;
  float psi = k < 1.5 ? h2 * 2.0 * PI : (k < 2.5 ? 0.0 : PI) + (h2 - 0.5) * 0.5;
  vec3 n; float rho;
  vec3 F = gTurn(sparkle(w, psi, GSZ, GP, n, rho), 0.42 * sin(uTime * 0.21 + uThink * 0.25));
  vec3 P = standUp(gLocal(F));
  N = normalize(P - standUp(vec3(0.0)) + 1e-5);
  return P;
}

vec4 roseLook(float xs, float tt){
  float vein = 0.58 + 0.42 * sin(tt * 64.0 + sin(xs * 3.1 + tt) * 2.2);
  vein *= 0.8 + 0.2 * sin(tt * 23.0 - xs * 5.0);
  return vec4(smoothstep(0.972, 1.0, xs), vein, 1.0 + 1.3 * pow(1.0 - xs, 1.6), 1.0);
}
vec3 formPoint(float f, float x, float t, out vec4 look){
  if (f < 1.5) return crystalPoint(x, t, look);
  return medusaPoint(x, t, look);
}
// A point of a form with its normal; the rose takes its own path, so it renders exactly as before.
vec3 formN(float f, float x, float t, out vec3 N, out vec4 look){
  if (f < 0.5) { look = roseLook(x, t); return rosePointN(x, t, N); }
  if (f > 3.5) return starPoint(x, t, look, N);       // these two bring their own normals: one evaluation per point
  if (f > 2.5) return dandelionPoint(x, t, look, N);
  vec4 l2;
  vec3 P = formPoint(f, x, t, look);
  vec3 a = formPoint(f, max(x - 0.012, 0.0), t, l2);
  vec3 b = formPoint(f, x, t + 0.012, l2);
  N = normalize(cross(P - a, b - P) + 1e-5);
  return P;
}
// Where sparks leave a form: petal rims, the crystal's vertical edges, the medusa's margin, the dandelion's fluff,
// the sparkle's points.
vec3 edgePoint(float f, float t, out vec3 N){
  vec4 l;
  if (f < 0.5) return rosePointN(1.0, t, N);
  if (f > 3.5) return starEdge(t, N);
  if (f > 2.5) return dandelionSeed(floor(hash(t * 3.3) * NSEED), 0.24 + 0.76 * hash(t * 5.7), 1.0, 1.0, 1.0, l, N);
  if (f < 1.5) return formN(f, 0.5, floor(t / SEC + 0.5) * SEC + 0.001, N, l);
  // the margin, all the way round
  float oe = easeS(uOpen * 1.3 - UB * 0.3), sq = beat();
  vec3 P = medusaBell(1.0, t, oe, sq, l);
  N = normalize(cross(P - medusaBell(0.988, t, oe, sq, l), medusaBell(1.0, t + 0.012, oe, sq, l) - P) + 1e-5);
  return P;
}
`;

const MESH_VS = `#version 300 es
precision highp float;
in vec2 aXT;
${SHARED}
out float vZ; out vec3 vN; out vec3 vP; out float vX; out float vT; out float vRimF; out float vKeep;
void main(){
  vec3 N; vec4 look;
  vec3 P = formN(uFormA, aXT.x, aXT.y, N, look);
  float keep = look.w;
  if (uMorph > 0.0) {
    vec3 NB; vec4 lookB;
    vec3 PB = formN(uFormB, aXT.x, aXT.y, NB, lookB);
    float e = easeS(uMorph);
    P = mix(P, PB, e); N = normalize(mix(N, NB, e) + 1e-5); look = mix(look, lookB, e);
    keep = uMorph < 0.5 ? keep : lookB.w;
  }
  vec3 q = toView(P);
  vZ = q.z; vP = P; vX = aXT.x; vT = aXT.y; vRimF = look.x; vKeep = keep;
  vec3 qn = toView(P + N * 0.1) - q; vN = normalize(qn);
  vec2 px = toPx(q);
  gl_Position = vec4(px / uRes * 2.0 - 1.0, clamp(-q.z / 4.0, -1.0, 1.0), 1.0);
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
in float vZ; in float vKeep; out vec4 o;
void main(){ if (vKeep < 0.5) discard; o = vec4(vZ, 0.0, 0.0, 1.0); }`;

const SKIN_FS = `#version 300 es
precision highp float;
in float vZ; in vec3 vN; in vec3 vP; in float vX; in float vT; in float vRimF; in float vKeep;
uniform float uSkin, uRoseW;
uniform vec3 uCore, uPink, uDeep, uSkinLook;
out vec4 o;
#define CORE uCore
#define PINK uPink
#define DEEP uDeep
void main(){
  if (vKeep < 0.5) discard;
  float d = length(vP - CORE);
  float fall = 1.0 / (1.0 + d * d * 13.0);
  float ndv = abs(vN.z);
  float fres = pow(1.0 - ndv, 2.6);
  float rim = mix(vRimF, smoothstep(0.86, 1.0, vX), uRoseW);
  float key = 0.5 + 0.5 * dot(vN, normalize(vec3(-0.45, 0.62, 0.64)));
  float body = 0.0035 + 0.55 * fall * fall * fall + 0.05 * fall * fall;
  vec3 c = mix(DEEP, PINK, clamp(fall * 2.0, 0.0, 1.0)) * body * (0.55 + 0.9 * key) * uSkinLook.x;
  c += PINK * fres * (0.002 + 0.09 * fall) * uSkinLook.y;
  c += PINK * rim * rim * (0.0025 + 0.10 * fall) * uSkinLook.z;
  o = vec4(c * uSkin, 1.0);
}`;

const DOT_VS = `#version 300 es
precision highp float;
in vec4 aP;
${SHARED}
uniform sampler2D uDepth;
uniform float uDpr, uGain, uDot, uDepthScale, uOccK, uDissolve;
uniform vec3 uDust;
out vec3 vCol;
void main(){
  float x = aP.x, t = aP.y, s = aP.z, kind = aP.w;
  vec3 P; vec3 N = vec3(0.0, 0.0, 1.0);
  float fade = 1.0; float inten = 1.0; float sizeK = 1.0;
  vec3 col;
  if (kind < 0.5) {
    float wt = 0.016 * sin(uTime * 0.21 + s * 40.0) * (1.0 + uEnergy * 3.0);
    float wx = 0.007 * sin(uTime * 0.33 + s * 91.0);
    float tt = t + wt;
    float xs = clamp(x + wx, 0.0, 1.0);
    // The rose keeps its rim-heavy seeds; the other forms spread the same seeds evenly over themselves.
    vec2 even = vec2(clamp(uh(s, 1u) + wx, 0.0, 1.0), mix(uT0, uT1, uh(s, 2u)) + wt);
    vec4 look;
    P = formN(uFormA, uFormA < 0.5 ? xs : even.x, uFormA < 0.5 ? tt : even.y, N, look);
    float lift = 0.0;
    if (uMorph > 0.0) {
      vec3 NB; vec4 lookB;
      vec3 PB = formN(uFormB, uFormB < 0.5 ? xs : even.x, uFormB < 0.5 ? tt : even.y, NB, lookB);
      float e = easeS((uMorph - 0.55 * uh(s, 15u)) / 0.45); // staggered: the old form thins as the new one fills in
      lift = sin(PI * e);
      vec3 dir = normalize(vec3(uh(s, 4u), uh(s, 5u), uh(s, 6u)) - 0.5 + 1e-4);
      P = mix(P, PB, e);
      vec3 rel = (P - CORE) * (1.0 + 0.6 * lift) + dir * lift * (0.12 + 0.30 * uh(s, 13u)); // out, round, and back in
      float sw = lift * (2.2 + 1.4 * uh(s, 14u)); // a vortex around the light, not a fog
      float cs = cos(sw), sn = sin(sw);
      P = CORE + vec3(cs * rel.x - sn * rel.y, sn * rel.x + cs * rel.y, rel.z);
      N = normalize(mix(N, NB, e) + 1e-5);
      look = mix(look, lookB, e);
    }
    // Codex: a share of the points draw the lattice inside the stone, data running along its lines.
    float lat = (uFormA > 0.5 && uFormA < 1.5 ? 1.0 - easeS(uMorph) : 0.0) + (uFormB > 0.5 && uFormB < 1.5 ? easeS(uMorph) : 0.0);
    if (lat > 0.0 && uh(s, 7u) < 0.16) {
      vec3 g = floor(vec3(uh(s, 8u), uh(s, 9u), uh(s, 10u)) * vec3(5.0, 5.0, 9.0)) - vec3(2.0, 2.0, 4.0);
      float along = uh(s, 11u) * 4.0 - 2.0;
      float ax = uh(s, 12u);
      if (ax < 0.34) g.x = along; else if (ax < 0.67) g.y = along; else g.z = along * 2.0;
      float zl = g.z * 0.15;
      float pr = zl > 0.0 ? clamp((0.84 - zl) / (0.84 * 0.42), 0.0, 1.0) : clamp((0.84 + zl) / (0.84 * 0.30), 0.0, 1.0);
      float sp = uTime * 0.05; // the lattice turns slowly inside its stone
      vec2 gxy = g.xy * 0.075 * pr * mix(0.3, 1.0, easeS(uOpen * 1.4));
      vec3 LP = standUp(vec3(cos(sp) * gxy.x - sin(sp) * gxy.y, sin(sp) * gxy.x + cos(sp) * gxy.y, zl * mix(0.35, 1.0, easeS(uOpen * 1.4))));
      float packet = pow(0.5 + 0.5 * sin(along * 7.0 - uTime * 3.2 + hash(s * 53.0) * 6.0), 10.0);
      P = mix(P, LP, lat);
      look = mix(look, vec4(0.0, 0.7 + 3.2 * packet, 2.4, 1.0), lat);
    }
    // Claude: seven loose petals rest on the outer rim. Now and then one lets go, tumbles and flutters down past the
    // table while it fades, then grows back in its place (thinking makes them go more often).
    float rw = (uFormA < 0.5 ? 1.0 - easeS(uMorph) : 0.0) + (uFormB < 0.5 ? easeS(uMorph) : 0.0);
    float petalVis = 1.0, loose = 0.0, petalEdge = 0.0;
    if (rw > 0.0 && uh(s, 16u) < 0.035) {
      float k = floor(uh(s, 17u) * 7.0);
      float ph = fract(uSparkT * (0.012 + 0.010 * hash(k * 3.7)) + hash(k * 5.1)); // a 45-80 s cycle; about two in the air at once
      float tk = uT1 - (0.35 + 2.6 * hash(k * 2.9)) * PI; // somewhere on the outer turns
      vec3 Nr;
      vec3 R0 = rosePointN(0.965, tk, Nr);
      vec3 e1 = normalize(rosePoint(0.965, tk + 0.02) - R0 + 1e-5);
      vec3 e2 = normalize(cross(Nr, e1) + 1e-5);
      float a = uh(s, 18u) * 2.0 * PI, rr = sqrt(uh(s, 19u));
      float tip = 1.0 - 0.35 * max(cos(a), 0.0); // a petal, not an egg: narrower toward its outer end
      vec3 lp = e1 * cos(a) * rr * 0.15 + e2 * sin(a) * rr * 0.095 * tip - Nr * 0.05 * rr * rr; // cupped
      petalEdge = smoothstep(0.8, 1.0, rr);
      vec3 PP = R0 + lp;
      vec3 NP = Nr;
      float f = clamp(ph / 0.3, 0.0, 1.0);
      if (ph < 0.3) {
        vec3 ax = normalize(vec3(hash(k * 6.1) - 0.5, hash(k * 7.3) - 0.5, 0.35) + 1e-4);
        float ang = f * (4.5 + 3.5 * hash(k * 8.3)) * (0.6 + 0.4 * f);
        float ca = cos(ang), sa = sin(ang);
        lp = lp * ca + cross(ax, lp) * sa + ax * dot(ax, lp) * (1.0 - ca); // the tumble
        NP = Nr * ca + cross(ax, Nr) * sa + ax * dot(ax, Nr) * (1.0 - ca);
        vec3 away = normalize(vec3(R0.xy, 0.0) + 1e-4);
        vec3 path = away * (0.2 + 0.95 * f) * easeS(f * 1.6) + vec3(0.0, 0.0, -0.8 * f * f)
                  + vec3(sin(f * 7.0 + k), cos(f * 5.3 + k * 1.7), 0.4 * sin(f * 9.0 + k)) * 0.07 * f; // flutter
        PP = R0 + path + lp;
        petalVis = 1.0 - smoothstep(0.6, 1.0, f);
        loose = smoothstep(0.0, 0.08, f); // in the air it carries its own light, away from the heart
      } else petalVis = easeS((ph - 0.3) / 0.2); // grows back on the rim, then rests
      float wgt = rw * smoothstep(0.85, 1.0, uOpen); // not during the launch bloom
      P = mix(P, PP, wgt); N = normalize(mix(N, NP, wgt) + 1e-5);
      look = mix(look, vec4(0.85, 1.15, 1.5, 1.0), wgt);
      petalVis = mix(1.0, petalVis, wgt);
      loose *= wgt;
    }
    P += N * (hash(s * 3.1) - 0.5) * 0.013;
    float arrive = clamp(uOpen * 1.5 - hash(s * 5.3) * 0.5, 0.0, 1.0);
    arrive = arrive * arrive * (3.0 - 2.0 * arrive);
    if (arrive < 1.0) {
      vec3 dir = normalize(vec3(hash(s * 1.3) - 0.5, hash(s * 2.7) - 0.5, hash(s * 4.1) - 0.5) + 1e-4);
      vec3 rel = mix(dir * (0.7 + 1.2 * hash(s * 9.1)), P - CORE, arrive);
      float sw = (1.0 - arrive) * (2.4 + 2.0 * hash(s * 6.7));
      float c = cos(sw), sn = sin(sw);
      P = CORE + vec3(c * rel.x - sn * rel.y, sn * rel.x + c * rel.y, rel.z);
    }
    float d = length(P - CORE);
    float fall = 1.0 / (1.0 + d * d * 12.0);
    float rim = look.x;
    vec3 L = normalize(CORE - P);
    float diff = 0.2 + 0.8 * abs(dot(N, L));
    vec3 Nv = normalize(toView(P + N * 0.1) - toView(P));
    float key = 0.45 + 0.55 * max(dot(Nv, normalize(vec3(-0.45, 0.62, 0.64))), 0.0);
    float tw = 0.70 + 0.30 * sin(uTime * (0.6 + 1.2 * hash(s * 7.7)) + s * 200.0);
    float h1 = hash(s * 17.3);
    float grain = 0.30 + 2.6 * h1 * h1 * h1 * h1;
    vec3 qs = toView(P);
    float side = mix(0.10, 1.3, smoothstep(-0.95, 0.75, qs.y * 0.8 - qs.x * 0.42));
    float vein = look.y;
    float heart = 7.0 * fall * fall * fall * (1.0 - 0.8 * lift);
    float gather = look.z;
    inten = (0.014 * key * side + (heart + 0.17 * fall * key) * diff * gather) * grain * tw * vein;
    inten += rim * (0.17 * side * side + 6.0 * fall * fall) * (0.5 + 0.5 * key) * tw;
    col = mix(mix(DEEP * 2.2, PINK, 0.35), PINK, clamp(fall * 3.0 + rim * 0.75, 0.0, 1.0));
    col = mix(col, HOT, clamp((fall - 0.5) * 1.5, 0.0, 1.0));
    // Gemini: its mark's gradient across the sparkle, blue low on the left, rose high on the right, violet between.
    float gw = (uFormA > 3.5 ? 1.0 - easeS(uMorph) : 0.0) + (uFormB > 3.5 && uMorph > 0.0 ? easeS(uMorph) : 0.0);
    if (gw > 0.0) {
      float diag = dot(qs.xy - toView(CORE).xy, vec2(0.7071)) / 0.9;
      col *= mix(vec3(1.0), mix(vec3(0.45, 0.85, 1.5), vec3(1.45, 0.75, 0.95), smoothstep(-0.9, 0.9, diag)), gw);
    }
    inten *= mix(0.22, 1.0, arrive); // dim while in flight: a swirl, not a fog over the screen
    inten *= 1.0 - 0.45 * lift;
    // Claude: light runs out through the veins from the heart, a slow heartbeat (quicker while thinking).
    if (rw > 0.0) {
      float vw = pow(0.5 + 0.5 * sin(d * 17.0 - uTime * 1.25 - uThink * 2.2), 10.0);
      inten += rw * vw * (0.05 * side + 1.1 * fall) * vein * tw;
    }
    inten += loose * (0.07 + 0.32 * petalEdge) * tw * (0.7 + 0.6 * h1);
    inten *= petalVis;
    // A ring of light runs out through the petals when a message leaves or a reply lands.
    float ring = uPulse < 1.0 ? exp(-pow((length(P - CORE) - uPulse * 1.25) * 8.0, 2.0)) * (1.0 - uPulse) : 0.0;
    inten += ring * (0.35 + 1.4 * fall) * tw;
    col = mix(col, HOT, ring * 0.6);
  } else if (kind < 1.5) {
    // sparks leaving the petal edges
    float life = fract(uSparkT * (0.018 + 0.03 * hash(s)) + s * 13.0);
    P = edgePoint(uFormA, t, N);
    if (uMorph > 0.0) { vec3 NB; P = mix(P, edgePoint(uFormB, t, NB), easeS(uMorph)); }
    vec3 out1 = normalize(vec3(P.xy, 0.25));
    float w = life * life;
    P += out1 * w * (0.34 + 0.5 * hash(s * 5.0)) + vec3(0.0, 0.0, w * 0.42);
    P.xy += vec2(sin(uTime * 0.5 + s * 30.0), cos(uTime * 0.43 + s * 21.0)) * w * 0.09;
    fade = sin(PI * pow(life, 0.55));
    inten = 0.5 * fade;
    col = mix(PINK, HOT, hash(s * 2.0) * 0.5);
    sizeK = 0.72;
  } else {
    // dust in the room, lit only by the rose
    vec3 base = vec3(x, t, s * 2.0 - 1.0) * vec3(3.2, 2.1, 1.6);
    base += vec3(sin(uTime * 0.05 + s * 50.0), cos(uTime * 0.04 + s * 70.0), sin(uTime * 0.03 + s * 90.0)) * 0.16;
    P = base + vec3(0.0, 0.0, ZC);
    float d = length(P - CORE);
    inten = 0.20 / (0.3 + d * d * 1.5);
    col = mix(PINK, uDust, 0.32);
    sizeK = 0.7;
  }
  // The rose keeps no sparkles (2026-11-27): its sparks and dust fade out with it.
  if (kind > 0.5) inten *= 1.0 - ((uFormA < 0.5 ? 1.0 - easeS(uMorph) : 0.0) + (uFormB < 0.5 ? easeS(uMorph) : 0.0));
  vec3 q = toView(P);
  if (kind > 1.5) { q = P - vec3(0.0, 0.0, ZC); }
  vec2 px = toPx(q);
  float occ = 1.0;
  if (kind < 1.5) {
    float sz = texelFetch(uDepth, ivec2(px * uDepthScale), 0).r;
    float behind = smoothstep(0.012, 0.05, sz - q.z) * uOccK; // no skin mid-morph: nothing to see through
    occ = mix(1.0, 0.075, behind);
    col = mix(col, DEEP * 1.8, behind * 0.72);
  }
  float coc = abs(q.z - 0.34) * 1.05;
  float size = uDot * uDpr * (D / (D - q.z)) * (1.0 + coc * coc * 2.6) * sizeK * (0.78 + 0.5 * hash(s * 11.0));
  float energyDim = 1.0 / (1.0 + coc * coc * 3.2);
  float hold = 1.0 + uHold * (0.10 + 0.16 * sin(uTime * 1.5));
  if (uDissolve > 0.0) { // the companion leaves as loose points
    vec3 dir = normalize(vec3(hash(s * 2.9) - 0.5, hash(s * 3.3) - 0.5, hash(s * 5.9) - 0.5) + 1e-4);
    q += dir * uDissolve * (0.6 + hash(s * 7.1)) * 1.2;
    px = toPx(q);
    inten *= 1.0 - uDissolve;
  }
  vCol = col * inten * occ * uGain * energyDim * (1.0 + uAmp * 0.8 + uEnergy * 0.35) * hold;
  gl_PointSize = max(size, 1.0);
  gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;

const DOT_FS = `#version 300 es
precision highp float;
in vec3 vCol; out vec4 o;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 3.4);
  o = vec4(vCol * a, 1.0);
}`;

const QUAD_VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uT; uniform vec2 uPx; out vec4 o;
void main(){
  vec3 c = texture(uT, vUv).rgb * 4.0;
  c += texture(uT, vUv + uPx * vec2(-1.0, -1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2( 1.0, -1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2(-1.0,  1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2( 1.0,  1.0)).rgb;
  o = vec4(min(c / 8.0, vec3(40.0)), 1.0);
}`;

const UP_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uT; uniform vec2 uPx; uniform float uW; out vec4 o;
void main(){
  vec3 c = vec3(0.0);
  c += texture(uT, vUv + uPx * vec2(-1.0, 0.0)).rgb * 2.0;
  c += texture(uT, vUv + uPx * vec2( 1.0, 0.0)).rgb * 2.0;
  c += texture(uT, vUv + uPx * vec2(0.0, -1.0)).rgb * 2.0;
  c += texture(uT, vUv + uPx * vec2(0.0,  1.0)).rgb * 2.0;
  c += texture(uT, vUv + uPx * vec2(-1.0, -1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2( 1.0, -1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2(-1.0,  1.0)).rgb;
  c += texture(uT, vUv + uPx * vec2( 1.0,  1.0)).rgb;
  c += texture(uT, vUv).rgb * 4.0;
  o = vec4(c / 16.0 * uW, 1.0);
}`;

const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHdr, uB0;
uniform vec2 uCuv;
uniform float uRuv, uFloor, uExposure, uBloom, uRoom, uReflect, uAspect, uFloorK;
uniform vec3 uPink, uAir, uWhite;
out vec4 o;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec3 base = vec3(0.00042, 0.00050, 0.00085);
  vec3 c = texture(uHdr, vUv).rgb;
  c += texture(uB0, vUv).rgb * uBloom;
  vec2 q = (vUv - uCuv) * vec2(uAspect, 1.0);
  float d = length(q) / uRuv;
  // light in the air: long, soft, real falloff
  float air = 1.0 / (1.0 + d * d * 1.05);
  c += uAir * exp(-d * d * 22.0) * 0.085;
  vec3 PINK = uPink;
  c += mix(vec3(0.25, 0.19, 0.27), PINK, 0.72) * air * air * uRoom;
  if (uFloor > 0.0) {
    float below = uFloor - vUv.y;
    float on = smoothstep(0.0, 0.035, below);
    float dy = max(below, 0.0);
    vec2 ruv = vec2(vUv.x, uFloor + dy * 1.25);
    float f = exp(-dy * uFloorK);
    // pool of light on the dark table
    float px = (vUv.x - uCuv.x) * uAspect / (uRuv * 1.5);
    float py = (below - 0.02) / (uRuv * 0.42);
    float pool = 1.0 / (1.0 + px * px + py * py);
    c += PINK * pool * pool * on * uRoom * uReflect;
  }
  float m = max(max(c.r, c.g), c.b) + 1e-6;
  float mapped = 1.0 - exp(-m * uExposure);
  vec3 hue = c / m;
  float hot = smoothstep(1.3, 5.5, m * uExposure);
  c = mix(hue, uWhite, hot * 0.92) * mapped;
  c += base;
  c = pow(c, vec3(1.0 / 2.2));
  float n = ign(gl_FragCoord.xy) - 0.5;
  o = vec4(c + n * (1.6 / 255.0), 1.0);
}`;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SETTLE = 6.5;        // how fast the rose glides, per second
const MOVE_EPS = 0.0015;
const MAX_PIXELS = 3024 * 1964;
const FLOOR_FPS = 50;
const RISE_FPS = 58;
const MIN_QUALITY = 0.25;
const mix = (a, b, k) => a + (b - a) * k;
const approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));

const MODES = {
  rest: { energy: 0, hold: 0 },
  think: { energy: 1, hold: 0 },
  speak: { energy: 0.12, hold: 0 },
  wait: { energy: 0, hold: 1 },
  listen: { energy: 0.2, hold: 0 },
};
const PLACE = {
  center: { x: 840, y: 338, r: 312, floor: 672, count: 520000, extras: 1140, dot: 1.05, room: 0.0075, reflect: 0.32 },
  side: { x: 1224, y: 248, r: 164, floor: 672, count: 260000, extras: 530, dot: 0.9, room: 0.0058, reflect: 0 },
};

const OPEN_SECONDS = 3.4;  // the launch bloom
const PULSE_SECONDS = 1.6; // one ring of light
const MORPH_SECONDS = 1.45; // scatter, travel, gather into the new form
const FLASH_SECONDS = 0.45; // the bloom pulse on landing
const COMPANION_GROW = 1.1; // a companion gathers in this long; it dissolves in DISSOLVE_SECONDS
const DISSOLVE_SECONDS = 0.9;

// Forms and their light. The rose's numbers are the ones its shaders always had.
export const FORMS = { rose: 0, crystal: 1, medusa: 2, dandelion: 3, star: 4 };
const PALETTES = [
  // Claude: Claude orange (#D97757) in light, ember in the shadows, peach at the heart (2026-12-11; was red).
  { pink: [1, 0.22, 0.035], deep: [0.32, 0.045, 0.0], hot: [1, 0.52, 0.22], air: [1, 0.30, 0.10], white: [1, 0.86, 0.68], dust: [0.98, 0.52, 0.28], core: [0, 0, 0.66], skin: [1, 1, 1] },
  { pink: [0.10, 0.32, 1], deep: [0, 0.03, 0.30], hot: [0.62, 0.84, 1], air: [0.30, 0.50, 1], white: [0.86, 0.93, 1], dust: [0.62, 0.78, 1], core: [0, 0, 0.56], axis: 0, skin: [0.55, 2.4, 3.2] },
  { pink: [0.02, 1, 0.80], deep: [0, 0.22, 0.19], hot: [0.62, 1, 0.92], air: [0.16, 1, 0.80], white: [0.86, 1, 0.96], dust: [0.55, 0.98, 0.88], core: [0, 0, 0.84], axis: 0.52, skin: [0.75, 2.0, 1.6] },
  { pink: [0.40, 1, 0.52], deep: [0.01, 0.17, 0.05], hot: [0.84, 1, 0.86], air: [0.34, 1, 0.50], white: [0.94, 1, 0.95], dust: [0.72, 1, 0.78], core: [0, 0, 0.76], axis: 0.24, skin: [0.8, 1.4, 1.2] },
  // Gemini: its mark's gradient, blue in the shadows, violet in the body, rose-lavender at the heart.
  { pink: [0.50, 0.22, 1], deep: [0.03, 0.05, 0.34], hot: [1, 0.66, 0.90], air: [0.60, 0.32, 1], white: [0.97, 0.90, 1], dust: [0.78, 0.66, 1], core: [0, 0, 0.56], axis: 0, skin: [0.7, 2.2, 2.6] },
];
// Colours travel round the hue circle the way that avoids yellow-green, so red to teal passes through violet and
// blue and never through a muddy grey; core and skin are plain numbers.
const toHsv = ([r, g, b]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const h = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx];
};
const fromHsv = ([h, s, v]) => {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
};
const hueMix = (a, b, k) => {
  const [h1, s1, v1] = toHsv(a), [h2, s2, v2] = toHsv(b);
  const lo = Math.min(h1, h2), hi = Math.max(h1, h2);
  const direct = !(lo <= 90 && hi >= 90); // the short way inside 0..360 crosses 90: go round the other way
  let d = h2 - h1;
  if (!direct) d = d > 0 ? d - 360 : d + 360;
  return fromHsv([(h1 + d * k + 360) % 360, s1 + (s2 - s1) * k, v1 + (v2 - v1) * k]);
};
const mixPal = (a, b, k) => Object.fromEntries(['pink', 'deep', 'hot', 'air', 'white', 'dust', 'core', 'skin'].map((key) => [key,
  key === 'core' || key === 'skin' ? a[key].map((x, i) => x + (b[key][i] - x) * k) : hueMix(a[key], b[key], k)]));
const STAND = 0.68; // as in the shader: the stood-up forms lean back this far
const ease = (k) => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };

export function createRose(canvas, user = {}) {
  const o = Object.assign({
    tilt: 0.54, spin: 1.5, yaw: 0, spinSpeed: 0.022, sparks: 1500, dust: 320,
    gain: 0.5, skin: 0.8, breath: 0.022, exposure: 1.6, bloom: 0.42, floorK: 5,
    t0: 4 * (2 * Math.PI / 3.6), t1: 23.0 * Math.PI, seed: 7, count: PLACE.center.count,
    getAmp: () => 0, onDrop: () => {}, autostart: true, preserve: false, maxPixels: MAX_PIXELS,
  }, user);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: o.preserve });
  if (!gl) throw new Error('webgl2 missing');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets missing');

  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };
  const pDepth = prog(MESH_VS, DEPTH_FS), pSkin = prog(MESH_VS, SKIN_FS), pDot = prog(DOT_VS, DOT_FS);
  const pDown = prog(QUAD_VS, DOWN_FS), pUp = prog(QUAD_VS, UP_FS), pFinal = prog(QUAD_VS, FINAL_FS);

  // Petal mesh: (x, t) grid, shape computed in the vertex shader.
  const NX = 22, NT = 1900;
  const grid = new Float32Array(NX * NT * 2);
  for (let j = 0; j < NT; j++) for (let i = 0; i < NX; i++) {
    const k = (j * NX + i) * 2;
    grid[k] = i / (NX - 1); grid[k + 1] = o.t0 + (o.t1 - o.t0) * (j / (NT - 1));
  }
  const idx = new Uint32Array((NX - 1) * (NT - 1) * 6);
  let w = 0;
  for (let j = 0; j < NT - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
    idx[w++] = a; idx[w++] = b; idx[w++] = c; idx[w++] = b; idx[w++] = d; idx[w++] = c;
  }
  const vaoMesh = gl.createVertexArray(); gl.bindVertexArray(vaoMesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const locM = gl.getAttribLocation(pDepth.p, 'aXT'), locM2 = gl.getAttribLocation(pSkin.p, 'aXT');
  gl.enableVertexAttribArray(locM); gl.vertexAttribPointer(locM, 2, gl.FLOAT, false, 0, 0);
  if (locM2 !== locM) { gl.enableVertexAttribArray(locM2); gl.vertexAttribPointer(locM2, 2, gl.FLOAT, false, 0, 0); }

  // Only the seeds live in memory. Sparks and dust come first, shuffled, so any prefix keeps
  // their mix; the fine particles are random too, so a shorter draw is just a thinner rose.
  const R = rng(o.seed);
  const EXTRAS = o.sparks + o.dust;
  const total = EXTRAS + o.count;
  const seeds = new Float32Array(total * 4);
  const extras = [];
  for (let i = 0; i < o.sparks; i++) extras.push([1, o.t0 + (o.t1 - o.t0) * Math.pow(R(), 1.9), R(), 1]);
  for (let i = 0; i < o.dust; i++) extras.push([R() * 2 - 1, R() * 2 - 1, R(), 2]);
  for (let i = extras.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [extras[i], extras[j]] = [extras[j], extras[i]]; }
  let k = 0;
  for (const e of extras) { seeds.set(e, k); k += 4; }
  for (let i = 0; i < o.count; i++) {
    const edge = R() < 0.3;
    const x = edge ? 1 - Math.pow(R(), 3.0) * 0.042 : Math.pow(R(), 0.62);
    const t = o.t0 + (o.t1 - o.t0) * Math.pow(R(), 1.55);
    seeds[k++] = x; seeds[k++] = t; seeds[k++] = R(); seeds[k++] = 0;
  }
  const vaoDot = gl.createVertexArray(); gl.bindVertexArray(vaoDot);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  const locD = gl.getAttribLocation(pDot.p, 'aP');
  gl.enableVertexAttribArray(locD); gl.vertexAttribPointer(locD, 4, gl.FLOAT, false, 0, 0);
  const vaoQuad = gl.createVertexArray();
  gl.bindVertexArray(null);

  const tex = (w2, h2, internal, format, type, filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w2, h2, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const renderbuffers = [];
  const target = (t, depth, w2, h2) => {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (depth) {
      const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w2, h2);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r);
      renderbuffers.push(r);
    }
    return f;
  };

  let W = 0, H = 0, dpr = 1, T = null;
  const LEVELS = 6;
  const freeTargets = () => {
    if (!T) return;
    for (const l of T.lv) { gl.deleteTexture(l.t); gl.deleteFramebuffer(l.f); }
    gl.deleteTexture(T.depthT); gl.deleteTexture(T.hdrT); gl.deleteFramebuffer(T.depthF); gl.deleteFramebuffer(T.hdrF);
    for (const r of renderbuffers.splice(0)) gl.deleteRenderbuffer(r);
  };
  const resize = () => {
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1;
    dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(o.maxPixels / (cw * ch)));
    const nw = Math.round(cw * dpr), nh = Math.round(ch * dpr);
    if (nw === W && nh === H) return;
    W = nw; H = nh;
    canvas.width = W; canvas.height = H;
    freeTargets();
    const dw = W >> 1, dh = H >> 1;
    const depthT = tex(dw, dh, gl.R32F, gl.RED, gl.FLOAT, gl.NEAREST);
    const hdrT = tex(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const lv = [];
    for (let i = 0; i < LEVELS; i++) {
      const lw = Math.max(2, W >> (i + 1)), lh = Math.max(2, H >> (i + 1));
      const t = tex(lw, lh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
      lv.push({ t, w: lw, h: lh, f: target(t, false) });
    }
    T = { depthT, dw, dh, depthF: target(depthT, true, dw, dh), hdrT, hdrF: target(hdrT, true, W, H), lv };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  resize();

  // Live values. Everything below moves smoothly toward its target.
  const places = { center: { ...PLACE.center }, side: { ...PLACE.side } };
  // open: 0 = bud, 1 = in full bloom (the icon renders open); pulse: 0..1 ring, 1 = none; px/py: pointer parallax.
  const v = { time: 40, think: 0, spin: o.spin, sparkT: 40, energy: 0, hold: 0, amp: 0, m: 0, open: o.autostart && o.intro !== false ? 0 : 1, pulse: 1, px: 0, py: 0 };
  const pointer = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth - 0.5) * 2; pointer.y = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
  let mode = 'rest', sideTarget = 0, quality = 1;
  // form: a = shown, b = the one it morphs into (morph 0 = still), flash = landing pulse; companion: a small form orbiting.
  const initialForm = FORMS[o.initialForm] ?? FORMS.rose;
  const form = { a: initialForm, b: initialForm, morph: 0, flash: 0 };
  const comp = { form: -1, grow: 0, dissolve: 0, on: false };
  let P = { ...places.center };

  const shared = (q, tilt, yaw, res, scale) => {
    gl.uniform1f(q.u.uTime, v.time); gl.uniform1f(q.u.uSpin, v.spin); gl.uniform1f(q.u.uTilt, tilt); gl.uniform1f(q.u.uYaw, yaw);
    gl.uniform1f(q.u.uBreath, o.breath); gl.uniform1f(q.u.uR, P.r * dpr * scale);
    gl.uniform1f(q.u.uEnergy, v.energy); gl.uniform1f(q.u.uAmp, v.amp); if (q.u.uThink) gl.uniform1f(q.u.uThink, v.think);
    gl.uniform1f(q.u.uSparkT, v.sparkT); gl.uniform1f(q.u.uHold, v.hold);
    gl.uniform1f(q.u.uOpen, v.open); gl.uniform1f(q.u.uPulse, v.pulse);
    gl.uniform1f(q.u.uFormA, form.a); gl.uniform1f(q.u.uFormB, form.b); gl.uniform1f(q.u.uMorph, form.morph);
    gl.uniform1f(q.u.uT0, o.t0); gl.uniform1f(q.u.uT1, o.t1);
    colors(q, pal);
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1;
    gl.uniform2f(q.u.uC, (P.x / cw) * res[0], (1 - P.y / ch) * res[1]); gl.uniform2f(q.u.uRes, res[0], res[1]);
  };
  const colors = (q, c) => {
    for (const [name, key] of [['uCore', 'core'], ['uPink', 'pink'], ['uDeep', 'deep'], ['uHot', 'hot'], ['uDust', 'dust'], ['uSkinLook', 'skin'], ['uAir', 'air'], ['uWhite', 'white']]) {
      if (q.u[name]) gl.uniform3fv(q.u[name], c[key]);
    }
  };
  // A stood-up form's light sits on its own axis, which turns with the spin (the rose's stays put).
  const coreAt = (i) => {
    const p = PALETTES[i];
    if (p.axis == null) return p.core;
    const lean = Math.sin(STAND) * p.axis;
    return [Math.sin(v.spin) * lean, Math.cos(v.spin) * lean, 0.56 + Math.cos(STAND) * p.axis];
  };
  let pal = { ...PALETTES[initialForm], core: coreAt(initialForm) };
  // Skin and see-through fade while the points are in flight, and come back as they gather.
  const lift = () => (form.morph > 0 ? Math.sin(Math.PI * ease(form.morph)) : 0);

  const draw = () => {
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1;
    const tilt = o.tilt + 0.018 * Math.sin(v.time * 0.17) + v.py * 0.07;
    const yaw = o.yaw + 0.03 * Math.sin(v.time * 0.11 + 1) + v.px * 0.14;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.depthF); gl.viewport(0, 0, T.dw, T.dh);
    gl.clearColor(-100, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(pDepth.p); shared(pDepth, tilt, yaw, [T.dw, T.dh], 0.5);
    gl.bindVertexArray(vaoMesh); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.hdrF); gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(pSkin.p); shared(pSkin, tilt, yaw, [W, H], 1);
    gl.uniform1f(pSkin.u.uSkin, o.skin * (1 - lift()) ** 2);
    gl.uniform1f(pSkin.u.uRoseW, (form.a === 0 ? 1 - ease(form.morph) : 0) + (form.morph > 0 && form.b === 0 ? ease(form.morph) : 0));
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);

    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pDot.p); shared(pDot, tilt, yaw, [W, H], 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.depthT); gl.uniform1i(pDot.u.uDepth, 0);
    gl.uniform1f(pDot.u.uDpr, dpr); gl.uniform1f(pDot.u.uGain, o.gain); gl.uniform1f(pDot.u.uDot, P.dot);
    gl.uniform1f(pDot.u.uDepthScale, 0.5);
    gl.uniform1f(pDot.u.uOccK, (1 - lift()) ** 2); gl.uniform1f(pDot.u.uDissolve, 0);
    gl.bindVertexArray(vaoDot);
    gl.drawArrays(gl.POINTS, 0, Math.min(EXTRAS, Math.round(P.extras)));
    gl.drawArrays(gl.POINTS, EXTRAS, Math.min(o.count, Math.round(P.count * quality)));
    if (comp.form >= 0) drawCompanion(tilt, yaw, cw, ch);

    gl.bindVertexArray(vaoQuad); gl.disable(gl.BLEND);
    gl.useProgram(pDown.p); gl.uniform1i(pDown.u.uT, 0);
    let src = T.hdrT, sw = W, shh = H;
    for (const l of T.lv) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, l.f); gl.viewport(0, 0, l.w, l.h);
      gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(pDown.u.uPx, 1 / sw, 1 / shh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = l.t; sw = l.w; shh = l.h;
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pUp.p); gl.uniform1i(pUp.u.uT, 0);
    for (let i = LEVELS - 1; i > 0; i--) {
      const a = T.lv[i], b = T.lv[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h);
      gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform2f(pUp.u.uPx, 1 / a.w, 1 / a.h); gl.uniform1f(pUp.u.uW, 0.66);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(pFinal.p);
    const bind = (unit, t, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(pFinal.u[name], unit); };
    bind(0, T.hdrT, 'uHdr'); bind(1, T.lv[0].t, 'uB0');
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(pFinal.u.uCuv, P.x / cw, 1 - P.y / ch);
    gl.uniform1f(pFinal.u.uRuv, (P.r * dpr) / H); gl.uniform1f(pFinal.u.uFloor, 1 - P.floor / ch);
    gl.uniform1f(pFinal.u.uExposure, o.exposure); gl.uniform1f(pFinal.u.uBloom, o.bloom); gl.uniform1f(pFinal.u.uRoom, P.room);
    gl.uniform1f(pFinal.u.uReflect, P.reflect); gl.uniform1f(pFinal.u.uAspect, W / H); gl.uniform1f(pFinal.u.uFloorK, o.floorK);
    gl.uniform1f(pFinal.u.uBloom, o.bloom * (1 + 1.6 * form.flash));
    colors(pFinal, pal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // A small form of another engine circling the main one: its own centre, size, palette and growth, particles only.
  const drawCompanion = (tilt, yaw, cw, ch) => {
    const ang = v.time * 0.8;
    const front = Math.sin(ang);
    const r = P.r * 0.22 * (1 + 0.14 * front);
    const cx = P.x + Math.cos(ang) * P.r * 1.3;
    const cy = P.y - P.r * 0.12 + front * P.r * 0.3;
    gl.useProgram(pDot.p);
    gl.uniform1f(pDot.u.uFormA, comp.form); gl.uniform1f(pDot.u.uFormB, comp.form); gl.uniform1f(pDot.u.uMorph, 0);
    gl.uniform1f(pDot.u.uOpen, comp.grow); gl.uniform1f(pDot.u.uPulse, 1); gl.uniform1f(pDot.u.uHold, 0);
    gl.uniform1f(pDot.u.uSpin, v.time * 0.35); gl.uniform1f(pDot.u.uR, r * dpr);
    gl.uniform2f(pDot.u.uC, (cx / cw) * W, (1 - cy / ch) * H);
    gl.uniform1f(pDot.u.uOccK, 0); gl.uniform1f(pDot.u.uDissolve, comp.dissolve);
    gl.uniform1f(pDot.u.uGain, o.gain * (0.55 + 0.25 * front) * 1.6);
    colors(pDot, PALETTES[comp.form]);
    gl.drawArrays(gl.POINTS, EXTRAS, Math.min(o.count, Math.round(P.count * 0.07 * quality)));
  };

  const place = () => {
    const a = places.center, b = places.side, m = v.m;
    for (const key of Object.keys(a)) P[key] = mix(a[key], b[key], m);
  };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = o.autostart, raf = 0, lastMs = 0, frames = 0, fpsFrames = 0, fpsFrom = 0, fps = 0, slow = 0, fast = 0, drops = 0, settledAt = 0;

  // Everything that moves is integrated, so a state change never makes the rose jump.
  const step = (dt) => {
    const want = MODES[mode];
    v.energy = approach(v.energy, want.energy, 2.4, dt);
    v.hold = approach(v.hold, want.hold, 2.4, dt);
    const amp = o.getAmp();
    v.amp = approach(v.amp, amp, amp > v.amp ? 22 : 9, dt);
    v.time += dt;
    v.think += dt * v.energy; // the shaders' uThink: see SHARED
    v.spin += dt * o.spinSpeed * (1 + v.energy * 3) * (1 - v.hold * 0.8);
    v.sparkT += dt * (1 + v.energy * 2);
    v.open = Math.min(1, v.open + dt / OPEN_SECONDS);
    v.pulse = Math.min(1, v.pulse + dt / PULSE_SECONDS);
    if (form.morph > 0 || form.a !== form.b) {
      form.morph = Math.min(1, form.morph + dt / MORPH_SECONDS);
      if (form.morph >= 1) { form.a = form.b; form.morph = 0; form.flash = 1; v.pulse = 0; } // landed: a ring and a bloom pulse
    }
    form.flash = Math.max(0, form.flash - dt / FLASH_SECONDS);
    pal = form.morph > 0 ? mixPal(PALETTES[form.a], PALETTES[form.b], ease(form.morph)) : PALETTES[form.a];
    pal = { ...pal, core: coreAt(form.a).map((x, i) => x + (coreAt(form.b)[i] - x) * (form.morph > 0 ? ease(form.morph) : 0)) };
    if (comp.form >= 0) {
      comp.grow = Math.min(1, comp.grow + dt / COMPANION_GROW);
      if (!comp.on) { comp.dissolve = Math.min(1, comp.dissolve + dt / DISSOLVE_SECONDS); if (comp.dissolve >= 1) comp.form = -1; }
    }
    v.px = approach(v.px, pointer.x, 1.6, dt);
    v.py = approach(v.py, pointer.y, 1.6, dt);
    const was = v.m;
    v.m = approach(v.m, sideTarget, SETTLE, dt);
    if (Math.abs(v.m - sideTarget) < MOVE_EPS) v.m = sideTarget;
    if (v.m !== was) settledAt = lastMs + 700;
    place();
  };

  // Lower the count only on a steady drop, not during the glide or the first frames after a pause.
  const watchFps = (ms) => {
    fpsFrames++;
    if (!fpsFrom) { fpsFrom = ms; fpsFrames = 0; return; }
    if (ms - fpsFrom < 1500) return;
    fps = (fpsFrames * 1000) / (ms - fpsFrom);
    fpsFrom = ms; fpsFrames = 0;
    if (ms < settledAt) { slow = 0; fast = 0; return; }
    slow = fps < FLOOR_FPS ? slow + 1 : 0;
    if (slow >= 2 && quality > MIN_QUALITY) {
      quality = Math.max(MIN_QUALITY, quality * 0.8);
      slow = 0; drops++;
      o.onDrop({ fps: Math.round(fps), quality, count: Math.round(P.count * quality) });
    }
    // 20 samples of 1.5 s: after 30 steady seconds the particles lost to a busy moment come back.
    fast = fps > RISE_FPS ? fast + 1 : 0;
    if (fast >= 20 && quality < 1) { quality = Math.min(1, quality / 0.8); fast = 0; }
  };

  const loop = (ms) => {
    raf = 0;
    if (!visible || reduced.matches) return;
    const dt = lastMs ? Math.min((ms - lastMs) / 1000, 0.05) : 1 / 60;
    lastMs = ms;
    step(dt);
    draw();
    frames++;
    watchFps(ms);
    raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    lastMs = 0; fpsFrom = 0; fpsFrames = 0; slow = 0; fast = 0;
    if (!raf && visible && !reduced.matches) raf = requestAnimationFrame(loop);
  };

  // Reduced motion: no loop, one still frame after each change, states jump to their value.
  const still = () => {
    if (!reduced.matches || !visible) return;
    const want = MODES[mode];
    v.energy = want.energy; v.hold = want.hold; v.amp = 0; v.m = sideTarget; v.open = 1; v.pulse = 1;
    form.a = form.b; form.morph = 0; form.flash = 0; pal = { ...PALETTES[form.a], core: coreAt(form.a) };
    if (!comp.on) comp.form = -1; else comp.grow = 1;
    place();
    draw();
    frames++;
  };
  reduced.addEventListener('change', () => { still(); wake(); });

  const onResize = () => { if (visible) { resize(); place(); still(); } };
  addEventListener('resize', onResize);
  place();
  if (o.autostart) { still(); wake(); }

  return {
    setMode(next) { if (next === mode || !MODES[next]) return; mode = next; still(); },
    setSide(on, snap = false) {
      sideTarget = on ? 1 : 0;
      if (snap) { v.m = sideTarget; place(); }
      still();
    },
    pulse() { v.pulse = 0; },
    // rose | crystal | medusa | dandelion | star. A change morphs (reduced motion: the new form at once); the same form is a no-op.
    setForm(name, snap = false) {
      const next = FORMS[name] ?? 0;
      if (snap) {
        form.a = form.b = next; form.morph = 0; form.flash = 0;
        pal = { ...PALETTES[next], core: coreAt(next) };
        still();
        return;
      }
      if (next === form.b) return; // already there, or on its way
      if (form.morph > 0.5) form.a = form.b; // past halfway the new form is what shows: leave from there
      form.b = next;
      form.morph = form.a === next ? 0 : 1e-4;
      still();
    },
    // A small form of another engine circling this one while it works (null: it dissolves into points).
    companion(name) {
      if (name && FORMS[name] != null) {
        if (!comp.on || comp.form !== FORMS[name]) Object.assign(comp, { form: FORMS[name], grow: comp.on && comp.form === FORMS[name] ? comp.grow : 0, dissolve: 0 });
        comp.on = true;
      } else comp.on = false;
      still();
    },
    // For the stills and the proof shots: freeze a morph at k (0..1) between two forms.
    setMorphAt(fromName, toName, k) {
      form.a = FORMS[fromName] ?? 0; form.b = FORMS[toName] ?? 0; form.morph = k;
      pal = { ...mixPal(PALETTES[form.a], PALETTES[form.b], ease(k)), core: coreAt(form.a).map((x, i) => x + (coreAt(form.b)[i] - x) * ease(k)) };
    },
    setPlaces(center, side) { Object.assign(places.center, center); Object.assign(places.side, side); place(); still(); },
    setVisible(on) {
      if (on === visible) return;
      visible = on;
      if (!on) { cancelAnimationFrame(raf); raf = 0; } else { resize(); wake(); still(); }
    },
    // One frame on demand, for the icon and the still image.
    snapshot() { resize(); place(); draw(); },
    debug() {
      const cw = canvas.clientWidth || 1;
      return { form: Object.keys(FORMS)[form.a], target: Object.keys(FORMS)[form.b], morph: form.morph, companion: comp.form >= 0 ? Object.keys(FORMS)[comp.form] : null, companionOn: comp.on, mode, energy: v.energy, hold: v.hold, amp: v.amp, side: v.m, x: P.x, y: P.y, r: P.r, count: Math.round(P.count * quality), quality, drops, frames, fps, dpr, visible, reduced: reduced.matches, width: W, height: H, css: cw };
    },
    // Reads the real pixels in the same task as a draw: share of lit pixels and the brightest channel.
    probe() {
      draw();
      const data = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, data);
      let lit = 0, seen = 0, max = 0;
      for (let i = 0; i < data.length; i += 4 * 37) {
        seen++;
        if (data[i] > max) max = data[i];
        if (data[i] > 60) lit++;
      }
      return { lit: lit / seen, max };
    },
    onLost(fn) {
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; visible = false; fn(); });
    },
  };
}
