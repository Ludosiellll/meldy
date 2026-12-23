import { describe, expect, it } from 'vitest';
import * as COPY from './copy3';
import { BUILDER_SECTION, CHAPTER_LABELS, CTA, DOORS, FACE, FINAL, GAME, GAMES_SECTION, HEADLINE, INTRO, LEAD, SAMPLE_TEST_URL, SAY, SITE_TITLE_V3, STUDY, bind } from './copy3';
import { landingGames } from './games';

/** Every string of the landing's words, nested objects and arrays included. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

const GAMES = landingGames().flatMap(({ name, rule }) => [name, rule]);
const ALL = [...strings(COPY), ...GAMES, GAMES_SECTION.title(3), GAMES_SECTION.title(5)];
const HEADINGS = [
  HEADLINE,
  GAMES_SECTION.title(3),
  ...landingGames().map(({ name }) => name),
  STUDY.title,
  STUDY.plan.title,
  STUDY.lecture.title,
  STUDY.oral.title,
  BUILDER_SECTION.title,
  FINAL.title,
  ...Object.values(CHAPTER_LABELS),
];
const STATEMENTS = Object.values(SAY).flat();

describe('the landing v3 words (owner, 2026-10-19: plain, no AI-looking lines)', () => {
  it('have no exclamation marks, no wavy-line words, no disclaimers and no inflated words', () => {
    for (const text of ALL) {
      expect(text, text).not.toMatch(/!/);
      expect(text, text).not.toMatch(/не придумывает|не выдумывает|уникальн|революц|мощн|идеальн|волшебн|магия|лучш|невероятн|умн(ый|ая|ое) /i);
    }
  });

  it('on the page itself are plain: short sentences, no chains through «—», «:» or «·», none of our own terms', () => {
    // The owner, 2026-10-21: «бесят эти надписи, ты когда их читаешь нихуя не понятно». The reel's words (SAY,
    // CHAPTER_LABELS, EXAMPLE) are the reel's.
    const page = strings([
      COPY.HEADLINE,
      COPY.INTRO,
      COPY.LEAD,
      COPY.CTA,
      COPY.NAV,
      COPY.DOORS.student.who,
      COPY.DOORS.teacher.who,
      COPY.GAMES_SECTION,
      GAMES,
      COPY.STUDY,
      COPY.BUILDER_SECTION,
      COPY.FINAL,
      COPY.FOOTER_NOTE,
    ]);
    expect(page.length).toBeGreaterThan(30);
    for (const text of page) {
      expect(text, text).not.toMatch(/\s—\s|:|\s·\s/);
      expect(text, text).not.toMatch(/подтвержд|в сч[её]т|пункт|строк|подсмотр|по правилу|с первого раза|вернутся|вернётся|сесси|обработан|ключ/i);
      for (const sentence of text.split(/(?<=[.?])\s+/)) expect(sentence.length, sentence).toBeLessThanOrEqual(90);
    }
  });

  it('never say «шпаргалка» (owner, 2026-10-21: what is left is a part of the exam)', () => {
    for (const text of ALL) expect(text, text).not.toMatch(/шпаргалк/i);
  });

  it('build no heading or statement around an em dash and no «не X, а Y» / «X не …, он …» contrast', () => {
    for (const text of [...HEADINGS, ...STATEMENTS]) {
      expect(text, text).not.toMatch(/\s—\s/);
      expect(text, text).not.toMatch(/(^|\s)не\s[^.]*,\s*(а|он|она|оно|они)(\s|$)/i);
    }
  });

  it('keep the statements of the reel short sentences, several of them with the example’s real numbers', () => {
    for (const line of STATEMENTS) {
      expect(line.length, line).toBeLessThanOrEqual(70);
      expect(line, line).not.toMatch(/[.!?]$/);
    }
    const withNumbers = STATEMENTS.filter((line) => /\d/.test(line));
    expect(withNumbers.length).toBeGreaterThanOrEqual(5);
  });

  it('give the constructor the most of the reel’s sentences', () => {
    const builder = [...SAY.build, ...SAY.media, ...SAY.look, ...SAY.send, ...SAY.take, ...SAY.stats];
    expect(builder.length).toBeGreaterThanOrEqual(8);
  });

  it('name the page one way, with the games in it: the headline is the face, the title says it after the name (owner, 23.12)', () => {
    expect(FACE).toBe('Подготовка к экзамену, тесты и игры для класса');
    expect(HEADLINE).toBe(FACE);
    expect(SITE_TITLE_V3).toBe('Meldy — подготовка к экзамену, тесты и игры для класса');
    for (const word of [/лекци/, /экзамен/, /тест/, /игру/]) expect(LEAD).toMatch(word);
  });

  it('say on the first screen what to give and what comes back, in one breath, and that the example costs nothing', () => {
    expect(INTRO.split(/(?<=\.)\s+/)).toHaveLength(2);
    expect(INTRO.length).toBeLessThanOrEqual(90);
    expect(CTA.example).toBe('Попробовать на примере');
    expect(CTA.exampleNote).toBe('Готовый пример, аккаунт не нужен');
    expect([DOORS.student.who, DOORS.teacher.who]).toEqual(['Я учусь', 'Я преподаю']);
    // two links say the same words, so each has a full name of its own for a screen reader
    expect(DOORS.student.signUpLabel).not.toBe(DOORS.teacher.signUpLabel);
    for (const door of [DOORS.student, DOORS.teacher]) expect(door.signUpLabel.startsWith(door.signUp)).toBe(true);
  });

  it('tell the games plainly: from what, how a pupil comes in, a verb on the button (owner, 21.10)', () => {
    expect(GAMES_SECTION.text).toMatch(/из вашего теста/);
    expect(GAMES_SECTION.text).toMatch(/с телефона по коду/);
    expect(GAMES_SECTION.text).toMatch(/аккаунт им не нужен/);
    expect(CTA.game).toBe('Провести игру');
    // The reel keeps its own chapter and says it in two lines: where the class plays, and who falls.
    expect(CHAPTER_LABELS.game).toBe('Игра в классе');
    expect(SAY.game).toHaveLength(2);
    expect(SAY.game[0]).toMatch(/Telegram/);
    expect(SAY.game[1]).toMatch(/провалива/);
    // The bot's post is the stand game's own (supabase/functions/_shared/bot/live.ts), with the PIN the recorded
    // projector shows in its lobby and corner; the PIN never splits.
    expect(GAME.post.join(' ')).toContain('Заходите по PIN\u00a0123\u00a0456.');
    expect(GAME.mode).toBe('Встань на ответ');
    // No game words of our own on the page: no «режим», «раунд», «лобби», «зона», «босс».
    for (const text of [...GAMES, ...strings([GAMES_SECTION, GAME, SAY.game])]) expect(text, text).not.toMatch(/режим|раунд|лобби|зон[аеуы]|босс/i);
  });

  it('give each thing of the student’s part a short heading and one or two short sentences', () => {
    for (const { title, text } of [STUDY.plan, STUDY.lecture]) {
      expect(title.length, title).toBeLessThanOrEqual(24);
      expect(text.split(/(?<=\.)\s+/).length, text).toBeLessThanOrEqual(2);
    }
    expect(STUDY.oral.steps).toHaveLength(4);
    for (const step of STUDY.oral.steps) {
      expect(step.length, step).toBeLessThanOrEqual(34);
      expect(step, step).not.toMatch(/[.!?]$/);
    }
    // True as said: the bot sends the day's plan.
    expect(STUDY.plan.text).toMatch(/План на день приходит в Telegram/);
  });

  it('end on the example', () => {
    expect(FINAL.title).toBe('Пример открывается без регистрации');
  });

  it('send «Пройти тест без входа» to the public example test on this site', () => {
    expect(SAMPLE_TEST_URL).toMatch(/^\/k\/[a-z0-9]{12}$/);
  });
});

describe('bind', () => {
  it('keeps a word of one or two letters with the word after it, and nothing else', () => {
    expect(bind('Готовьтесь к экзамену и собирайте свои тесты')).toBe('Готовьтесь к\u00a0экзамену и\u00a0собирайте свои тесты');
    expect(bind('по дням до экзамена')).toBe('по\u00a0дням до\u00a0экзамена');
    expect(bind('и в лекции')).toBe('и\u00a0в\u00a0лекции');
    expect(bind('Meldy делает тест')).toBe('Meldy делает тест');
  });
});
