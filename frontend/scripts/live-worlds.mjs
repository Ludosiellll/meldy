/**
 * The kinds of movement rounds for the local games (stand-local.mjs, mixed-local.mjs). The release plays the arena
 * alone until its WORLDS says more (src/lib/live/move/worlds.ts); a local game of the new kinds turns them on by itself.
 */

/** KIND: stand, chase, track, snow, or mix (all four in turn). Without it the room plays what the release plays. */
export const kindArgs = () => (process.env.KIND ? ['--kind', process.env.KIND] : []);

/** Whether the game asked for by KIND leaves the arena. */
export const newWorlds = () => ['track', 'snow', 'mix'].includes(process.env.KIND ?? '');

/** Whether a recorded game does. */
export const recordedWorlds = (rec) => rec.ws.some(([, k, d]) => k === 't' && /"world":\s*"(track|snow)"/.test(d));

/** For Vite: the page says it draws every world before the app's own script connects to the room. */
export const allWorlds = (on) =>
  on && {
    name: 'local-worlds',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { type: 'module' }, children: "import { setWorlds } from '/src/lib/live/move/worlds.ts';\nsetWorlds(1);", injectTo: 'head-prepend' },
    ],
  };
