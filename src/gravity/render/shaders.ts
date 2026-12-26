// Drawn on paper: tone becomes hatching, box edges become ink lines, distance and depth become mist (game.md rule 15).

const COMMON = `#version 300 es
precision highp float;
const vec3 PAPER = vec3(0.945, 0.937, 0.914);
const vec3 HAZE = vec3(0.845, 0.838, 0.815);
const vec3 INK = vec3(0.145, 0.141, 0.137);
const vec3 ACCENT = vec3(0.76, 0.235, 0.14);
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`

export const BOX_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aCorner;
layout(location = 1) in vec3 aFace;
layout(location = 2) in vec3 iCentre;
layout(location = 3) in vec3 iX;
layout(location = 4) in vec3 iY;
layout(location = 5) in vec3 iZ;
layout(location = 6) in vec2 iLook;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec2 vUv;
flat out vec2 vSize;
flat out vec3 vNormal;
flat out vec2 vLook;
flat out float vSeed;
void main() {
  vWorld = iCentre + iX * aCorner.x + iY * aCorner.y + iZ * aCorner.z;
  vec3 size = vec3(length(iX), length(iY), length(iZ));
  vec3 at = aCorner * size;
  // Metres across the face, so strokes keep their size on every box.
  if (aFace.x != 0.0) { vUv = at.zy; vSize = size.zy; }
  else if (aFace.y != 0.0) { vUv = at.xz; vSize = size.xz; }
  else { vUv = at.xy; vSize = size.xy; }
  vNormal = normalize(iX * aFace.x / size.x + iY * aFace.y / size.y + iZ * aFace.z / size.z);
  vLook = iLook;
  vSeed = dot(iCentre, vec3(0.37, 0.11, 0.23)) + dot(aFace, vec3(3.0, 5.0, 7.0));
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`

/** Values of the first look channel. The second is extra tone, 0 to 1. */
export const LOOK = { stone: 0, wall: 1, tower: 2, accent: 3, ink: 4, shadow: 5, finish: 6, ghost: 7, pad: 8 } as const

export const BOX_FRAGMENT = `${COMMON}
in vec3 vWorld;
in vec2 vUv;
flat in vec2 vSize;
flat in vec3 vNormal;
flat in vec2 vLook;
flat in float vSeed;
uniform vec3 uEye;
out vec4 outColor;

float strokes(vec2 p, vec2 dir, float density, float share) {
  float u = dot(p, dir) * density + noise(p * 0.45 + vSeed) * 0.9;
  float w = fwidth(u);
  float along = noise(vec2(dot(p, vec2(-dir.y, dir.x)) * 0.7, floor(u) * 7.3 + vSeed));
  float band = abs(fract(u) - 0.5) * 2.0;
  float line = 1.0 - smoothstep(share, share + w * 2.0 + 0.05, band);
  return mix(line * smoothstep(0.12, 0.5, along), share * 0.8, smoothstep(0.35, 0.9, w));
}
// Strokes keep about the same spacing on screen: near and far surfaces look drawn with one pencil.
float hatch(vec2 p, vec2 dir, float share) {
  float level = max(0.0, log2(length(fwidth(p)) * 34.0) );
  float d = 3.2 * exp2(-floor(level));
  return mix(strokes(p, dir, d, share), strokes(p, dir, d * 0.5, share), fract(level));
}
float edge(float dist, float px, float width) { return 1.0 - smoothstep(width, width + px * 1.3, dist); }

void main() {
  int look = int(vLook.x + 0.5);
  vec2 px = fwidth(vUv);
  if (look == 7) {
    // Every other pixel is left open, so the ghost never hides the course; close to the eye it is gone.
    if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5 || distance(vWorld, uEye) < 2.5) discard;
    outColor = vec4(mix(ACCENT, INK, 0.25 + 0.2 * dot(vNormal, vec3(0.0, -1.0, 0.0))), 1.0);
    return;
  }
  if (look == 5) {
    float r = length(vUv / vSize);
    if (r > 1.0 || hatch(vWorld.xz, vec2(0.8, 0.6), 0.55) < 0.35) discard;
    outColor = vec4(mix(PAPER, INK, 0.75), 1.0);
    return;
  }
  float light = dot(vNormal, normalize(vec3(-0.45, 0.8, 0.3)));
  float tone = clamp(0.52 - 0.5 * light + vLook.y, 0.0, 1.0);
  float side = step(abs(vNormal.y), 0.5);
  vec3 base = PAPER;
  float ink = 0.0;
  if (look == 3) { base = ACCENT; tone *= 0.6; }
  if (look == 6) {
    vec2 cell = floor(vUv / 1.0);
    base = mix(PAPER, ACCENT, mod(cell.x + cell.y, 2.0));
  }
  if (look == 8) {
    // Rings on the top, a solid rim: something to jump into.
    base = side > 0.5 ? ACCENT : mix(PAPER, ACCENT, step(0.5, fract(length(vUv) * 1.25)));
    tone *= 0.5;
  }
  if (look == 4) {
    outColor = vec4(mix(INK, PAPER, vLook.y + 0.12 * light), 1.0);
  } else {
    // Soft graphite wash, then one and two layers of strokes.
    ink += tone * 0.2 + (noise(vWorld.xz * 0.35 + vWorld.y * 0.4) - 0.5) * 0.06;
    ink += smoothstep(0.24, 0.42, tone) * hatch(vUv, vec2(0.83, 0.56), 0.3) * 0.42;
    ink += smoothstep(0.55, 0.78, tone) * hatch(vUv + 3.7, vec2(-0.62, 0.78), 0.32) * 0.42;
    if (look == 1 && side > 0.5) {
      // Long rails mark walls made for running.
      float row = abs(mod(vUv.y, 5.0) - 2.5);
      float broken = smoothstep(0.25, 0.4, noise(vec2(vUv.x * 0.22, floor(vUv.y / 5.0) * 9.0 + vSeed)));
      ink += broken * 0.6 * max(edge(abs(row - 0.5), px.y, 0.045), edge(row, px.y, 0.11));
    }
    if (look == 2 && side > 0.5 && vSize.x > 3.0) {
      float below = vSize.y - vUv.y;
      vec2 cell = vec2(vUv.x / 3.0, below / 4.4);
      vec2 in_ = abs(fract(cell) - 0.5) * vec2(3.0, 4.4);
      vec2 rim = vec2(0.62, 1.25) - in_;
      float inside = min(rim.x, rim.y);
      float open = step(3.4, below) * step(abs(vUv.x), vSize.x - 1.2) * step(0.16, hash(floor(cell) + floor(vSeed)));
      ink += open * (step(0.0, inside) * (0.2 + 0.3 * hatch(vUv, vec2(0.2, 0.98), 0.4)) + edge(abs(inside), max(px.x, px.y), 0.035) * 0.55);
      ink += edge(abs(below - 2.2), px.y, 0.05) * 0.6;
    }
    vec2 wobble = vec2(noise(vUv.yx * 0.8 + vSeed), noise(vUv * 0.8 - vSeed)) * 0.07;
    vec2 rim = vSize - abs(vUv) + wobble * step(0.8, min(vSize.x, vSize.y));
    ink = max(ink, 0.92 * max(edge(rim.x, px.x, max(0.035, px.x)), edge(rim.y, px.y, max(0.035, px.y))));
    // A second, lighter pass of the pencil just inside the edge.
    ink += 0.28 * max(edge(abs(rim.x - 0.22), px.x, 0.012), edge(abs(rim.y - 0.22), px.y, 0.012)) * step(1.2, min(vSize.x, vSize.y));
    outColor = vec4(mix(base, INK, clamp(ink, 0.0, 0.95)), 1.0);
  }
  float dist = distance(vWorld, uEye);
  float mist = 1.0 - exp(-dist * dist * 1.5e-5);
  mist = max(mist, smoothstep(4.0, -42.0, vWorld.y) * 0.97);
  outColor.rgb = mix(outColor.rgb, HAZE, mist) - (hash(gl_FragCoord.xy) - 0.5) * 0.03;
}`

export const SKY_VERTEX = `#version 300 es
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(vAt, 1.0, 1.0);
}`

export const SKY_FRAGMENT = `${COMMON}
in vec2 vAt;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
out vec4 outColor;
void main() {
  vec3 dir = normalize(uForward + uRight * vAt.x + uUp * vAt.y);
  vec3 color = mix(HAZE, PAPER, smoothstep(-0.02, 0.45, dir.y));
  // Cloud banks as loose horizontal strokes, and one drawn sun.
  vec2 p = dir.xz / max(dir.y + 0.12, 0.05);
  float bank = smoothstep(0.5, 0.75, noise(p * 0.8) * 0.7 + noise(p * 2.1) * 0.3) * smoothstep(0.03, 0.2, dir.y);
  float u = p.y * 9.0 + noise(p * 1.5) * 1.5;
  color = mix(color, INK, bank * 0.16 * (1.0 - smoothstep(0.25, 0.5, abs(fract(u) - 0.5) * 2.0)));
  float sun = acos(clamp(dot(dir, normalize(vec3(-0.45, 0.5, -0.75))), -1.0, 1.0));
  float ring = abs(sun - 0.075 - 0.002 * noise(dir.xy * 60.0));
  color = mix(color, INK, 0.5 * (1.0 - smoothstep(0.0009, 0.0026, ring)));
  outColor = vec4(color - (hash(gl_FragCoord.xy) - 0.5) * 0.03, 1.0);
}`
