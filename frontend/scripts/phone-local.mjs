#!/usr/bin/env node
/**
 * The real phone page (/play) of a movement game on this machine (LOCAL ONLY), run from frontend/:
 *
 *   node scripts/phone-local.mjs frames <game.json> <dir> [W H]
 *                                 a recorded game (live_stand_local.py --auto --record) as one of its players sees it,
 *                                 frame by frame on a stopped clock: <dir>/f000.jpg…, and what was felt (vibrations)
 *   node scripts/phone-local.mjs perf <game.json> - [W H]
 *                                 the same stretch, measured: the page's processor time for a frame, JavaScript and
 *                                 the whole of a frame by the clock (ms), draw calls, triangles, WebGL contexts
 *
 * Env: ID=1 (the entity of the player to be), START_MS / END_MS (a stretch of the recording), FPS=30, VIEW=3d|light|2d
 * (the device's pin, phone/arena.ts), DSF=2 (pixels a point), SCHEME=light|dark, MOTION=reduce, SHOT=x,y,w,h (a part of
 * the screen), OPTS=<n> (that many options on every question), WARM_MS=1000 (played before the stretch), ROOT (another checkout's frontend: before and after
 * with one script), PORT, VITE_CACHE.
 *
 * DRIVE=1: the own character is moved by the page's own commands, as the room would move it (the class stays as
 * recorded). ACTS drives it: a JSON list of [ms, finger, 'down'|'move'|'up', x, y] sent as real touches, several fingers
 * at once, or [ms, 'key', 'down'|'up', code]. DROP=<ms>: the socket drops then and comes back.
 *
 * Headless WebGL runs on SwiftShader (a GPU emulated on the CPU): only ratios of its times mean something.
 */
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { allWorlds, recordedWorlds } from './live-worlds.mjs';

const env = (k, d) => process.env[k] ?? d;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(env('ROOT', join(here, '..')));
const require = createRequire(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const ID = Number(env('ID', 1));

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return require('playwright');
  }
}

async function startVite(worlds) {
  process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:8999';
  process.env.VITE_SUPABASE_ANON_KEY ||= 'local';
  process.chdir(root);
  const { createServer } = await import(pathToFileURL(createRequire(join(root, 'package.json')).resolve('vite')).href);
  const server = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    cacheDir: env('VITE_CACHE', join(tmpdir(), 'meldy-phone-vite')),
    logLevel: 'error',
    plugins: [allWorlds(worlds)],
    server: {
      host: '127.0.0.1',
      port: Number(env('PORT', 3100)),
      strictPort: false,
      hmr: false,
      watch: { ignored: ['**/*'] },
      fs: { allow: [root, realpathSync(join(root, 'node_modules')), dirname(realpathSync(join(root, 'node_modules', 'vite')))] },
    },
  });
  await server.listen();
  return { server, base: `http://127.0.0.1:${server.httpServer.address().port}` };
}

/** What the room would have sent player ID: no names of others, its own results. */
function forPlayer(rec) {
  const ws = [];
  let own = null;
  const score = { pts: 0, streak: 0, best: 0, right: 0 };
  let judged = -1;
  let ghost = false;
  let zone = 0;
  const more = Number(env('OPTS', 0));
  const strip = (e) => {
    if (e[0] === ID) own = e;
    return e[0] === ID || e[1] === 1 ? e : [e[0], e[1], null, '', e[4]];
  };
  for (const [t, k, d] of rec.ws) {
    if (k === 'b') {
      const b = Buffer.from(d, 'base64');
      for (let i = 0, o = 16; i < b.readUInt16LE(2); i++, o += 8) if (b.readUInt16LE(o) === ID) zone = b.readUInt16LE(o + 6) >> 8;
      ws.push([t, 'b', d]);
      continue;
    }
    const m = JSON.parse(d);
    if (m.t === 'welcome') Object.assign(m, { role: 'player', you: ID, pid: 'pid', roster: m.roster.map(strip) });
    else if (m.t === 'add') m.e = strip(m.e);
    else if (m.t === 'stand' && m.k === 'state') {
      if (m.q && more) m.q.options = ['Меркурий', 'Венера', 'Марс', 'Земля', 'Юпитер', 'Сатурн'].slice(0, more);
      const pts = m.res?.pts?.find((p) => p[0] === ID);
      if (m.res) delete m.res.pts;
      if (m.res && m.qi !== judged) {
        judged = m.qi;
        const ok = !!pts;
        const revived = m.res.back.includes(ID);
        score.pts += pts?.[1] ?? 0;
        score.right += ok ? 1 : 0;
        score.streak = ok && !ghost ? score.streak + 1 : 0;
        score.best = Math.max(score.best, score.streak);
        ghost = !ok;
        ws.push([t, 't', JSON.stringify(m)]);
        ws.push([t + 1, 't', JSON.stringify({ t: 'stand', k: 'me', ghost, ...score, place: 6, of: 24, last: { qi: m.qi, choice: zone ? zone - 1 : null, ok, pts: pts?.[1] ?? 0, ms: 3000, fell: m.res.fell.includes(ID), revived, late: false } })]);
        continue;
      }
    }
    ws.push([t, 't', JSON.stringify(m)]);
  }
  return { ws, db: rec.db[0][1], name: own?.[3] ?? 'Дима', look: own?.[4] ?? null, id: ID, drive: env('DRIVE', '') === '1' };
}

/** In the page, before its own scripts: the RPC answers, the socket that plays the recording, the measures. */
function pageScript({ ws, db, name, look, id, drive }) {
  const real = performance.now.bind(performance);
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  const log = ws.map(([t, k, d]) => [t, k, k === 'b' ? bytes(d) : d]);
  const lab = { goAt: null, felt: [], contexts: 0, calls: 0, triangles: 0, js: [], whole: [], measure: false, drops: [] };
  window.__lab = lab;
  navigator.vibrate = (p) => {
    lab.felt.push([Math.round(performance.now() - (lab.goAt ?? 0)), p]);
    return true;
  };

  const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const fetch = window.fetch.bind(window);
  const state = () => ({ rev: db.rev, now: new Date().toISOString(), state: 'lobby', mode: 'stand', qi: -1, q_count: db.q_count, time_s: db.time_s, speed: true, players: 24, answered: 0, question: null, boss: db.boss, top: null, me: { player_id: 'pid', name, look, dmg: 0, streak: 0, best: 0, frozen: false, place: 6, choice: null }, result: null, final: null, crowd: null });
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input.href ?? input.url);
    if (/\/(auth\/v1|api)\//.test(url)) return json({});
    const rpc = /\/rest\/v1\/rpc\/(\w+)/.exec(url)?.[1];
    if (!rpc) return fetch(input, init);
    if (rpc === 'live_pin' || rpc === 'live_join') return json({ status: 'joined', game_id: '5a1d0c3e-7b2f-4c11-9a6e-1f0e2d3c4b5a', player_id: 'pid', topic: 't'.repeat(22), state: 'lobby', rev: 1, now: new Date().toISOString(), name, look, wardrobe: null });
    return json(rpc === 'live_state' ? state() : { ok: true });
  };

  // the room's own way with the own character: a command is a step (DRIVE=1)
  let sim = null;
  const own = { x: 0, y: 0, ack: 0, held: false, map: null, on: false };
  if (drive && location.protocol === 'http:') import('/src/lib/live/move/sim.ts').then((m) => (sim = m));
  const step = (view) => {
    const first = view.getUint32(2, true);
    for (let i = 0; i < view.getUint8(1); i++) {
      own.ack = first + i;
      if (own.map && !own.held) [own.x, own.y] = sim.applyCommand(own.map, own.x, own.y, view.getInt8(6 + 3 * i), view.getInt8(7 + 3 * i));
    }
  };
  const rewrite = (buffer) => {
    const v = new DataView(buffer);
    for (let i = 0, o = 16; i < v.getUint16(2, true); i++, o += 8) {
      if (v.getUint16(o, true) !== id) continue;
      if (!own.on) Object.assign(own, { on: true, x: v.getUint16(o + 2, true) / 10, y: v.getUint16(o + 4, true) / 10 });
      const flags = v.getUint16(o + 6, true);
      own.held = (flags & 8) !== 0;
      v.setUint32(12, own.ack, true);
      v.setUint16(o + 2, Math.round(own.x * 10), true);
      v.setUint16(o + 4, Math.round(own.y * 10), true);
      v.setUint16(o + 6, (flags & 0xff) | (sim.zoneIndexAt(own.map, own.x, own.y) << 8), true);
    }
    return buffer;
  };

  let from = 0;
  class Room {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.i = 0;
      const ours = url.includes('/api/live/move/ws');
      setTimeout(() => (ours ? this.open() : this.end(1006)), 20);
      if (ours) window.__room = this;
    }
    open() {
      this.readyState = 1;
      this.onopen?.({});
      // a socket that came back is told everything anew, then goes on from where the room is
      const upTo = from || log.find(([, k, d]) => k === 't' && d.includes('"k":"state"'))[0];
      const last = {};
      while (this.i < log.length && log[this.i][0] <= upTo) {
        const [, k, d] = log[this.i++];
        if (k === 'b') continue;
        const m = JSON.parse(d);
        if (m.t === 'map' && last.welcome) Object.assign(last.welcome, { map: m.map, world: m.world });
        else if (m.t === 'add' && last.welcome) last.welcome.roster.push(m.e);
        else if (m.t === 'welcome' || m.t === 'stand') last[m.k ?? m.t] = m;
      }
      if (from) Object.assign(last.welcome, { resumed: true, tick: Math.floor(from / 50), ms: Math.floor(from) });
      own.ack = 0;
      for (const k of ['welcome', 'hello', 'state', 'me']) if (last[k]) this.give(last[k]);
      this.next();
    }
    give(m) {
      if (drive && m.map) {
        own.map = sim.mapFromJson(m.map);
        own.on = false;
      }
      this.onmessage?.({ data: JSON.stringify(m) });
    }
    next() {
      if (this.readyState !== 1 || this.i >= log.length) return;
      if (lab.goAt === null) {
        this.give({ t: 'pong', c: performance.now() });
        setTimeout(() => this.next(), 100);
        return;
      }
      setTimeout(() => this.deliver(), Math.max(0, lab.goAt + log[this.i][0] - performance.now()));
    }
    deliver() {
      if (this.readyState !== 1) return;
      const now = performance.now() - lab.goAt;
      while (this.i < log.length && log[this.i][0] <= now + 0.01) {
        const [, k, d] = log[this.i++];
        if (k === 't') this.give(JSON.parse(d));
        else this.onmessage?.({ data: drive ? rewrite(d.slice(0)) : d.slice(0) });
      }
      this.next();
    }
    send(d) {
      if (drive && d instanceof ArrayBuffer && new DataView(d).getUint8(0) === 2) step(new DataView(d));
    }
    drop() {
      from = performance.now() - lab.goAt;
      this.end(1006);
    }
    close(code = 1000) {
      this.end(code);
    }
    end(code) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.({ code, reason: '' }), 0);
    }
  }
  Object.assign(Room, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = Room;

  // ── the measures ──
  const made = HTMLCanvasElement.prototype.getContext;
  const known = new WeakSet();
  let gl = null;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const c = made.call(this, kind, ...rest);
    if (c && kind.startsWith('webgl') && !known.has(c)) {
      known.add(c);
      gl = c;
      // three.js asks a throwaway canvas about the device: only canvases of the page count
      if (this.isConnected) lab.contexts++;
    }
    return c;
  };
  const GL = WebGL2RenderingContext.prototype;
  const count = (fn, n) => {
    const orig = GL[fn];
    GL[fn] = function (...a) {
      if (lab.measure) {
        lab.calls++;
        lab.triangles += n(a);
      }
      return orig.apply(this, a);
    };
  };
  count('drawElements', (a) => a[1] / 3);
  count('drawArrays', (a) => a[2] / 3);
  count('drawElementsInstanced', (a) => (a[1] / 3) * a[4]);
  count('drawArraysInstanced', (a) => (a[2] / 3) * a[3]);
  lab.start = () => {
    const raf = window.requestAnimationFrame.bind(window);
    lab.measure = true;
    const px = new Uint8Array(4);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        const at = real();
        cb(t);
        const js = real() - at;
        if (js < 0.3) return;
        gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        lab.js.push(js);
        lab.whole.push(real() - at);
      });
  };
}

async function open(rec, W, H) {
  const { server, base } = await startVite(recordedWorlds(rec));
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ args: ARGS });
  const stop = async () => {
    await browser.close();
    await server.close();
  };
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(env('DSF', 2)), isMobile: true, hasTouch: true, locale: 'ru-RU', serviceWorkers: 'block', colorScheme: env('SCHEME', 'light'), reducedMotion: env('MOTION', 'no-preference') });
    await context.addInitScript(([view, scheme]) => {
      localStorage.setItem('meldy_supabase_route', JSON.stringify({ route: 'direct', until: Date.now() + 36e5 }));
      localStorage.setItem('meldy.live.view', view);
      localStorage.setItem('theme', scheme);
    }, [env('VIEW', '3d'), env('SCHEME', 'light')]);
    await context.addInitScript(pageScript, forPlayer(rec));
    // the query inspector's button is the development page's own: it lies over the round button
    await context.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: '.tsqd-parent-container{display:none}' }))));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    page.on('console', (m) => (m.type() === 'error' || /live:/.test(m.text())) && !m.text().startsWith('[vite]') && console.log('[page]', m.text().slice(0, 240)));
    await page.clock.install();
    await page.goto(`${base}/play?pin=123456&mode=stand`, { waitUntil: 'load', timeout: 90000 });
    const want = env('VIEW', '3d') === '2d' ? 'off' : 'on';
    for (const t0 = Date.now(); ; await sleep(300)) {
      if ((await page.evaluate(() => document.querySelector('.sp-3d')?.getAttribute('data-view3d')).catch(() => null)) === want) break;
      if (Date.now() - t0 < 100000) continue;
      await page.screenshot({ path: join(tmpdir(), 'phone-local.png') });
      throw new Error(`the arena did not come: ${join(tmpdir(), 'phone-local.png')}`);
    }
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 2000);
    const cdp = await context.newCDPSession(page);
    // the page's CSS animations run on the real clock: slowed towards the pace of the frames
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: Number(env('CSS_RATE', 0.12)) });
    await page.evaluate(() => (window.__lab.goAt = performance.now()));
    return { page, cdp, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

/** The fingers and the keys of ACTS up to `t`. */
function acting(page, cdp) {
  const acts = JSON.parse(env('ACTS', '[]')).sort((a, b) => a[0] - b[0]);
  const fingers = new Map();
  let i = 0;
  return async (t) => {
    for (; i < acts.length && acts[i][0] <= t; i++) {
      const [, who, what, x, y] = acts[i];
      if (who === 'key') {
        await page.keyboard[what](x);
        continue;
      }
      // Chromium lifts the fingers an end lists, and only those; a start or a move lists all that are down
      if (what === 'up') {
        const lifted = fingers.get(who);
        fingers.delete(who);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [lifted] });
        continue;
      }
      fingers.set(who, { x, y, id: who });
      await cdp.send('Input.dispatchTouchEvent', { type: what === 'down' ? 'touchStart' : 'touchMove', touchPoints: [...fingers.values()] });
    }
  };
}

/** The page's own processor time so far (since `from`), ms: other programs on the machine do not add to it. */
async function spent(cdp, from = 0) {
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const { metrics } = await cdp.send('Performance.getMetrics');
  return metrics.find((m) => m.name === 'TaskDuration').value * 1000 - from;
}

async function run(what, recPath, dir, W, H) {
  const rec = JSON.parse(readFileSync(recPath, 'utf8'));
  const { page, cdp, stop } = await open(rec, W, H);
  const start = Number(env('START_MS', 0));
  const end = Number(env('END_MS', start + 2000));
  const step = 1000 / Number(env('FPS', 30));
  const drop = Number(env('DROP', Infinity));
  const act = acting(page, cdp);
  try {
    // some time at the page's own frames first, so that what follows is a running game with its clock settled
    const warm = Math.min(start, Number(env('WARM_MS', 1000)));
    if (start - warm > 500) await page.clock.fastForward(start - warm);
    await page.clock.runFor(start - warm > 500 ? warm : start);
    const before = what === 'perf' ? await spent(cdp) : null;
    if (before !== null) await page.evaluate(() => window.__lab.start());
    else mkdirSync(dir, { recursive: true });
    const clip = env('SHOT', '') ? Object.fromEntries(env('SHOT').split(',').map((v, i) => [['x', 'y', 'width', 'height'][i], Number(v)])) : undefined;
    let dropped = false;
    let f = 0;
    for (let t = start; t < end - 0.01; t += step, f++) {
      await act(t);
      if (t >= drop && !dropped) {
        dropped = true;
        await page.evaluate(() => window.__room.drop());
      }
      await page.clock.runFor(step);
      if (what === 'frames') await page.screenshot({ path: join(dir, `f${String(f).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 88, clip });
    }
    const used = before !== null ? await spent(cdp, before) : 0;
    const lab = await page.evaluate(() => {
      const { felt, contexts, calls, triangles, js, whole } = window.__lab;
      return { felt, contexts, calls, triangles, js, whole };
    });
    const of = (a) => {
      const s = a.slice().sort((x, y) => x - y);
      return { p25: +s[Math.floor(s.length * 0.25)]?.toFixed(2), p50: +s[Math.floor(s.length * 0.5)]?.toFixed(2), p95: +s[Math.floor(s.length * 0.95)]?.toFixed(2) };
    };
    const n = lab.js.length;
    const out = what === 'perf' ? { frames: n, cpu: +(used / n).toFixed(2), js: of(lab.js), whole: of(lab.whole), calls: Math.round(lab.calls / n), triangles: Math.round(lab.triangles / n), contexts: lab.contexts } : { frames: f, felt: lab.felt, contexts: lab.contexts };
    console.log(JSON.stringify(out));
    if (what === 'frames') writeFileSync(join(dir, 'told.json'), JSON.stringify(out));
  } finally {
    await stop();
  }
}

const [what, recPath, dir, W = '390', H = '844'] = process.argv.slice(2);
if (!['frames', 'perf'].includes(what) || !recPath || !dir) {
  console.error('node scripts/phone-local.mjs frames|perf <game.json> <dir> [W H]');
  process.exit(1);
}
await run(what, resolve(recPath), resolve(dir), Number(W), Number(H));
process.exit(0);
