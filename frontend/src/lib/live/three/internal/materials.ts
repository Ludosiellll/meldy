/**
 * Materials of the kit: the toon look, the outline hull, the ghost, and the shader code that draws a whole crowd of
 * skinned characters with one draw call per body type (each one's pose is a row of a texture, see crowd.ts).
 */
import * as THREE from 'three';
import type { WorldId } from '../types';

/** Uniforms every crowd material shares (one object each, so a change reaches every program). */
export interface SharedUniforms {
  /** The poses of this frame: a row a player, three texels a joint. */
  kitPose: { value: THREE.Texture | null };
  kitTime: { value: number };
  /** 1 while rendering the thumbnails' mask: clothes white, everything else clear. */
  kitMask: { value: number };
  /** Outline thickness in clip units of the screen's height (2 / height px ≈ 1 px). */
  kitOutline: { value: number };
  kitOutlineColor: { value: THREE.Color };
  kitAspect: { value: number };
  /** Accessory placement per body model: xyz in the body's bind space, w the scale. */
  kitPlace: { value: THREE.Vector4[] };
  kitHead: { value: number };
}

export function sharedUniforms(models: number): SharedUniforms {
  return {
    kitPose: { value: null },
    kitTime: { value: 0 },
    kitMask: { value: 0 },
    kitOutline: { value: 0.0042 },
    kitOutlineColor: { value: new THREE.Color('#15132a') },
    kitAspect: { value: 16 / 9 },
    kitPlace: { value: Array.from({ length: models }, () => new THREE.Vector4(0, 0, 0, 1)) },
    kitHead: { value: 0 },
  };
}

/** A toon ramp: 4 soft steps, so shading reads as illustrated, not banded. */
export function makeRamp(steps: readonly number[]): THREE.DataTexture {
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

const COLOR_FNS = /* glsl */ `
vec3 kitToLinear(vec3 c) { return mix(pow(c * 0.9478672986 + vec3(0.0521327014), vec3(2.4)), c * 0.0773993808, vec3(lessThanEqual(c, vec3(0.04045)))); }
vec3 kitToSrgb(vec3 c) { return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
`;

/** kitAnim: the player's row of kitPose, and how solid it is (0…1). */
const VERT_PARS = /* glsl */ `
uniform highp sampler2D kitPose;
uniform float kitTime;
uniform float kitOutline;
uniform float kitAspect;
attribute vec2 kitAnim;
attribute vec4 kitTint;
varying vec3 vKitTint;
varying float vKitAlpha;
vec4 kitTexel(float joint, int row) {
  return texelFetch(kitPose, ivec2(int(joint) * 3 + row, int(kitAnim.x)), 0);
}
`;

/** kitBones: joint a, joint b, the weight of a (0…255), 1 on the body's own hat. */
const BODY_VERT_PARS = /* glsl */ `
attribute vec4 kitBones;
`;

const ACC_VERT_PARS = /* glsl */ `
uniform vec4 kitPlace[KIT_MODELS];
uniform int kitHead;
attribute vec4 kitColor;
attribute float kitPart;
varying vec4 vKitColor;
`;

/** The vertex's matrix as its three rows. */
const BODY_SKIN = /* glsl */ `
vKitTint = kitTint.rgb;
vKitAlpha = kitAnim.y;
vec4 kitR0 = kitTexel(kitBones.x, 0);
vec4 kitR1 = kitTexel(kitBones.x, 1);
vec4 kitR2 = kitTexel(kitBones.x, 2);
if (kitBones.z < 254.5) {
  float kitW = kitBones.z / 255.0;
  kitR0 = mix(kitTexel(kitBones.y, 0), kitR0, kitW);
  kitR1 = mix(kitTexel(kitBones.y, 1), kitR1, kitW);
  kitR2 = mix(kitTexel(kitBones.y, 2), kitR2, kitW);
}
`;

const ACC_SKIN = /* glsl */ `
vKitTint = kitTint.rgb;
vKitAlpha = kitAnim.y;
vKitColor = kitColor;
vec4 kitR0 = kitTexel(float(kitHead), 0);
vec4 kitR1 = kitTexel(float(kitHead), 1);
vec4 kitR2 = kitTexel(float(kitHead), 2);
`;

const SKIN_NORMAL = /* glsl */ `
objectNormal = normalize(vec3(dot(kitR0.xyz, objectNormal), dot(kitR1.xyz, objectNormal), dot(kitR2.xyz, objectNormal)));
`;

const BODY_SKIN_POS = /* glsl */ `
vec4 kitP = vec4(transformed, 1.0);
transformed = vec3(dot(kitR0, kitP), dot(kitR1, kitP), dot(kitR2, kitP));
// its own hat gives way to the player's: into one point far under the floor
if (kitBones.w > 0.5 && kitTint.w > 0.5) transformed = vec3(0.0, -9999.0, 0.0);
`;

/** kitTint.w: the body that wears the hat, plus eight times the hat's place in its pair. */
const ACC_SKIN_POS = /* glsl */ `
vec4 kitP = vec4(transformed, 1.0);
int kitWho = int(kitTint.w + 0.5);
int kitIs = int(kitPart + 0.5);
if (kitIs % 2 == 1) {
  float kitA = kitTime * 17.0;
  float kitC = cos(kitA), kitS = sin(kitA);
  kitP.xz = vec2(kitC * kitP.x - kitS * kitP.z, kitS * kitP.x + kitC * kitP.z);
}
vec4 kitPl = kitPlace[kitWho % 8];
kitP.xyz = kitPl.xyz + kitPl.w * kitP.xyz;
transformed = vec3(dot(kitR0, kitP), dot(kitR1, kitP), dot(kitR2, kitP));
if (kitWho / 8 != kitIs / 2) transformed = vec3(0.0, -9999.0, 0.0);
`;

/** Pushes the hull's vertices out along the normal, a constant width on screen (as three's OutlineEffect does). */
const OUTLINE_PUSH = /* glsl */ `
{
  #ifdef USE_INSTANCING
  vec4 kitN = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(transformed + objectNormal * 0.05, 1.0);
  #else
  vec4 kitN = projectionMatrix * modelViewMatrix * vec4(transformed + objectNormal * 0.05, 1.0);
  #endif
  vec2 kitDir = kitN.xy / kitN.w - gl_Position.xy / gl_Position.w;
  kitDir.x *= kitAspect;
  float kitLen = length(kitDir);
  if (kitLen > 1e-6) {
    kitDir /= kitLen;
    kitDir.x /= kitAspect;
    gl_Position.xy += kitDir * kitOutline * gl_Position.w;
  }
}
`;

const FRAG_PARS = /* glsl */ `
uniform float kitMask;
uniform vec3 kitOutlineColor;
varying vec3 vKitTint;
varying float vKitAlpha;
`;

/**
 * A body less than solid keeps that share of its pixels, in a 4×4 pattern (Bayer's): no blending, no sorting, its own
 * depth, and whoever stands behind it shows between them.
 */
const MESH_PARS = /* glsl */ `
float kitBayer(vec2 p) { p = floor(p); return fract(p.x / 2.0 + p.y * p.y * 0.75); }
`;
const MESH_OUT = /* glsl */ `
if (vKitAlpha < 0.99 && kitBayer(gl_FragCoord.xy * 0.5) * 0.25 + kitBayer(gl_FragCoord.xy) > vKitAlpha - 0.03) discard;
`;

const BODY_MAP = /* glsl */ `
float kitClothes = 0.0;
#ifdef USE_MAP
  vec4 kitTex = texture2D(map, vMapUv);
  kitClothes = 1.0 - step(0.5, kitTex.a);
  vec3 kitSrgb = kitClothes > 0.5 ? min(kitToSrgb(vKitTint) * kitTex.r * 1.5, vec3(1.0)) : kitTex.rgb;
  diffuseColor.rgb *= kitToLinear(kitSrgb);
#endif
`;

const ACC_MAP = /* glsl */ `
float kitClothes = step(0.5, vKitColor.a);
diffuseColor.rgb *= mix(vKitColor.rgb, vKitTint, kitClothes);
`;

/**
 * A ghost: the character in pale blue with its face and folds still drawn, and an edge in its own clothes' colour. The
 * edge is what keeps ghosts apart from each other and from the light floor.
 */
const GHOST_MAP = /* glsl */ `
#ifdef USE_MAP
  vec4 kitTex = texture2D(map, vMapUv);
  float kitLight = kitTex.a < 0.5 ? kitTex.r * 1.1 : dot(kitTex.rgb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.05, 0.75, kitLight));
#endif
`;

const GHOST_OUT = /* glsl */ `
float kitEdge = 1.0 - abs(dot(normalize(vViewPosition), normal));
kitEdge = smoothstep(0.35, 0.75, kitEdge);
gl_FragColor = vec4(mix(outgoingLight, vKitTint, kitEdge * 0.85), mix(diffuseColor.a, 0.96, kitEdge) * vKitAlpha);
`;

export type CrowdPart = 'body' | 'acc';
export type CrowdVariant = 'solid' | 'outline' | 'ghost' | 'depth';

/** How a ghost is seen in each place: pale on the dark floor, darker than the snow, near white on the blue track. */
const GHOSTS: Record<WorldId, { color: string; emissive: string; glow: number; opacity: number }> = {
  arena: { color: '#9cc6ff', emissive: '#4f8dff', glow: 0.3, opacity: 0.7 },
  track: { color: '#eef4ff', emissive: '#4f8dff', glow: 0.12, opacity: 0.88 },
  snow: { color: '#5a6fd6', emissive: '#2c3fae', glow: 0.12, opacity: 0.88 },
};

export function ghostIn(world: WorldId, mat: THREE.MeshToonMaterial): void {
  const { color, emissive, glow, opacity } = GHOSTS[world];
  mat.color.set(color);
  mat.emissive.set(emissive);
  mat.emissiveIntensity = glow;
  mat.opacity = opacity;
}

function crowdBase(part: CrowdPart, variant: CrowdVariant, ramp: THREE.Texture, map: THREE.Texture | null): THREE.MeshToonMaterial {
  switch (variant) {
    case 'solid':
      return new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: ramp, map: part === 'body' ? map : null });
    case 'outline':
      return new THREE.MeshToonMaterial({ color: '#15132a', side: THREE.BackSide });
    case 'ghost': {
      // a body's own depth is already there (`depth`); a hat has no pass of its own and keeps it itself
      const mat = new THREE.MeshToonMaterial({ gradientMap: ramp, map: part === 'body' ? map : null, transparent: true, depthWrite: part === 'acc' });
      ghostIn('arena', mat);
      return mat;
    }
    case 'depth':
      // set back a little, so the ghost drawn over it passes the depth test everywhere
      return new THREE.MeshToonMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  }
}

/**
 * A material for a crowd batch. `solid` is the toon look (the body's texture or the accessory's colours, the player's
 * colour on the clothes), `outline` the dark hull drawn from the back faces, `ghost` the see-through blue of a player
 * who fell, and `depth` the pass before it that lets only a ghost's nearest side show.
 */
export function crowdMaterial(
  part: CrowdPart,
  variant: CrowdVariant,
  shared: SharedUniforms,
  ramp: THREE.Texture,
  map: THREE.Texture | null,
  models: number,
): THREE.MeshToonMaterial {
  const mat = crowdBase(part, variant, ramp, map);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.defines = { ...(shader.defines ?? {}), KIT_MODELS: models };
    let v = shader.vertexShader;
    v = v.replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${VERT_PARS}${part === 'body' ? BODY_VERT_PARS : ACC_VERT_PARS}`);
    v = v.replace('#include <skinbase_vertex>', part === 'body' ? BODY_SKIN : ACC_SKIN);
    v = v.replace('#include <skinnormal_vertex>', SKIN_NORMAL);
    v = v.replace('#include <skinning_vertex>', part === 'body' ? BODY_SKIN_POS : ACC_SKIN_POS);
    if (variant === 'outline') v = v.replace('#include <project_vertex>', `#include <project_vertex>\n${OUTLINE_PUSH}`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = f.replace('#include <common>', `#include <common>\n${FRAG_PARS}${MESH_PARS}${COLOR_FNS}${part === 'acc' ? 'varying vec4 vKitColor;\n' : ''}`);
    if (variant === 'solid' || variant === 'outline') f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${MESH_OUT}`);
    if (variant === 'solid') {
      f = f.replace('#include <map_fragment>', part === 'body' ? BODY_MAP : ACC_MAP);
      f = f.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (kitMask > 0.5) gl_FragColor = vec4(kitClothes);');
    } else if (variant === 'outline') {
      f = f.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(kitOutlineColor, 1.0);');
      f = f.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (kitMask > 0.5) gl_FragColor = vec4(0.0);');
    } else if (variant === 'ghost') {
      f = f.replace('#include <map_fragment>', GHOST_MAP);
      f = f.replace('#include <opaque_fragment>', GHOST_OUT);
    }
    shader.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `meldy-crowd-${part}-${variant}-${models}`;
  return mat;
}

/** A plain outline hull for an ordinary mesh or a SkinnedMesh (the boss, the stage). */
export function hullMaterial(shared: SharedUniforms): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ color: '#15132a', side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.kitOutline = shared.kitOutline;
    shader.uniforms.kitAspect = shared.kitAspect;
    shader.uniforms.kitOutlineColor = shared.kitOutlineColor;
    shader.uniforms.kitMask = shared.kitMask;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float kitOutline;\nuniform float kitAspect;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${OUTLINE_PUSH}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 kitOutlineColor;\nuniform float kitMask;')
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(kitOutlineColor, 1.0);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (kitMask > 0.5) gl_FragColor = vec4(0.0);');
  };
  mat.customProgramCacheKey = () => 'meldy-hull';
  return mat;
}

/** The toon look for the arena and the bosses. */
export function toon(color: THREE.ColorRepresentation, ramp: THREE.Texture, extra: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
}

/** A canvas drawn once into a texture. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** The family the app bundles (@fontsource-variable/onest), with fallbacks. */
export const FONT = '"Onest Variable", Onest, system-ui, sans-serif';
