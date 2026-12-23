/**
 * The mesh simplifier of game_assets.py and game_props.py: a job on stdin, the lighter mesh on stdout (JSON, the arrays
 * in base64). It is meshoptimizer 1.3 (MIT), a tool of the packers only, so it is not among the project's packages (an
 * older one comes along with three's types and cannot do this): `npm install --ignore-scripts meshoptimizer@1.3.0` in a
 * folder outside the repo and name that folder in MESHOPTIMIZER.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

if (!process.env.MESHOPTIMIZER) {
  console.error('MESHOPTIMIZER is not set: the folder where meshoptimizer 1.3 is installed (see game-simplify.mjs)');
  process.exit(1);
}
const { MeshoptSimplifier, MeshoptEncoder } = createRequire(join(process.env.MESHOPTIMIZER, 'package.json'))('meshoptimizer');
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

const bytes = (s) => new Uint8Array(Buffer.from(s, 'base64')).buffer;
const text = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

const job = JSON.parse(readFileSync(0, 'utf8'));
const positions = new Float32Array(bytes(job.positions));
const attributes = new Float32Array(bytes(job.attributes));
const kept = job.parts.flatMap(({ index, keep }) => {
  const part = new Uint32Array(bytes(index));
  if (keep >= 1) return [...part];
  const target = Math.floor((part.length * keep) / 3) * 3;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(part, positions, 3, attributes, job.weights.length, job.weights, null, target, job.error, ['Permissive']);
  return [...out];
});
// reorderMesh numbers the vertices anew, in place: `vertices` says which old vertex each new one is
const index = Uint32Array.from(kept);
const [remap, count] = MeshoptEncoder.reorderMesh(index, true, false);
const vertices = new Uint32Array(count);
remap.forEach((to, from) => {
  if (to !== 0xffffffff) vertices[to] = from;
});
process.stdout.write(JSON.stringify({ index: text(index), vertices: text(vertices) }));
