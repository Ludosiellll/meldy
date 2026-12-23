/**
 * The games' part of the landing as data (owner, 23.12: «на главном экране тоже это все отразить надо»): one entry a game,
 * in the order of the row under the film. The heading's number, the row, the stage and the static first screen
 * (index.html) all come from `landingGames()`.
 *
 * To add a game: record it twice from one replay (the projector 1280 × 720 and a player's phone 400 × 866, the same
 * milliseconds, 25 fps), cut both with `node scripts/footage-parts.mjs`, paste the printed definitions into
 * lib/footage.ts, and give them here as `wall` and `phone` with the colours of the projector's left edge as `edge`. A game
 * without its recording never shows, so the page is whole with three games and with five.
 */
import {
  LANDING_BATTLE,
  LANDING_BATTLE_PHONE,
  LANDING_CHASE,
  LANDING_CHASE_PHONE,
  LANDING_STAND,
  LANDING_STAND_PHONE,
  type Footage,
} from '../../lib/footage';

/**
 * Whether the page shows «Полоса препятствий» and «Снежки»: the same switch as the games page's
 * (components/games/copyGames.ts NEW_GAMES_READY; one constant once both are in one branch).
 */
export const NEW_GAMES_READY: boolean = false;

export type GameId = 'battle' | 'stand' | 'chase' | 'track' | 'snow';

export interface LandingGame {
  id: GameId;
  /** The game's own name (components/live/host/copy.ts). */
  name: string;
  /** The rule as the player reads it: one or two short sentences. */
  rule: string;
  /** What the recording shows, for those who do not see it. */
  alt: string;
  /** The projector and one player's phone in the same game; null until they are recorded. */
  wall: Footage | null;
  phone: Footage | null;
  /**
   * The colours of the projector's left edge at its top, quarter, middle and bottom: the field round the recording takes
   * them, so the recording has no border. `ink` is the text on that field.
   */
  edge: readonly [string, string, string, string];
  ink: 'light' | 'dark';
}

/** The arena at night, where the three first games are played: one field for all three. */
const NIGHT = ['#282153', '#1e1c46', '#131a38', '#080a21'] as const;

const ALL: readonly LandingGame[] = [
  {
    id: 'stand',
    name: 'Встань на ответ',
    rule: 'Встаньте на верный ответ. Остальной пол провалится.',
    alt: 'Игра «Встань на ответ» на проекторе. Класс бежит к ответам, потом пол под неверными ответами проваливается. Устояли 18 из 30.',
    wall: LANDING_STAND,
    phone: LANDING_STAND_PHONE,
    edge: NIGHT,
    ink: 'light',
  },
  {
    id: 'chase',
    name: 'Убеги от Дедлайна',
    rule: 'Дедлайн гонится за классом. Успейте встать на верный ответ.',
    alt: 'Игра «Убеги от Дедлайна» на проекторе. Класс убегает и встаёт на ответы, потом неверный пол проваливается. Устояли 15 из 24.',
    wall: LANDING_CHASE,
    phone: LANDING_CHASE_PHONE,
    edge: NIGHT,
    ink: 'light',
  },
  {
    id: 'battle',
    name: 'Битва с монстром',
    rule: 'Весь класс бьёт монстра верными ответами.',
    alt: 'Игра «Битва с монстром» на проекторе. Класс отвечает на вопрос, и верные ответы бьют злой будильник. Верно ответили 20 из 24.',
    wall: LANDING_BATTLE,
    phone: LANDING_BATTLE_PHONE,
    edge: NIGHT,
    ink: 'light',
  },
  {
    id: 'track',
    name: 'Полоса препятствий',
    rule: 'Добегите до ворот с верным ответом.',
    alt: 'Игра «Полоса препятствий» на проекторе. Класс бежит к воротам с ответами мимо вертушек и мячей.',
    wall: null,
    phone: null,
    edge: ['#62c471', '#62c471', '#62c471', '#62c471'],
    ink: 'dark',
  },
  {
    id: 'snow',
    name: 'Снежки',
    rule: 'Попадите снежком в вагон с верным ответом.',
    alt: 'Игра «Снежки» на проекторе. Класс бросает снежки в вагоны с ответами.',
    wall: null,
    phone: null,
    edge: ['#a9b7de', '#a9b7de', '#a9b7de', '#a9b7de'],
    ink: 'dark',
  },
];

const NEW: ReadonlySet<GameId> = new Set<GameId>(['track', 'snow']);

/** A game with its two recordings. */
export type RecordedGame = LandingGame & { wall: Footage; phone: Footage };

/** The games the page shows, in the row's order: recorded, and the two new ones only when they are out. */
export function landingGames(ready: boolean = NEW_GAMES_READY): readonly RecordedGame[] {
  return ALL.filter((game): game is RecordedGame => game.wall !== null && game.phone !== null && (ready || !NEW.has(game.id)));
}
