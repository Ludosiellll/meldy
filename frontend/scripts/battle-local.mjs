#!/usr/bin/env node
/**
 * One question of «Битва с монстром» for the landing (LOCAL ONLY), drawn frame by frame from the app's own demo server
 * (?fake=1: the same seed gives the projector and the phone one game). Called by landing-clips.mjs:
 *
 *   node scripts/battle-local.mjs host|phone <dir> <W> <H> <pixels a point> <start ms> <end ms>
 *
 * The times count from the opening of the question. The demo server is changed only while it is served (`film` below): a
 * school question, bots that answer in the first five seconds, the pupil «Вы», and a phone that asks for the state on the
 * projector's beat (BEAT), so that both screens count the answers on the same frame. The host's run writes when its count
 * changed to <dir>/counts.json, the phone's run does the same: [[ms, answers], …].
 *
 * Env: ANSWER_AT=1800 (when «Вы» answers), BEAT=[ms, …] (when the phone's reads come back), HIDE=<css>, PORT, VITE_CACHE.
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [who, out, W, H, DPR, A, B] = process.argv.slice(2);
const STEP = 40;
const ANSWER_AT = Number(process.env.ANSWER_AT || 1800);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const GAME = '11111111-1111-4111-8111-111111111111';
const HOST = 'H'.repeat(43);
const TOKEN = 'P'.repeat(43);
const PIN = '482913';
/** The demo server answers a read after this long, ms: the phone asks so much before the projector's count changes. */
const LATENCY = 60;
const BEAT = JSON.parse(process.env.BEAT || '[]').map((t) => t - LATENCY - 20);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** For Vite: the demo server as the film needs it. A place that is no longer in the source stops the recording. */
const film = {
  name: 'battle-film',
  transform(code, id) {
    const swap = (list) => list.reduce((text, [from, to]) => {
      if (!text.includes(from)) throw new Error(`battle-local: ${id} no longer has: ${from}`);
      return text.replace(from, to);
    }, code);
    if (id.endsWith('/lib/live/api.ts'))
      return swap([
        ['  return instance;', `  if (!window.__live) {
    window.__live = instance;
    void instance.join('${PIN}', 'Вы', '${TOKEN}', { body: 'bean', colour: 'yellow', eyes: 'round', hat: 'beanie' } as never);
  }
  return instance;`],
        ['return fast ? POLL_FAST_MS : POLL_SLOW_MS;', `const opens = Date.parse((current as { question?: { opens_at?: string } } | null)?.question?.opens_at ?? '');
    const beat = window.__beat && !o.fastIn && Number.isFinite(opens) ? window.__beat.find((t) => t > Date.now() - opens + 5) : undefined;
    return beat !== undefined ? beat - (Date.now() - opens) : fast ? POLL_FAST_MS : 1000;`],
        ['let instance: LiveApi', 'declare global { interface Window { __live?: LiveApi; __beat?: number[] } }\nlet instance: LiveApi'],
      ]);
    if (id.endsWith('/lib/live/fake.ts'))
      return swap([
        ['export const EXAMPLE_QUESTIONS: readonly FakeQuestion[] = [', "export const EXAMPLE_QUESTIONS: readonly FakeQuestion[] = [\n  { text: 'Кто написал «Капитанскую дочку»?', options: ['Пушкин', 'Гоголь', 'Лермонтов', 'Толстой'], key: 0, keepOrder: true },"],
        ['const delay = botFast() ?', 'const delay = botFast() || true ? 900 + (1 - p.bot.speed) * 4200 + random() * 900 : false ?'],
        ['const id = uuid();\n    const g', `const id = auto ? '${GAME}' : uuid();\n    const g`],
        ['hostToken: token()', `hostToken: auto ? '${HOST}' : token()`],
        ['options.questions ?? EXAMPLE_QUESTIONS, options.demoPin', '(options.questions ?? EXAMPLE_QUESTIONS).slice(0, 4), options.demoPin'],
        ['addBots(g, botCount, options.latencyMs === 0 ? 0 : 8000)', 'addBots(g, botCount, 0)'],
      ]);
    return undefined;
  },
};

/** One animation frame at a time, and the CSS animations on the page's own clock. */
function frameScript() {
  const queue = new Map();
  let next = 1;
  window.requestAnimationFrame = (cb) => {
    queue.set(next, cb);
    return next++;
  };
  window.cancelAnimationFrame = (id) => queue.delete(id);
  const seen = new WeakSet();
  window.__frame = (ms) => {
    const cbs = [...queue.values()];
    queue.clear();
    for (const cb of cbs) cb(performance.now());
    for (const a of document.getAnimations()) {
      const end = a.effect?.getComputedTiming().endTime;
      const at = seen.has(a) ? (a.currentTime ?? 0) + ms : 0;
      seen.add(a);
      if (Number.isFinite(end) && at >= end) {
        if (a.playState !== 'finished') a.finish();
        continue;
      }
      a.pause();
      a.currentTime = at;
    }
  };
}

mkdirSync(out, { recursive: true });
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:8999';
const { createServer } = await import('vite');
const server = await createServer({
  root,
  configFile: join(root, 'vite.config.ts'),
  cacheDir: process.env.VITE_CACHE,
  logLevel: 'silent',
  plugins: [{ ...film, enforce: 'pre' }],
  server: { host: '127.0.0.1', port: Number(process.env.PORT || 3170), strictPort: false, hmr: false, watch: { ignored: ['**/*'] }, fs: { allow: [root, realpathSync(join(root, 'node_modules')), dirname(realpathSync(join(root, 'node_modules', 'vite')))] } },
});
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const { chromium } = await import('playwright').catch(() => require('playwright'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'] });
try {
  const phone = who === 'phone';
  const context = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR, isMobile: phone, hasTouch: phone, colorScheme: 'light', locale: 'ru-RU', serviceWorkers: 'block' });
  await context.addInitScript(([g, h, t, pin]) => {
    sessionStorage.setItem(`meldy.live.host.${g}`, h);
    sessionStorage.setItem(`meldy.live.hostinfo.${g}`, JSON.stringify({ title: 'Повторение', joinUrl: `https://meldy.ru/play?pin=${pin}`, containerId: null, quizId: null, source: null, settings: null }));
    sessionStorage.setItem(`meldy.live.pin.${pin}`, g);
    sessionStorage.setItem(`meldy.live.player.${g}`, t);
    sessionStorage.setItem(`meldy.live.mode.${pin}`, 'boss');
    localStorage.setItem('meldy_supabase_route', JSON.stringify({ route: 'direct', until: Date.now() + 36e5 }));
  }, [GAME, HOST, TOKEN, PIN]);
  await context.route('**/api/telemetry**', (r) => r.fulfill({ json: {} }));
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  const url = phone ? `${base}/play?pin=${PIN}&mode=boss&fake=1` : `${base}/live/${GAME}?fake=1&bench&bots=23&q=0&aa=1`;
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!window.__live, null, { timeout: 120000 });
  await sleep(3000);
  const mine = await page.evaluate(([g, t]) => {
    const game = window.__live.peek(g);
    return { topic: game.topic, playerId: [...game.players.values()].find((p) => p.token === t).id };
  }, [GAME, TOKEN]);
  await context.addInitScript(([g, m]) => sessionStorage.setItem(`meldy.live.game.${g}`, JSON.stringify({ ...m, guest: true, joinedAt: null })), [GAME, mine]);
  await page.clock.install({ time: new Date('2026-12-23T09:00:00Z') });
  await context.addInitScript(frameScript);
  if (phone) await context.addInitScript((beat) => (window.__beat = beat), BEAT);
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.addStyleTag({ content: `[class*="tsqd"]{display:none!important}${process.env.HIDE || ''}${phone ? '*:focus,*:focus-visible{outline:none!important}' : ''}` });
  const probe = () => page.evaluate((g) => {
    const s = window.__live?.peek(g);
    return s ? { state: s.state, opens: s.questions[0]?.opensAt ?? 0, now: Date.now(), drawn: window.__stand?.stats?.()?.frames ?? 0 } : null;
  }, GAME);
  // the page loads its modules by the real clock; its own almost stands meanwhile
  for (let i = 0; ; i++) {
    const p = await probe().catch(() => null);
    if (p && (phone || p.drawn > 1)) break;
    if (i > 600) throw new Error('the battle did not start drawing');
    await page.clock.runFor(5);
    await page.evaluate(() => window.__frame?.(5)).catch(() => {});
    await sleep(150);
  }
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  if (!phone) await page.evaluate(() => window.__standManual?.(true));
  let answered = false;
  let n = 0;
  const counts = [];
  for (;;) {
    await page.clock.runFor(STEP);
    await page.evaluate(([s, ph]) => {
      window.__frame(s);
      if (!ph) window.__standStep?.(s / 1000);
    }, [STEP, phone]);
    const p = await probe();
    const t = p.opens ? p.now - p.opens : -Infinity;
    if (!answered && t >= ANSWER_AT) {
      answered = true;
      if (phone) {
        const button = page.locator('button', { hasText: 'Пушкин' }).first();
        await button.dispatchEvent('pointerdown');
        await button.evaluate((e) => e.click());
      } else await page.evaluate(([g, k]) => void window.__live.answer(g, k, 0, 0), [GAME, TOKEN]);
    }
    const count = await page.evaluate(() => Number(/Ответили\s*(\d+)/.exec(document.body.innerText.replace(/\u00a0/g, ' '))?.[1] ?? NaN));
    if (count >= 0 && count !== counts[counts.length - 1]?.[1]) counts.push([t, count]);
    if (t >= +B) break;
    if (t >= +A) await page.screenshot({ path: join(out, `f${String(n++).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 95 });
  }
  writeFileSync(join(out, 'counts.json'), JSON.stringify(counts));
  console.log(`${who}: ${n} frames, answers ${JSON.stringify(counts)}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
