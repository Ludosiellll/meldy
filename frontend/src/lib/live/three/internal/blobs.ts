/**
 * Soft round shadows under the characters and a ring in each player's colour, all in one draw call (no shadow map).
 *
 * The camera looks down past the body, so a shadow straight under the feet is hidden by it and the character looks
 * pasted on: the shadow lies a little away from the light and is drawn out that way. In a jump it stays on the floor,
 * smaller and fainter the higher the feet are; the ring keeps its place.
 */
import * as THREE from 'three';
import { uploadFirst } from './upload';

/** How far from the feet the middle of a shadow lies, for a blob of 0.62 m. */
const SHADOW_OFF = 0.14;
/** How much longer than wide it is. */
const SHADOW_LONG = 1.25;
/** The quad is this much larger than the ring, so the shadow fits in it. */
const MARGIN = 1.5;

/** Instead of a shadow's strength: this ring is seen through whoever stands in front of it. */
export const OVER = -1;

const VERT = /* glsl */ `
attribute vec4 blobPos;   // x, y (floor height), z, radius (metres)
attribute vec4 blobRing;  // rgb (linear), ring opacity
attribute vec2 blobShade; // the shadow: strength, size against the radius
varying vec2 vAt;
varying vec4 vRing;
varying vec2 vShade;
#include <common>
#include <fog_pars_vertex>
void main() {
  vAt = position.xy * ${MARGIN.toFixed(2)};
  vec3 p = vec3(blobPos.x + vAt.x * blobPos.w, blobPos.y, blobPos.z - vAt.y * blobPos.w);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // OVER: in front of everything
  if (blobShade.x < 0.0) gl_Position.z = -0.999 * gl_Position.w;
  vRing = blobRing;
  vShade = blobShade;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform vec2 blobAway; // unit vector away from the light, on the quad
varying vec2 vAt;
varying vec4 vRing;
varying vec2 vShade;
#include <common>
#include <fog_pars_fragment>
void main() {
  float d = length(vAt);
  float ring = smoothstep(0.6, 0.66, d) * (1.0 - smoothstep(0.8, 0.86, d)) * vRing.a;
  // OVER: only the half nearer the viewer, so it never lies across the legs it goes round
  if (vShade.x < 0.0) ring *= 1.0 - smoothstep(-0.12, 0.12, vAt.y);
  vec2 q = vAt - blobAway * ${(SHADOW_OFF / 0.62).toFixed(4)};
  float along = dot(q, blobAway) / ${SHADOW_LONG.toFixed(2)};
  float across = dot(q, vec2(-blobAway.y, blobAway.x));
  float s = length(vec2(along, across)) / max(vShade.y, 0.01);
  float shade = (1.0 - smoothstep(0.25, 0.95, s)) * 0.42 * max(vShade.x, 0.0);
  float a = max(shade, ring);
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.03, 0.02, 0.08), vRing.rgb, ring / a), a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class Blobs {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly pos: Float32Array;
  private readonly ring: Float32Array;
  private readonly shade: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private n = 0;
  /** False hides every blob (thumbnails). */
  enabled = true;
  /** Away from the light on the quad (x right, y into the picture): the arena's sun stands at the front left. */
  private readonly away = new THREE.Vector2(0.6, 0.8);

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.pos = new Float32Array(capacity * 4);
    this.ring = new Float32Array(capacity * 4);
    this.shade = new Float32Array(capacity * 2);
    this.attrs = [
      new THREE.InstancedBufferAttribute(this.pos, 4),
      new THREE.InstancedBufferAttribute(this.ring, 4),
      new THREE.InstancedBufferAttribute(this.shade, 2),
    ];
    ['blobPos', 'blobRing', 'blobShade'].forEach((name, i) => {
      this.attrs[i].setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, this.attrs[i]);
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), blobAway: { value: this.away } },
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'blob shadows';
  }

  begin(): void {
    this.n = 0;
  }

  /** Turns the shadows with the light: where it stands from the scene's middle, metres (a directional light's position). */
  setLight(x: number, z: number): void {
    this.away.set(-x, z).normalize();
  }

  /**
   * One blob: centre on the floor (metres), radius, shadow strength 0…1, ring colour (linear) and its opacity. `size`:
   * the shadow's size against the radius.
   */
  push(x: number, y: number, z: number, r: number, shade: number, cr: number, cg: number, cb: number, ring: number, size = 1): void {
    if (this.n >= this.capacity) return;
    const i = this.n++;
    this.pos[i * 4] = x;
    this.pos[i * 4 + 1] = y;
    this.pos[i * 4 + 2] = z;
    this.pos[i * 4 + 3] = r;
    this.ring[i * 4] = cr;
    this.ring[i * 4 + 1] = cg;
    this.ring[i * 4 + 2] = cb;
    this.ring[i * 4 + 3] = ring;
    this.shade[i * 2] = shade;
    this.shade[i * 2 + 1] = size;
  }

  end(): void {
    this.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0 && this.enabled;
    for (let i = 0; i < this.attrs.length; i++) uploadFirst(this.attrs[i], this.n);
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
