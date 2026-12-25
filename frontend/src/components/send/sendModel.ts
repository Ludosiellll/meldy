/**
 * The settings of a link without a screen. What a link can be set to and what the server takes stay as they were
 * (components/quiz/setupModel.ts); here is how the rows ask for it: a day to close instead of a moment, and which of the
 * rows stand under «Ещё настройки» and differ from the usual.
 */
import { ATTEMPT_OPTIONS, defaultSettings, MAX_ITEMS, TIME_OPTIONS } from '../../lib/quizzes/quizModel';
import { DEFAULT_LIMIT } from '../../lib/quizzes/guard';
import { LOCKED_SETTINGS, type QuizRow, type QuizSettings } from '../../types/quiz';
import type { SheetSubject } from '../../types/sheet';
import { closesAfter } from '../quick/quickModel';
import { changedSettings, settingsOf } from '../quiz/setupModel';
import type { SendWords } from './copySend';

/** `keep`: as the saved link has it; a number: so many days; `at`: the moment in `closes_at`. */
export type Closes = 'keep' | 'at' | 'never' | number;
export interface SendForm {
  /** An empty title: the test's own. */
  settings: QuizSettings;
  closes: Closes;
  opens: 'now' | 'at';
}
export const DAYS: readonly number[] = [1, 3, 7, 14, 30];

/** What the page has to give now: whole questions, by subject. */
export interface Pool {
  subjects: readonly SheetSubject[];
  total: number;
}
export const poolOf = (subjects: readonly SheetSubject[]): Pool => ({ subjects, total: subjects.reduce((sum, one) => sum + one.ready, 0) });
export const poolIn = (pool: Pool, ids: readonly string[]): number => pool.subjects.reduce((sum, one) => sum + (ids.includes(one.id) ? one.ready : 0), 0);
const most = (n: number) => Math.max(1, Math.min(n, MAX_ITEMS));

/** A new link: whoever has it, no clock, a week, one attempt, the right answers at the end, the look and the order of the page. */
export function newForm(pool: Pool, now: Date = new Date()): SendForm {
  const ids = pool.subjects.filter((one) => one.ready > 0).map((one) => one.id);
  return {
    settings: { ...defaultSettings(ids, pool.total, now), title: '', time_limit_min: null, design: true, same_set: true, shuffle_items: false, item_count: most(pool.total) },
    closes: 7,
    opens: 'now',
  };
}
export const formOf = (row: QuizRow): SendForm => ({ settings: settingsOf(row), closes: row.state !== 'closed' && row.closes_at === null ? 'never' : 'keep', opens: row.opens_at ? 'at' : 'now' });

/** The days are counted from the opening, when that is still ahead. */
const start = ({ opens, settings }: SendForm, now: Date): Date => (opens === 'at' && settings.opens_at && Date.parse(settings.opens_at) > now.getTime() ? new Date(settings.opens_at) : now);
export const closing = (form: SendForm, days: number, now: Date = new Date()): string => closesAfter(days, start(form, now));

/** The form as the server takes it. `title`: the test's own name. */
export function toSend(form: SendForm, title: string, now: Date = new Date()): QuizSettings {
  const { settings, closes, opens } = form;
  return {
    ...settings,
    title: (settings.title.trim() || title.trim()).slice(0, 120).trim(),
    opens_at: opens === 'now' ? null : settings.opens_at,
    closes_at: closes === 'never' ? null : typeof closes === 'number' ? closing(form, closes, now) : settings.closes_at,
  };
}

/**
 * What to change in a link that is out, call by call. A link closed by hand opens again only when it is given a day that
 * is ahead, so «Без срока» takes two calls there: a day first, and then none.
 */
export function patchesOf(row: QuizRow, form: SendForm, title: string, now: Date = new Date()): Array<Partial<QuizSettings>> {
  const next = toSend(form, title, now);
  const patch = changedSettings(settingsOf(row), next);
  if (row.started) for (const key of LOCKED_SETTINGS) delete patch[key];
  if (row.state === 'closed' && form.closes !== 'keep') {
    patch.closes_at = next.closes_at ?? closesAfter(1, now);
    if (next.closes_at === null) return [patch, { closes_at: null }];
  }
  return Object.keys(patch).length ? [patch] : [];
}

export type SendProblem = 'when' | 'window' | 'subjects';
export function problemOf(form: SendForm, pool: Pool, now: Date = new Date()): SendProblem | null {
  const { settings, opens, closes } = form;
  const { opens_at, closes_at } = toSend(form, 'x', now);
  if ((opens === 'at' && !settings.opens_at) || (closes === 'at' && !settings.closes_at)) return 'when';
  if (opens_at && closes_at && Date.parse(closes_at) <= Date.parse(opens_at)) return 'window';
  if (!settings.design && poolIn(pool, settings.subject_ids) === 0) return 'subjects';
  return null;
}
export const closesPast = (form: SendForm, now: Date = new Date()): boolean => form.closes === 'at' && form.settings.closes_at !== null && Date.parse(form.settings.closes_at) < now.getTime();

// ─────────────────────────────────────────────── the choices that move each other

/** «Оформление»: the page as it stands has every question of its own in its own order; the plain one is drawn from the subjects. */
export function withLook(settings: QuizSettings, own: boolean, pool: Pool): QuizSettings {
  if (own) return { ...settings, design: true, same_set: true, shuffle_items: false, item_count: most(pool.total) };
  return { ...settings, design: false, item_count: Math.min(settings.item_count, most(poolIn(pool, settings.subject_ids))) };
}
/** «Сколько вопросов каждому». The page of up to 200 questions goes whole; fewer of them are drawn, so the look is the plain one. */
export function withCount(settings: QuizSettings, count: number, pool: Pool): QuizSettings {
  const fewer = settings.design && pool.total <= MAX_ITEMS && count < pool.total;
  return fewer ? { ...settings, design: false, same_set: false, shuffle_items: true, item_count: count } : { ...settings, item_count: count };
}
export function withSubject(settings: QuizSettings, id: string, pool: Pool): QuizSettings {
  const on = new Set(settings.subject_ids);
  if (!on.delete(id)) on.add(id);
  const subject_ids = pool.subjects.filter((one) => on.has(one.id)).map((one) => one.id);
  const all = settings.item_count >= most(poolIn(pool, settings.subject_ids));
  const cap = most(poolIn(pool, subject_ids));
  return { ...settings, subject_ids, item_count: all ? cap : Math.min(settings.item_count, cap) };
}

const withNow = (options: readonly (number | null)[], now: number | null, none: number) =>
  [...new Set([...options, now])].sort((a, b) => (a ?? none) - (b ?? none));
export const timeChoices = (now: number | null) => withNow(TIME_OPTIONS, now, -1);
export const attemptChoices = (now: number | null) => withNow(ATTEMPT_OPTIONS, now, Infinity);
export const passChoices = (options: readonly (number | null)[], now: number | null) => withNow(options, now, -1);

/** The rows under «Ещё настройки» that are not as usual, in a line; '' when all of them are. */
export function differs(form: SendForm, words: SendWords, pool: Pool, exam: { title: string; opens: string }): string {
  const { settings: now, opens } = form;
  const { rows } = words;
  const inPool = now.design ? pool.total : poolIn(pool, now.subject_ids);
  const said: Array<[string, string] | false> = [
    now.title.trim() !== '' && now.title.trim() !== exam.title.trim() && [rows.title.label, `«${now.title.trim()}»`],
    opens === 'at' && [rows.opens.label, exam.opens || rows.opens.at],
    !now.design && [rows.look.label, rows.look.plain],
    !now.shuffle_options && [rows.options.label, rows.options.same],
    now.item_count < most(inPool) && [rows.count.label, String(now.item_count)],
    !now.allow_back && [rows.back.label, rows.back.no],
    now.pass_percent !== null && [rows.pass.label, rows.pass.some(now.pass_percent)],
    now.attempts !== 1 && now.grading === 'last' && [rows.grading.label, rows.grading.last],
    (now.protection ?? 'off') !== 'off' && [rows.guard.label, rows.guard.options[now.protection!]],
    now.protection === 'strict' && (now.protection_limit ?? DEFAULT_LIMIT) !== DEFAULT_LIMIT && [rows.leaves.label, rows.leaves.some(now.protection_limit!)],
    now.offer_practice && [rows.practice.label, rows.practice.yes],
  ];
  const line = said.flatMap((one) => (one ? [`${one[0].toLowerCase()}: ${one[1].startsWith('«') ? one[1] : one[1].toLowerCase()}`] : [])).join(', ');
  return line && line[0].toUpperCase() + line.slice(1);
}
