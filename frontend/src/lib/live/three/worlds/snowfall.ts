/**
 * Falling snow over a place: one draw call, moved by the vertex shader alone. The flakes live in a box and come back in
 * at its top, so nothing is counted or uploaded after the first frame.
 */
import * as THREE from 'three';
import { rng } from '../arenaPlan';

/** The box, metres: where its middle is, how wide, how high, how deep. */
export interface SnowBox {
  middle: [number, number, number];
  size: [number, number, number];
}

const VERT = /* glsl */ `
attribute vec4 flake;  // where in the box, 0…1, and one more random number
uniform float time;
uniform vec3 low;
uniform vec3 size;
varying vec2 vAt;
varying float vShow;
void main() {
  vAt = position.xy;
  // near ones fall faster: the same snow at different distances
  vec3 k = flake.xyz;
  k.y = fract(k.y - time * (0.055 + 0.04 * flake.w));
  k.x = fract(k.x + time * 0.012 + 0.012 * sin(time * (0.7 + flake.w) + flake.w * 40.0));
  // it comes in and goes out by its size, never by a pop
  vShow = smoothstep(0.0, 0.06, k.y) * (1.0 - smoothstep(0.92, 1.0, k.y));
  vec4 at = viewMatrix * vec4(low + size * k, 1.0);
  at.xy += position.xy * (0.05 + 0.06 * flake.w) * vShow;
  gl_Position = projectionMatrix * at;
}
`;
const FRAG = /* glsl */ `
varying vec2 vAt;
varying float vShow;
void main() {
  float a = (1.0 - smoothstep(0.45, 1.0, length(vAt))) * 0.85 * vShow;
  if (a < 0.02) discard;
  gl_FragColor = vec4(0.93, 0.95, 1.0, a);
  #include <colorspace_fragment>
}
`;

export class Snowfall {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };

  constructor(flakes: number, box: SnowBox) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    const random = rng(5);
    geometry.setAttribute('flake', new THREE.InstancedBufferAttribute(Float32Array.from({ length: flakes * 4 }, () => random()), 4));
    geometry.instanceCount = flakes;
    const low = box.middle.map((m, i) => m - box.size[i] / 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { time: this.time, low: { value: new THREE.Vector3(...low) }, size: { value: new THREE.Vector3(...box.size) } },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'snowfall';
  }

  update(now: number): void {
    this.time.value = now;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
