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
 * The landing's recordings (components/home3; owner, 23.12: the games on the main page): the app's own screens, 25 fps,
 * no sound, each starting on a frame that explains it, for that frame is its poster too. Each cut is made by
 * `node scripts/footage-parts.mjs <in.mp4> <poster> <name>`, which prints the definition pasted here.
 *
 * A game is two cuts of the same milliseconds of one game: the projector (1280 × 720, `/stand` or the host's screen) and
 * the phone of one player in it (400 × 866). The page keeps them in step (lib/footageSync).
 */

/**
 * «Встань на ответ» on the projector: 24 players, the ringing alarm clock, «Какая планета ближе всего к Солнцу?», the
 * floor under the wrong answers falls, «Устояли 18 из 24». 812 KB in 9 parts.
 */
export const LANDING_STAND: Footage = {
  ...files('landing-stand', 'd71cbaee3a', 9),
  width: 1280,
  height: 720,
  duration: 11,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: '#1a1b41',
};

/**
 * The same game on the phone of one player: from «Венера» to «Меркурий», then «Верно». 421 KB in 5 parts.
 */
export const LANDING_STAND_PHONE: Footage = {
  ...files('landing-stand-phone', 'a9c9194fee', 5),
  width: 400,
  height: 866,
  duration: 11,
  type: 'video/mp4; codecs="avc1.64001f"',
  backdrop: '#1a1b41',
};

/**
 * «Убеги от Дедлайна» on the projector: 24 players, two hunters, «Какой город столица Австралии?», «Устояли 13 из 24». 894 KB in 10 parts.
 */
export const LANDING_CHASE: Footage = {
  ...files('landing-chase', '71c99195b6', 10),
  width: 1280,
  height: 720,
  duration: 11,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: '#1a1b41',
};

/**
 * The same chase on the phone of a player who runs across the whole floor to «Канберра» and stands. 439 KB in 5 parts.
 */
export const LANDING_CHASE_PHONE: Footage = {
  ...files('landing-chase-phone', '36f97aec6f', 5),
  width: 400,
  height: 866,
  duration: 11,
  type: 'video/mp4; codecs="avc1.64001f"',
  backdrop: '#1a1b41',
};

/**
 * «Битва с монстром» on the projector: 24 players answer «Кто написал „Капитанскую дочку“?», the hits land, «Верно
 * 20 из 24». 829 KB in 9 parts.
 */
export const LANDING_BATTLE: Footage = {
  ...files('landing-battle', '44a6b23215', 9),
  width: 1280,
  height: 720,
  duration: 8,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: '#1a1b41',
};

/**
 * The same question on a player's phone: the four answers, the class's answers counted as on the projector, «Верно», the
 * monster's health going down. 145 KB in 2 parts.
 */
export const LANDING_BATTLE_PHONE: Footage = {
  ...files('landing-battle-phone', '7867a29992', 2),
  width: 400,
  height: 866,
  duration: 8,
  type: 'video/mp4; codecs="avc1.64001f"',
  backdrop: '#f1f2ed',
};

/**
 * «Полоса препятствий» on the projector: 24 players past the turning bars and the balls to «Кто написал „Капитанскую
 * дочку“?», the wrong gates shut, «Верно 15 из 24». 985 KB in 11 parts.
 */
export const LANDING_TRACK: Footage = {
  ...files('landing-track', '6ec9927bc9', 11),
  width: 1280,
  height: 720,
  duration: 10.08,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: 'linear-gradient(#2956bb 50%, #797fa6 50%)',
};

/**
 * The same run on the phone of one player: the stick, the gates, «Верно». 421 KB in 5 parts.
 */
export const LANDING_TRACK_PHONE: Footage = {
  ...files('landing-track-phone', '2375964fdd', 5),
  width: 400,
  height: 866,
  duration: 10.08,
  type: 'video/mp4; codecs="avc1.64001f"',
  backdrop: 'linear-gradient(#2855b8 50%, #bfbfb3 50%)',
};

/**
 * «Снежки» on the projector: 24 players throw at the wagons of «Чему равно 7 × 8?» and run from the big snowballs,
 * «Верно 14 из 24». 984 KB in 11 parts.
 */
export const LANDING_SNOW: Footage = {
  ...files('landing-snow', 'd1d8178c02', 11),
  width: 1280,
  height: 720,
  duration: 10.08,
  type: 'video/mp4; codecs="avc1.640028"',
  backdrop: 'linear-gradient(#2b4083 50%, #8f9dcd 50%)',
};

/**
 * The same yard on the phone of one player: the stick, «Бросить», «Верно». 419 KB in 5 parts.
 */
export const LANDING_SNOW_PHONE: Footage = {
  ...files('landing-snow-phone', '94bd065065', 5),
  width: 400,
  height: 866,
  duration: 10.08,
  type: 'video/mp4; codecs="avc1.64001f"',
  backdrop: 'linear-gradient(#2b3c7d 50%, #8d9ccb 50%)',
};

/**
 * An answer aloud on a phone, the landing's oral exam. 600 × 1298, 16.16 s, 335 KB in 4 parts.
 * Re-cut 19.11 (the owner: «мне нравится концепция экрана телефона, но что-то тут не так» — the cut that stood here
 * showed one moment of an answer, the lower third of its screen empty): the whole phone screen of the take the deck's
 * slide 10 is cut from, in four steps (deck/cf11/motion/landing-oral.html). 23.12: straight cuts between the screens, the
 * dissolves laid one text over another.
 */
export const LANDING_ORAL: Footage = {
  ...files('landing-oral', '343e6fd20a', 4),
  width: 600,
  height: 1298,
  duration: 16.16,
  type: 'video/mp4; codecs="avc1.640029"',
  backdrop: '#f2f3ee',
};

/**
 * The second at which each step of LANDING_ORAL begins (the answer aloud; the key points heard; the examiner's
 * question; the result): the page lights the step that plays (home3/Study, copy3 STUDY.oral.steps). Printed by the
 * film's page as window.__film.steps.
 */
export const LANDING_ORAL_STEPS: readonly number[] = [0, 2.27, 6.37, 9.63];

/** The step that plays at second `t`: the last one begun (0 before the first). */
export function footageStep(starts: readonly number[], t: number): number {
  let step = 0;
  for (let n = 0; n < starts.length; n += 1) if (t >= starts[n]) step = n;
  return step;
}

/**
 * «Конспект и карточки» on a computer: the finished lecture of the public example (/try/lecture), «Ключевые тезисы», then
 * the cards, one of them opened. Result only, no upload form (the judge of 23.12); the last second returns to the start.
 * 1216 × 884, 374 KB in 5 parts.
 */
export const LANDING_LECTURE_WIDE: Footage = {
  ...files('landing-lecture-wide', 'a39fffc62e', 5),
  width: 1216,
  height: 884,
  duration: 10.8,
  type: 'video/mp4; codecs="avc1.640032"',
  backdrop: '#f2f2ef',
};

/** The same lecture in the app's phone layout, for a narrow screen. 780 × 900, 314 KB in 4 parts. */
export const LANDING_LECTURE_PHONE: Footage = {
  ...files('landing-lecture-phone', '4a32282ea0', 4),
  width: 780,
  height: 900,
  duration: 11.6,
  type: 'video/mp4; codecs="avc1.640032"',
  backdrop: '#f2f2ef',
};

/**
 * «План по дням»: a demo exam's page as the app makes it. The day («Сегодня 86 вопросов, около 45 минут»), its four
 * subjects, then the plan up to the exam. One cut for a computer and a phone, so both show the same plan. The sheet with
 * the plan is recorded without the shade over the page behind it. 780 × 920, 386 KB in 5 parts.
 */
export const LANDING_PLAN: Footage = {
  ...files('landing-plan', 'f2e0443485', 5),
  width: 780,
  height: 920,
  duration: 10.4,
  type: 'video/mp4; codecs="avc1.640032"',
  backdrop: '#f2f3ee',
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
  LANDING_STAND,
  LANDING_STAND_PHONE,
  LANDING_CHASE,
  LANDING_CHASE_PHONE,
  LANDING_BATTLE,
  LANDING_BATTLE_PHONE,
  LANDING_TRACK,
  LANDING_TRACK_PHONE,
  LANDING_SNOW,
  LANDING_SNOW_PHONE,
  LANDING_ORAL,
  LANDING_LECTURE_WIDE,
  LANDING_LECTURE_PHONE,
  LANDING_PLAN,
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
