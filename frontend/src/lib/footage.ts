/**
 * Real footage of the app (a screen recording) played in a page, where a drawn clip would only be a picture of it: the
 * guide's «Игра в классе» and the test page's first-use tip show the class running to the answers on the projector.
 *
 * The video is one MP4 file (H.264, no sound) cut into parts of under 100 KB: the Hugging Face Space refuses a pushed
 * binary file over 100 KB (backend/tests/test_space_binaries.py). The page fetches the parts, joins them in order into
 * one Blob and plays it from an object URL (the CSP's media-src has blob:). Every name carries the first ten hex digits
 * of the whole video's SHA-256, so nginx keeps the files for a year (nginx.conf, location ~ ^/game/footage/) and a new
 * cut gets new names. The player is components/film/Footage.tsx.
 */

export interface Footage {
  /** The video's parts in order: joined, they are the MP4 file. */
  parts: readonly string[];
  /** A still of the footage at the same frame size: shown until the video plays, and alone with reduced motion. */
  poster: string;
  /** The frame (px). */
  width: number;
  height: number;
  /** The length (s). */
  duration: number;
  /** The MIME type with its codecs: a browser that cannot play it is not sent the parts. */
  type: string;
  /** The colour of the frame's edges (any CSS background): bars around the frame in it read as part of the picture. */
  backdrop: string;
}

const DIR = `${import.meta.env.BASE_URL ?? '/'}game/footage/`;

/** A cut's files: `<name>-<hash>-1.bin` … `-<count>.bin` and `<name>-<hash>-poster.webp`. */
function files(name: string, hash: string, count: number) {
  return {
    parts: Array.from({ length: count }, (_, at) => `${DIR}${name}-${hash}-${at + 1}.bin`),
    poster: `${DIR}${name}-${hash}-poster.webp`,
  };
}

/**
 * «Встань на ответ» on the projector (the real 3D screen, a recorded game with 30 players):
 * 6.6 s of the class running from the boss to the four answers («Какая планета ближе всего к Солнцу?»), then 4.2 s of
 * the boss's stomp, the wrong floor falling and «Устояли 18 из 30». 800 × 450, 25 fps, 465 KB in five parts.
 * The backdrop is the scene's own dark violet, sampled from the frame's top and bottom rows.
 */
export const STAND_RUN: Footage = {
  ...files('stand-run', '46f8c5a7ae', 5),
  width: 800,
  height: 450,
  duration: 10.8,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: 'linear-gradient(#2a2356 50%, #28224e 50%)',
};

/**
 * The same 10.8 s on one student's phone: the real phone page (/play, 390 × 844, the 3D view) drawn frame by frame from
 * the same recorded game (deck/cf11/media/product/masters/12-game-rec.json, the recording STAND_RUN's projector was
 * drawn from), following Лёва, who runs from the far right across the floor to «А Меркурий» and stands («Вы на ответе»),
 * then the stomp, the floor falling under the others and his «Верно +980». The same two spans of the recording at the
 * same 25 fps, so frame k here is the moment of STAND_RUN's frame k: a page plays the two in step (lib/footageSync).
 * 360 × 780, 370 KB in four parts; the poster is the moment of STAND_RUN's poster. The backdrop is the page's own top
 * and bottom.
 *
 * STAND_RUN's frame k is the projector replay's frame 315 + k (k < 165) or 595 + k, which shows the recording's ms
 * (frame + 1) × 40: 12 640–19 200 and 30 440–34 600. The phone's frames are those ms of
 * `deck/cf11/tools/record/stand_phone_replay.mjs 12-game-rec.json <dir> --follow 12 --end 34600
 * --windows 12640-19200,30440-34600`, in the cut's order, encoded with x264 (High 4.0, CRF 31, a key frame every 4 s,
 * yuv420p, BT.709, faststart, no sound).
 */
export const STAND_RUN_PHONE: Footage = {
  ...files('stand-run-phone', '1897562cbf', 4),
  width: 360,
  height: 780,
  duration: 10.8,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: 'linear-gradient(#2a2456 50%, #151535 50%)',
};

/*
 * The landing's tiles (components/home3, the layout «D — Плитки», owner 22.10): screen recordings of the app made for
 * the landing (x264 High 4.1, 30 fps, no sound; the posters are frames chosen from them). A wide cut for a computer,
 * a 4:5 cut for a phone (680 × 850); a page fetches one of the two. Each cut is made by
 * `node scripts/footage-parts.mjs <in.mp4> <poster> <name>`, which prints the definition pasted here.
 */

/**
 * «Ответ вслух, как на экзамене»: the phone of the landing's first screen. 600 × 1298, 16.16 s, 383 KB in 5 parts.
 * Re-cut 19.11 (the owner: «мне нравится концепция экрана телефона, но что-то тут не так» — the cut that stood here
 * showed one moment of an answer, the lower third of its screen empty): the whole phone screen of the take the deck's
 * slide 10 is cut from, in four steps (deck/cf11/motion/landing-oral.html).
 */
export const LANDING_ORAL: Footage = {
  ...files('landing-oral', '83701ed45b', 5),
  width: 600,
  height: 1298,
  duration: 16.16,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f2f3ee',
};

/**
 * The second at which each step of LANDING_ORAL begins (the answer aloud; the key points heard; the examiner's
 * question; the result): the first screen lights the step that plays (home3/HeroTop, copy3 TILES.oralSteps). Printed
 * by the film's page as window.__film.steps.
 */
export const LANDING_ORAL_STEPS: readonly number[] = [0, 2.27, 6.37, 9.63];

/** The step that plays at second `t`: the last one begun (0 before the first). */
export function footageStep(starts: readonly number[], t: number): number {
  let step = 0;
  for (let n = 0; n < starts.length; n += 1) if (t >= starts[n]) step = n;
  return step;
}

/**
 * «Лекция → конспект, карточки, самопроверка» on a computer. 1280 × 800, 19.88 s, 804 KB in 9 parts.
 * Re-cut 19.11 (the owner: «там все резко и ничего не понятно» — a whole page shrunk into the tile, seven hard cuts in
 * fifteen seconds): four numbered steps, the camera close enough for the words to read at the tile's size, one step
 * dissolving into the next. Made in deck/cf11/motion (landing-lecture.html, landing-film.js) from the take of today's
 * app the deck's films are cut from.
 */
export const LANDING_LECTURE_WIDE: Footage = {
  ...files('landing-lecture-wide', 'f0e4944a17', 9),
  width: 1280,
  height: 800,
  duration: 19.88,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f1f2ed',
};

/**
 * The lecture on a phone. 680 × 850, 13.04 s, 458 KB in 5 parts. Re-cut 19.11 from the phone cut that stood here (nine
 * screens in fourteen seconds): four of its screens, each numbered, named and held long enough to read
 * (deck/cf11/motion/landing-lecture-phone.html).
 */
export const LANDING_LECTURE_PHONE: Footage = {
  ...files('landing-lecture-phone', '6ea92a2940', 5),
  width: 680,
  height: 850,
  duration: 13.04,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f1f2ed',
};

/**
 * «Вопросы кафедры → план по дням» on a computer. 1000 × 940, 14.2 s, 341 KB in 4 parts. Re-cut 19.11 with the lecture's
 * clip (deck/cf11/motion/landing-exam.html): its tile is the narrow one of the row, so the clip is nearly square and
 * the camera stays closer still.
 */
export const LANDING_EXAM_WIDE: Footage = {
  ...files('landing-exam-wide', '066a502f2c', 4),
  width: 1000,
  height: 940,
  duration: 14.2,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f1f2ed',
};

/** The exam on a phone. 680 × 850, 12.36 s, 370 KB in 4 parts. Re-cut 19.11 as the lecture's (landing-exam-phone.html). */
export const LANDING_EXAM_PHONE: Footage = {
  ...files('landing-exam-phone', '65ab9ca29c', 4),
  width: 680,
  height: 850,
  duration: 12.36,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f1f2ed',
};

/**
 * The film at the top of the landing (owner, 22.12: «Поставить ролик на сайт»): a drawn film on an animator's paper,
 * solid black figures and one yellow dot (23.12: «Делай силуэтом»), 567 drawings at 24 fps, no sound. A student falls
 * asleep over a pile of notes, runs after a yellow dot across the days up to the exam, catches it, and it becomes the
 * dot of «Meldy.». Drawn by code in deck/genga (README there). It plays once and stays on its last drawing.
 * 1511 KB in 17 parts.
 */
export const LANDING_FILM_WIDE: Footage = {
  ...files('landing-film-wide', '53fe6be0ac', 17),
  width: 1280,
  height: 720,
  duration: 23.63,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#fdfdfd',
};

/** The same film for a phone, 927 KB in 10 parts. */
export const LANDING_FILM_PHONE: Footage = {
  ...files('landing-film-phone', 'ca1b8a3b00', 10),
  width: 960,
  height: 540,
  duration: 23.63,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: '#fdfdfd',
};

/** The film's last drawing, the figure beside «Meldy.»: shown instead of the film where it does not start by itself. */
export const LANDING_FILM_END = `${DIR}landing-film-end-99a5fd61da-poster.webp`;

/** Every cut a page uses (public/game/footage/ holds exactly these and LANDING_FILM_END; lib/footage.test.ts). */
export const ALL_FOOTAGE: readonly Footage[] = [
  STAND_RUN,
  STAND_RUN_PHONE,
  LANDING_ORAL,
  LANDING_LECTURE_WIDE,
  LANDING_LECTURE_PHONE,
  LANDING_EXAM_WIDE,
  LANDING_EXAM_PHONE,
  LANDING_FILM_WIDE,
  LANDING_FILM_PHONE,
];

/** Whether this browser says it can play the footage (asked before anything is fetched). */
export function canPlayFootage(footage: Footage): boolean {
  if (typeof document === 'undefined') return false;
  try {
    return document.createElement('video').canPlayType(footage.type) !== '';
  } catch {
    return false;
  }
}

async function fetchPart(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: 'same-origin' });
  // A missing file comes back as the app's own page (the SPA fallback answers 200 with index.html).
  const kind = response.headers.get('content-type') ?? '';
  if (!response.ok || kind.includes('text/html')) throw new Error(`footage part ${url}: HTTP ${response.status} ${kind}`);
  return response.blob();
}

/** A part, asked for again once if the first try fails. */
async function part(url: string): Promise<Blob> {
  try {
    return await fetchPart(url);
  } catch {
    return fetchPart(url);
  }
}

/** The loads by footage (its parts' names): one per page life, shared by every player. */
const loads = new Map<string, Promise<string>>();

/**
 * The footage as an object URL: its parts fetched (all at once, joined in their order) into one `video/mp4` Blob. The
 * URL is kept for the rest of the page's life, so a second player, or the same chapter shown again, starts at once.
 * Rejects when a part fails twice; the next call then tries again (the caller keeps the poster meanwhile).
 */
export function loadFootage(footage: Footage): Promise<string> {
  const key = footage.parts.join('\n');
  const known = loads.get(key);
  if (known) return known;
  const load = Promise.all(footage.parts.map(part)).then((blobs) =>
    URL.createObjectURL(new Blob(blobs, { type: footage.type.split(';')[0].trim() })),
  );
  loads.set(key, load);
  load.catch(() => {
    if (loads.get(key) === load) loads.delete(key);
  });
  return load;
}
