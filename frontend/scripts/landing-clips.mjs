#!/usr/bin/env node
/**
 * Every recording of a game on the landing with one command (LOCAL ONLY), run from frontend/:
 *
 *   node scripts/landing-clips.mjs [--only stand,chase,track,snow,battle] [--work <dir>] [--keep] [--no-cut]
 *
 * For each movement game: a real local round with 24 bots is recorded (backend/scripts/live_stand_local.py), the projector
 * (stand-local.mjs replay, 1280 × 720) and one pupil's phone (phone-local.mjs frames, 390 × 844, given out at 400 × 866)
 * are drawn from that one recording at the same milliseconds, 25 frames a second, each joined to its own beginning with
 * the same short dissolve, encoded, and cut into parts by footage-parts.mjs. The definitions for src/lib/footage.ts and
 * the colours of the projector's left edge for home3/games.ts go to <work>/defs.txt. «Битва с монстром» is drawn by
 * battle-local.mjs from the app's demo server, the rest is the same.
 *
 * --keep takes the recordings and the projector's films that <work> already has; --no-cut leaves public/game/footage alone (the clips
 * stay in <work>). The pupil is one who answers right after the longest way inside the clip; both screens call them «Вы».
 *
 * Needs ffmpeg, ffprobe, a Python with the backend's packages (MELDY_PY) and Playwright (the project's or on NODE_PATH).
 * Without a graphics card the browser draws on the processor: about five minutes a game.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const front = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = (k) => args.includes(`--${k}`);
const opt = (k, d) => (has(k) ? args[args.indexOf(`--${k}`) + 1] : d);

const FPS = 25;
const FRAME = 1000 / FPS;
/** A camera that travels in the open air costs more than the arena: KB for those two projectors. */
const AIR = { track: 1000, snow: 1000 };
/** Frames of the dissolve that joins a clip's end to its beginning. */
const JOIN = 8;
const BOTS = 24;
const LIMIT = { wall: 900, phone: 450 };

/**
 * One game: its question, the seconds of the round, the bots' seed, and the clip: `from` ms after the round opens, `to` ms after
 * the blow. Every question's right answer is a plain fact.
 */
const GAMES = {
  stand: { q: ['Какая планета ближе всего к Солнцу?', ['Венера', 'Меркурий', 'Марс', 'Земля'], 1], time: 10, seed: 11, from: 2000, to: 2750 },
  chase: { q: ['Какой город столица Австралии?', ['Сидней', 'Мельбурн', 'Канберра', 'Перт'], 2], time: 10, seed: 24, from: 2000, to: 2750 },
  track: { q: ['Кто написал «Капитанскую дочку»?', ['Гоголь', 'Лермонтов', 'Пушкин', 'Толстой'], 2], time: 10, seed: 13, from: 3400, to: 3200, ahead: 0 },
  snow: { q: ['Чему равно 7 × 8?', ['54', '48', '64', '56'], 3], time: 10, seed: 14, from: 3400, to: 3200 },
};

/** «Битва с монстром» is the app's own demo game (battle-local.mjs): ms from the opening of its question. */
const BATTLE = { from: 1200, to: 9200 };

const only = opt('only', [...Object.keys(GAMES), 'battle'].join(',')).split(',');
const work = resolve(opt('work', mkdtempSync(join(tmpdir(), 'landing-clips-'))));
mkdirSync(work, { recursive: true });
const wait = (child) => new Promise((ok, fail) => child.on('exit', (code) => (code ? fail(new Error(`${child.spawnfile} ${child.spawnargs[1]} stopped with ${code}`)) : ok())));
const node = (script, list, env) => wait(spawn(process.execPath, [join(front, 'scripts', script), ...list], { cwd: front, stdio: 'inherit', env: { ...process.env, ...env } }));
const ffmpeg = (list) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...list], { stdio: ['ignore', 'inherit', 'inherit'] });

/** Plays the round and keeps what the projector received. */
async function record(kind, game, file) {
  const questions = join(work, `${kind}-questions.json`);
  writeFileSync(questions, JSON.stringify([game.q]));
  const script = join(front, '..', 'backend', 'scripts', 'live_stand_local.py');
  await wait(
    spawn(process.env.MELDY_PY ?? 'python3', [script, '--local', '--auto', '--record', file, '--bots', String(BOTS), '--kind', kind, '--seed', String(game.seed), '--time', String(game.time), '--questions-file', questions, '--port', process.env.ROOM_PORT ?? '8391'], { stdio: ['ignore', 'ignore', 'inherit'] }),
  );
}

const states = (rec) => rec.ws.filter(([, k, d]) => k === 't' && d.includes('"k":"state"')).map(([t, , d]) => [t, JSON.parse(d)]);
const people = (b64) => {
  const b = Buffer.from(b64, 'base64');
  return Array.from({ length: b.readUInt16LE(2) }, (_, i) => [b.readUInt16LE(16 + 8 * i), b.readUInt16LE(18 + 8 * i) / 10, b.readUInt16LE(20 + 8 * i) / 10]);
};

/** The pupil of the phone: right, and with the longest way walked inside the clip. */
function pupil(rec, res, from, blow) {
  const right = new Set(res.pts.map(([id]) => id));
  const way = new Map();
  const last = new Map();
  for (const [t, k, d] of rec.ws) {
    if (k !== 'b' || t < from || t > blow) continue;
    for (const [id, x, y] of people(d)) {
      const was = last.get(id);
      if (was && right.has(id)) way.set(id, (way.get(id) ?? 0) + Math.hypot(x - was[0], y - was[1]));
      last.set(id, [x, y]);
    }
  }
  return [...way].sort((a, b) => b[1] - a[1])[0][0];
}

/** The pupil's name becomes «Вы» wherever the recording says it. */
function rename(rec, id) {
  let name = null;
  for (const [, k, d] of rec.ws) if (k === 't' && name === null) {
    const m = JSON.parse(d);
    name = m.t === 'add' && m.e[0] === id ? m.e[3] : (m.roster?.find((e) => e[0] === id)?.[3] ?? null);
  }
  const text = JSON.stringify(rec).replaceAll(`"name": "${name}"`, '"name": "Вы"').replaceAll(`"name":"${name}"`, '"name":"Вы"').replaceAll(`\\"name\\":\\"${name}\\"`, '\\"name\\":\\"Вы\\"').replaceAll(`,\\"${name}\\",`, ',\\"Вы\\",');
  return JSON.parse(text);
}

/**
 * The phone's copy of the recording. The room tells positions ten times a second, and a real phone moves its own character
 * under the finger on every frame; here four positions are put between every two, so it walks as smoothly. The finger of
 * `touches` moves the page's stick only: the welcome says a speed of 0, for the way is the recording's.
 */
function smooth(rec) {
  const ws = [];
  let was = null;
  for (const [t, k, d] of rec.ws) {
    if (k === 'b') {
      const now = Buffer.from(d, 'base64');
      if (was) {
        const at = new Map(people(d).map(([id], i) => [id, 16 + 8 * i]));
        for (let j = 1; j < 5; j++) {
          const mid = Buffer.from(was.b);
          const mix = (a, b) => Math.round(a + ((b - a) * j) / 5);
          mid.writeUInt32LE(mix(was.b.readUInt32LE(8), now.readUInt32LE(8)), 8);
          for (let i = 0, o = 16; i < mid.readUInt16LE(2); i++, o += 8) {
            const n = at.get(mid.readUInt16LE(o));
            if (n === undefined) continue;
            const [x0, y0, x1, y1] = [mid.readUInt16LE(o + 2), mid.readUInt16LE(o + 4), now.readUInt16LE(n + 2), now.readUInt16LE(n + 4)];
            if (Math.hypot(x1 - x0, y1 - y0) > 800) continue;
            mid.writeUInt16LE(mix(x0, x1), o + 2);
            mid.writeUInt16LE(mix(y0, y1), o + 4);
          }
          ws.push([was.t + ((t - was.t) * j) / 5, 'b', mid.toString('base64')]);
        }
      }
      was = { t, b: now };
    }
    ws.push([t, k, d.includes('"t":"welcome"') ? JSON.stringify({ ...JSON.parse(d), speed: 0 }) : d]);
  }
  // the room's ticks must go up from one snapshot to the next
  let tick = 0;
  for (const m of ws) if (m[1] === 'b') {
    const b = Buffer.from(m[2], 'base64');
    b.writeUInt32LE((tick += 1), 4);
    m[2] = b.toString('base64');
  }
  return { ...rec, ws: ws.sort((a, b) => a[0] - b[0]) };
}

/** Where the phone's stick rests and the round's button is, CSS px of 390 × 844, and how far the stick is pulled. */
const STICK = { x: 104, y: 742, reach: 44 };
const BUTTON = { x: 318, y: 773 };

/**
 * The pupil's fingers for phone-local.mjs (ACTS): one pulls the stick the way the character goes in the recording, the
 * other presses the round's button a moment before its snowball leaves.
 */
function touches(rec, id, from, to) {
  const way = [];
  const throws = [];
  let threw = false;
  for (const [t, k, d] of rec.ws) {
    if (k !== 'b') continue;
    const b = Buffer.from(d, 'base64');
    for (let i = 0, o = 16; i < b.readUInt16LE(2); i++, o += 8) {
      if (b.readUInt16LE(o) !== id) continue;
      way.push([t, b.readUInt16LE(o + 2) / 10, b.readUInt16LE(o + 4) / 10]);
      const flag = (b.readUInt16LE(o + 6) & 128) !== 0;
      if (flag && !threw) throws.push(t);
      threw = flag;
    }
  }
  const acts = [];
  let down = false;
  let [px, py] = [0, 0];
  for (let i = 1; i < way.length; i++) {
    const [t, x, y] = way[i];
    if (t < from - 600 || t > to) continue;
    const [dx, dy] = [x - way[i - 1][1], y - way[i - 1][2]];
    const d = Math.hypot(dx, dy);
    if (d < 4 || d > 60) {
      if (down) acts.push([way[i - 1][0], 1, 'up']);
      down = false;
      [px, py] = [0, 0];
      continue;
    }
    if (!down) acts.push([way[i - 1][0], 1, 'down', STICK.x, STICK.y]);
    down = true;
    // a finger turns, it does not jump
    [px, py] = [px + (dx / d - px) * 0.6, py + (dy / d - py) * 0.6];
    acts.push([way[i - 1][0] + 40, 1, 'move', STICK.x + px * STICK.reach, STICK.y + py * STICK.reach]);
  }
  for (const t of throws) if (t > from && t < to) acts.push([t - 60, 2, 'down', BUTTON.x, BUTTON.y], [t + 80, 2, 'up']);
  return acts;
}

/**
 * Joins the clip's end to its beginning and encodes it: the frames were drawn from JOIN frames before the clip, and those
 * dissolve into its last ones. Softer until the file is within its limit.
 */
function encode(input, size, out, kb) {
  const graph = `[0:v]${size}setsar=1,format=yuv420p,split[a][b];[b]trim=end_frame=${JOIN},setpts=PTS-STARTPTS[pre];[a]trim=start_frame=${JOIN},setpts=PTS-STARTPTS[clip];[clip][pre]xfade=transition=fade:duration=${JOIN / FPS}:offset=${encode.seconds - JOIN / FPS},trim=end_frame=${encode.frames}[v]`;
  for (let crf = 22; crf <= 38; ) {
    ffmpeg([...input, '-filter_complex', graph, '-map', '[v]', '-an', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slower', '-profile:v', 'high', '-crf', String(crf), '-g', '300', '-bf', '6', '-aq-mode', '3', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out]);
    const over = statSync(out).size / (kb * 1024);
    if (over <= 1) return crf;
    crf += Math.max(1, Math.floor(5 * Math.log2(over)));
  }
  throw new Error(`${out} does not fit ${kb} KB`);
}

/** The projector's left edge at its top, quarter, middle and bottom: the field round it takes them. */
function edge(png) {
  return [0.02, 0.27, 0.52, 0.97].map((y) => {
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-vf', `format=rgb24,crop=iw*0.02:ih*0.04:0:ih*${y}-ih*0.02,scale=1:1:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-']);
    return `#${[...rgb.subarray(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  });
}

/** Encodes both screens of a game, cuts them into parts and writes down what to paste. `inputs`: ffmpeg's for each side. */
function give(kind, inputs) {
  const defs = [];
  for (const side of ['wall', 'phone']) {
    const out = join(work, `${kind}-${side}.mp4`);
    const crf = encode(inputs[side], side === 'phone' ? 'scale=400:866:flags=lanczos,' : '', out, (side === 'wall' && AIR[kind]) || LIMIT[side]);
    const png = join(work, `${kind}-${side}.png`);
    ffmpeg(['-i', out, '-frames:v', '1', png]);
    const frames = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out]).toString().trim();
    console.log(`${kind} ${side}: ${frames} frames, ${Math.round(statSync(out).size / 1024)} KB at CRF ${crf}`);
    if (side === 'wall') defs.push(`// ${kind}: edge ${JSON.stringify(edge(png))}`);
    if (has('no-cut')) continue;
    const cut = spawnSync(process.execPath, [join(front, 'scripts', 'footage-parts.mjs'), out, png, `landing-${kind}${side === 'phone' ? '-phone' : ''}`], { encoding: 'utf8' });
    if (cut.status) throw new Error(cut.stderr);
    console.log(cut.stderr.trim());
    defs.push(cut.stdout);
  }
  appendFileSync(join(work, 'defs.txt'), `${defs.join('\n')}\n`);
}

const pictures = (dir) => ['-framerate', String(FPS), '-i', join(dir, 'f%03d.jpg')];
/** The clip's length, for `encode`. */
const length = (from, to) => Object.assign(encode, { frames: (to - from) / FRAME, seconds: (to - from) / 1000 });
// a film has no teacher: the footer's buttons and the site's name go, the corner's timer and counters stay
const HIDE = '.lvst-foot,.lvst-brand,.lvst button{display:none!important}';

async function battle() {
  length(BATTLE.from, BATTLE.to);
  const times = [String(BATTLE.from - JOIN * FRAME), String(BATTLE.to)];
  const [wall, phone] = [join(work, 'battle-wall'), join(work, 'battle-phone')];
  await node('battle-local.mjs', ['host', wall, '1280', '720', '1', ...times], { HIDE, PORT: '3393', VITE_CACHE: join(work, 'vite-wall') });
  await node('battle-local.mjs', ['phone', phone, '390', '844', '2', ...times], { PORT: '3394', VITE_CACHE: join(work, 'vite-phone') });
  give('battle', { wall: pictures(wall), phone: pictures(phone) });
}

async function round(kind) {
  const game = GAMES[kind];
  const raw = join(work, `${kind}.json`);
  if (!has('keep') || !existsSync(raw)) await record(kind, game, raw);
  let rec = JSON.parse(readFileSync(raw, 'utf8'));
  const [, open] = states(rec).find(([, s]) => s.phase === 'open');
  const [seen, { res }] = states(rec).find(([, s]) => s.phase === 'reveal');
  const shift = seen - res.at; // the room's clock to the recording's
  const from = Math.round((open.opens + shift + game.from) / FRAME) * FRAME;
  const to = Math.round((seen + game.to) / FRAME) * FRAME;
  const id = pupil(rec, res, from, seen);
  rec = rename(rec, id);
  const wallJson = join(work, `${kind}-wall.json`);
  const phoneJson = join(work, `${kind}-phone.json`);
  writeFileSync(wallJson, JSON.stringify(rec));
  writeFileSync(phoneJson, JSON.stringify(smooth(rec)));
  length(from, to);
  console.log(`${kind}: ${from}–${to} ms (${encode.seconds} s), the blow at ${((seen - from) / 1000).toFixed(2)} s, pupil ${id}, right ${res.stood} of ${res.of}`);

  const START_MS = String(from - JOIN * FRAME);
  const film = { START_MS, END_MS: String(to), FPS: String(FPS) };
  const wall = join(work, `${kind}-wall`, 'stand-1280x720.mp4');
  if (!has('keep') || !existsSync(wall)) await node('stand-local.mjs', ['replay', wallJson, dirname(wall), '1280', '720'], {
    ...film, QUERY: '&q=0&aa=1', CRF: '10', PRESET: 'fast', JPEG_Q: '96', HIDE, VPORT: '3391', VITE_CACHE: join(work, 'vite-wall'),
  });
  const pics = join(work, `${kind}-phone`);
  // half a frame ahead (`ahead`), so that its seconds change on the projector's frame and not on the next one
  const { ahead = FRAME / 2 } = GAMES[kind];
  await node('phone-local.mjs', ['frames', phoneJson, pics, '390', '844'], {
    START_MS: String(Number(START_MS) + ahead), END_MS: String(to + ahead), WARM_MS: '4000', FPS: String(FPS), ID: String(id), DSF: '2', ACTS: JSON.stringify(touches(rec, id, from - JOIN * FRAME, to)), PORT: '3392', VITE_CACHE: join(work, 'vite-phone'),
  });
  give(kind, { wall: ['-i', wall], phone: pictures(pics) });
}

for (const kind of only) await (kind === 'battle' ? battle() : round(kind));
console.log(`done: ${work}`);
process.exit(0);
