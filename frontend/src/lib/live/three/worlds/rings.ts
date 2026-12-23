/** Circles on the ground that fill up: where something is about to come down. One draw call for all of them. */
import * as THREE from 'three';
import { UNITS } from '../internal/crowd';

const VERT = /* glsl */ `
attribute vec4 ringAt;  // x, z (metres), radius, how full (below 0: none)
varying vec2 vAt;
varying float vFill;
void main() {
  vAt = position.xy * 1.06;
  vFill = ringAt.w;
  vec3 p = vec3(ringAt.x + vAt.x * ringAt.z, 0.05, ringAt.y - vAt.y * ringAt.z);
  gl_Position = ringAt.w < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform vec3 colour;
varying vec2 vAt;
varying float vFill;
void main() {
  float d = length(vAt);
  float px = fwidth(d);
  float edge = smoothstep(0.88 - px, 0.88, d) * (1.0 - smoothstep(1.0 - px, 1.0, d));
  float fill = (1.0 - smoothstep(vFill * 0.88 - px, vFill * 0.88, d)) * 0.45;
  float a = max(edge, max(fill, d < 0.88 ? 0.14 : 0.0));
  if (a < 0.01) discard;
  gl_FragColor = vec4(colour, a);
  #include <colorspace_fragment>
}
`;

export class Rings {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at: Float32Array;
  private readonly attr: THREE.InstancedBufferAttribute;

  /** `radius`, map units: the room's reach of what comes down. */
  constructor(capacity: number, colour: string, private readonly radius = 110) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    this.at = new Float32Array(capacity * 4).fill(-1);
    this.attr = new THREE.InstancedBufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geometry.setAttribute('ringAt', this.attr);
    geometry.instanceCount = capacity;
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { colour: { value: new THREE.Color(colour) } }, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0.8;
    this.mesh.name = 'rings';
  }

  set(i: number, x: number, y: number, fill01: number): void {
    this.at.set([x / UNITS, y / UNITS, this.radius / UNITS, fill01], i * 4);
  }

  end(): void {
    this.attr.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
