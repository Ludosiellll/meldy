/**
 * What the projector plays at each moment of a movement round (host/sound.ts has the sounds). One table for the full
 * game and the battle: a battle rolls its drum through the last seconds and thuds with the blow, a full game rings the
 * boss's alarm. Moments that come many at a time are thinned out.
 */
import type { BossKind } from '../../../lib/live/types';
import type { HostSound } from '../host/sound';
import type { RoundCue, RoundId } from './rounds/types';

/** The round's moments and the screen's own: the last five seconds, ice formed or broke on someone. */
export type SceneCue = RoundCue | 'tick' | 'tickLast' | 'freeze' | 'thaw';

/** What a cue's sound depends on. */
export interface CueContext {
  kind: RoundId;
  battle: boolean;
  boss: BossKind;
  /** How many answered right in this round. */
  right: number;
}

type Play = (s: HostSound, n: number, c: CueContext) => void;
type Table = Partial<Record<SceneCue, Play>>;

/** Zero in the rounds without the boss's jump: everything locks, and the drum holds until the blow. */
const lock: Play = (s) => {
  s.slam();
  s.roll(true, 900);
};

const ALL: Table = {
  tick: (s) => s.tick(false),
  tickLast: (s) => s.tick(true),
  start: (s) => s.whoosh(0),
  warn: (s, _n, c) => {
    s.hurry(true);
    if (c.battle) s.roll(true);
    else if (c.boss === 'clock') s.alarm();
    else s.roar();
  },
  cheer: (s, _n, c) => (c.battle ? s.cheer() : s.cheer(c.right)),
  rise: (s) => s.rise(),
  back: (s) => s.restore(),
  roar: (s) => s.roar(),
  stun: (s) => s.boom(),
  freeze: (s) => s.freeze(),
  thaw: (s) => s.shatter(),
};

const RUN: Table = {
  ...ALL,
  zero: (s, _n, c) => {
    if (c.battle) s.roll(false);
    s.stomp();
  },
  blow: (s, _n, c) => {
    s.collapse();
    if (c.battle) s.hit();
  },
  // «Дедлайн» caught someone
  hit: (s) => s.slam(),
};

const TRACK: Table = {
  ...ALL,
  zero: lock,
  blow: (s) => {
    s.collapse();
    s.reveal();
  },
  hit: (s) => s.hit(),
  throw: (s) => s.whoosh(1),
  bounce: (s, n) => s.land(n),
  land: (s, n) => s.land(n),
};

const SNOW: Table = {
  ...ALL,
  zero: lock,
  blow: (s) => {
    s.boom();
    s.reveal();
  },
  hit: (s) => s.hit(),
  buried: (s) => s.hit(),
  throw: (s, n) => s.whoosh(n),
  land: (s, n) => s.land(n),
  // the first volley of a round is announced
  lob: (s, n) => {
    if (n === 0) s.growl();
    s.whoosh(2);
  },
  train: (s) => s.slam(),
  snowman: (s) => s.freeze(1),
  burst: (s) => {
    s.shatter();
    s.roar();
  },
};

const TABLES: Record<RoundId, Table> = { stand: RUN, chase: RUN, track: TRACK, snow: SNOW };

/** Of the moments a whole class makes, one sound in so many ms. A catch in the run round is always heard. */
const THIN: Partial<Record<SceneCue, number>> = { throw: 160, land: 160, bounce: 160, hit: 330, buried: 330 };
const GAPS: Record<RoundId, typeof THIN> = { stand: {}, chase: {}, track: THIN, snow: THIN };

export class CuePlayer {
  private readonly last = new Map<SceneCue, number>();

  constructor(
    private readonly sound: HostSound,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** `n`: which one of several (a landing's note), 0 by default. */
  play(cue: SceneCue, n: number, c: CueContext): void {
    const now = this.now();
    if (now - (this.last.get(cue) ?? -Infinity) < (GAPS[c.kind][cue] ?? 0)) return;
    this.last.set(cue, now);
    TABLES[c.kind][cue]?.(this.sound, n, c);
  }
}
