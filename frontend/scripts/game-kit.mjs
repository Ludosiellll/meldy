#!/usr/bin/env node
/**
 * The 3D kit's dev tools, run from frontend/ (they start their own Vite server on the dev pages scripts/game-preview.html
 * and scripts/game-sheets.html, and drive them with Playwright's Chromium):
 *
 *   node scripts/game-kit.mjs shots <dir>          screenshots: the lineup, the arena (both bosses) at key moments
 *   node scripts/game-kit.mjs perf [players…]      the perf harness: draw calls and JS time per frame, also at 4× CPU slowdown
 *   node scripts/game-kit.mjs thumbs               the phone's pictures → public/game/thumbs/<hash>/ + thumbs.gen.ts
 *   node scripts/game-kit.mjs bosses               the bosses' pictures for the setup → public/game/boss/ + bosses.gen.ts
 *   node scripts/game-kit.mjs poses                the heroes and the bosses for the screens without 3D → public/game/thumbs/<hash>/ + poses.gen.ts
 *   node scripts/game-kit.mjs setups               the pictures on the setup of the challenge and the duel → src/components/games/scenes/
 *   node scripts/game-kit.mjs props <dir>          every prop from four sides with its size and triangles, and among the heroes
 *   node scripts/game-kit.mjs bodies <dir> <KayKit Adventurers dir>   the author's bodies over the shipped ones, 170 and 84 px tall
 *   node scripts/game-kit.mjs clips <dir> [body]   every clip as a strip of ten moments (knight, mage, barbarian, rogue, hooded, skeleton)
 *
 * VITE_CACHE=<dir>: the server's own bundle cache, for checkouts that share one node_modules.
 * Playwright: the project's own package if installed, else one on NODE_PATH (e.g. NODE_PATH=/opt/node-tools/node_modules).
 * Headless WebGL needs SwiftShader (the flags below); real GPUs are much faster, so read the numbers as relative.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const require = createRequire(import.meta.url);

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return require('playwright');
  }
}

const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];

/** `page`: a page of scripts/; `folders`: folders outside the checkout it may read. */
async function withServer(run, page = 'game-preview.html', folders = []) {
  const { createServer } = await import('vite');
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    ...(process.env.VITE_CACHE ? { cacheDir: process.env.VITE_CACHE } : {}),
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
      // node_modules may be a link to another checkout
      fs: { allow: [root, realpathSync(join(root, 'node_modules')), ...folders] },
    },
    optimizeDeps: { entries: [`scripts/${page}`] },
  });
  await server.listen();
  const address = server.httpServer.address();
  const base = `http://127.0.0.1:${address.port}/scripts/${page}`;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ args: ARGS });
  try {
    return await run(browser, base);
  } finally {
    await browser.close();
    await server.close();
  }
}

async function open(browser, url, viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 240000 });
  const err = await page.evaluate(() => window.__error);
  if (err) throw new Error(err);
  return { page, loadMs: Date.now() - t0 };
}

/** `q=0`: with the quality left to the kit, it refuses a WebGL that runs without a GPU, as here. */
async function shots(dir) {
  mkdirSync(dir, { recursive: true });
  await withServer(async (browser, base) => {
    const list = [
      ['lineup.png', 'scene=lineup', [0.9]],
      ['hats.png', 'scene=hats', [0.5]],
      ['thumbs.png', 'scene=thumbsheet', [0]],
      ['arena-skeleton', 'scene=arena&boss=skeleton&q=0', [2.0, 3.3, 4.85, 6.4, 8.2]],
      ['arena-clock', 'scene=arena&boss=clock&q=0', [2.0, 3.3, 5.0, 6.4, 8.2]],
    ];
    for (const [name, query, times] of list) {
      const { page, loadMs } = await open(browser, `${base}?capture&${query}`, { width: 1536, height: 864 });
      console.log(name, 'loaded in', loadMs, 'ms');
      for (const t of times) {
        await page.evaluate((x) => window.__render(x), t);
        const file = name.endsWith('.png') ? join(dir, name) : join(dir, `${name}-${t.toFixed(2)}.png`);
        await page.locator('#stage').screenshot({ path: file });
        const s = await page.evaluate(() => window.__stats());
        console.log(' ', file, `draw calls ${s.drawCalls}, triangles ${s.triangles}`);
      }
      await page.close();
    }
  });
}

async function perf(counts) {
  const results = [];
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(2)]));
  await withServer(async (browser, base) => {
    for (const n of counts) {
      for (const boss of ['skeleton', 'clock']) {
        for (const throttle of [1, 4]) {
          // A small canvas: the JavaScript side of a frame does not depend on the canvas size, and SwiftShader (a GPU
          // emulated on the CPU) then finishes each frame quickly. Its own frame times say nothing about a real GPU.
          const { page, loadMs } = await open(browser, `${base}?capture&scene=bench&players=${n}&boss=${boss}&q=0&w=640&h=360`, { width: 640, height: 360 });
          const cdp = await page.context().newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
          // JavaScript per frame: the game's script, the kit's update, handing the draw calls to the GPU
          await page.evaluate(() => window.__bench(20));
          const r = await page.evaluate(() => window.__bench(120));
          const row = {
            players: n,
            boss,
            cpuThrottle: throttle,
            loadMs,
            jsFrameMs: round(r.total),
            jsUpdateMs: round(r.update),
            jsDrawSubmitMs: round(r.draw),
            drawCalls: { max: r.drawCallsMax, mean: +r.drawCallsMean.toFixed(1) },
            triangles: r.triangles,
          };
          console.log(JSON.stringify(row));
          results.push(row);
          await page.close();
        }
      }
    }
  });
  return results;
}

const MODELS = ['knight', 'mage', 'barbarian', 'rogue', 'hooded'];
const HATS = ['none', 'cap', 'beanie', 'phones', 'flower', 'antenna', 'bow', 'crown', 'grad', 'horns', 'party', 'propeller', 'tophat'];

async function thumbs() {
  const out = new Map();
  await withServer(async (browser, base) => {
    const { page } = await open(browser, `${base}?scene=thumbs&size=160`, { width: 400, height: 400 });
    for (const model of MODELS) {
      for (const hat of HATS) {
        const url = await page.evaluate(([m, h]) => window.__thumb(m, h), [model, hat]);
        const data = Buffer.from(url.split(',')[1], 'base64');
        if (!url.startsWith('data:image/webp')) throw new Error('the browser did not make a WebP');
        out.set(`${model}-${hat}.webp`, data);
      }
    }
  });
  writeSet(out, 'thumbs', 'THUMBS_DIR', 'export const THUMB_PX = 160;\n');
}

/** A set of pictures in its own folder of public/game/thumbs/, named by their hash, in place of the set before it. */
function writeSet(out, command, constant, more = '') {
  const hash = createHash('sha256');
  for (const [name, data] of [...out].sort()) hash.update(name).update(data);
  const dirName = hash.digest('hex').slice(0, 10);
  const setsRoot = join(root, 'public', 'game', 'thumbs');
  const manifest = join(root, 'src', 'lib', 'live', 'three', `${command}.gen.ts`);
  const before = existsSync(manifest) ? readFileSync(manifest, 'utf8').match(new RegExp(`${constant} = '([0-9a-f]{10})'`))?.[1] : null;
  if (before) rmSync(join(setsRoot, before), { recursive: true, force: true });
  const dir = join(setsRoot, dirName);
  mkdirSync(dir, { recursive: true });
  let total = 0;
  let biggest = 0;
  for (const [name, data] of out) {
    writeFileSync(join(dir, name), data);
    total += data.length;
    biggest = Math.max(biggest, data.length);
  }
  writeFileSync(manifest, `// Generated by scripts/game-kit.mjs ${command}: do not edit. The folder's name is a hash of the pictures.\nexport const ${constant} = '${dirName}';\n${more}`);
  console.log(`${out.size} pictures in public/game/thumbs/${dirName}: ${(total / 1024).toFixed(1)} KB, the biggest ${(biggest / 1024).toFixed(1)} KB`);
}

const POSE_HATS = HATS.slice(0, 10);
const HERO_POSES = ['idle', 'happy', 'hurt', 'leap'];
const BOSS_POSES = ['calm', 'angry', 'furious', 'hurt', 'roar', 'tip', 'down'];

async function poses() {
  const out = new Map();
  const keep = (name, url) => {
    if (!url.startsWith('data:image/webp')) throw new Error('the browser did not make a WebP');
    out.set(`${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  };
  await withServer(async (browser, base) => {
    const { page } = await open(browser, `${base}?scene=poses`, { width: 900, height: 900 });
    for (const model of MODELS)
      for (const hat of POSE_HATS)
        for (const pose of HERO_POSES) keep(`${model}-${hat}-${pose}`, await page.evaluate((a) => window.__pose(...a), [model, hat, pose, 0.74]));
    keep('ice', await page.evaluate(() => window.__icePose(0.7)));
    for (const kind of ['clock', 'skeleton'])
      for (const pose of BOSS_POSES) keep(`boss-${kind}-${pose}`, await page.evaluate((a) => window.__bossPose(...a), [kind, pose, 0.78]));
  });
  writeSet(out, 'poses', 'POSES_DIR');
}

async function setups() {
  await withServer(async (browser, base) => {
    const { page } = await open(browser, `${base}?scene=setups`, { width: 1100, height: 700 });
    for (const name of ['challenge-clock', 'duel']) {
      const url = await page.evaluate((n) => window.__setup(n, 0.82), name);
      if (!url.startsWith('data:image/webp')) throw new Error('the browser did not make a WebP');
      writeFileSync(join(root, 'src', 'components', 'games', 'scenes', `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
    }
  });
}

async function bosses() {
  const out = new Map();
  await withServer(async (browser, base) => {
    const { page } = await open(browser, `${base}?scene=bossthumbs&size=420`, { width: 500, height: 500 });
    for (const kind of ['clock', 'skeleton']) {
      const url = await page.evaluate((k) => window.__bossThumb(k), kind);
      if (!url.startsWith('data:image/webp')) throw new Error('the browser did not make a WebP');
      out.set(kind, Buffer.from(url.split(',')[1], 'base64'));
    }
  });
  const dir = join(root, 'public', 'game', 'boss');
  mkdirSync(dir, { recursive: true });
  for (const old of readdirSync(dir)) rmSync(join(dir, old), { force: true });
  const names = {};
  for (const [kind, data] of out) {
    const name = `${kind}-${createHash('sha256').update(data).digest('hex').slice(0, 10)}.webp`;
    writeFileSync(join(dir, name), data);
    names[kind] = name;
    console.log(`${name}: ${(data.length / 1024).toFixed(1)} KB`);
  }
  writeFileSync(
    join(root, 'src', 'lib', 'live', 'three', 'bosses.gen.ts'),
    `// Generated by scripts/game-kit.mjs bosses: do not edit. Each name carries a hash of the picture.\nexport const BOSS_PICTURES = ${JSON.stringify(names)} as const;\n`,
  );
}

/** Draws sheets of scripts/game-sheets.ts: [file, sheet's name, its options]. */
async function sheets(dir, list, folders) {
  mkdirSync(dir, { recursive: true });
  await withServer(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1 });
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text().slice(0, 300));
    });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__sheet, null, { timeout: 60000 });
    for (const [file, name, options] of list) {
      await page.evaluate(([n, o]) => window.__sheet(n, o), [name, options]);
      await page.locator('#sheet').screenshot({ path: join(dir, file) });
      console.log(join(dir, file));
    }
  }, 'game-sheets.html', folders);
}

const WORLDS = ['track', 'snow'];
const props = (dir) => sheets(dir, WORLDS.flatMap((world) => [[`props-${world}.png`, 'props', { world }], [`style-${world}.png`, 'style', { world }]]));
const clips = (dir, body = 'knight') => sheets(dir, [[`clips-${body}.png`, 'clips', { body }]]);
const bodies = (dir, source) => {
  const folder = resolve(source);
  return sheets(dir, [170, 84].map((px) => [`bodies-${px}.png`, 'bodies', { folder: `/@fs${folder}`, px }]), [folder]);
};

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'shots') await shots(rest[0] ?? join(root, '..', 'qa-screens', 'game-kit'));
else if (cmd === 'perf') await perf(rest.length ? rest.map(Number) : [30, 40]);
else if (cmd === 'bosses') await bosses();
else if (cmd === 'thumbs') await thumbs();
else if (cmd === 'poses') await poses();
else if (cmd === 'setups') await setups();
else if (cmd === 'props' && rest.length === 1) await props(rest[0]);
else if (cmd === 'clips' && rest.length) await clips(...rest);
else if (cmd === 'bodies' && rest.length === 2) await bodies(rest[0], rest[1]);
else {
  console.log('usage: node scripts/game-kit.mjs shots <dir> | perf [players…] | thumbs | bosses | poses | setups | props <dir> | bodies <dir> <KayKit Adventurers dir> | clips <dir> [body]');
  process.exit(1);
}
