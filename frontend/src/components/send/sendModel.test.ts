import { describe, expect, it } from 'vitest';
import type { QuizListRow } from '../../types/quiz';
import { sendWords } from './copySend';
import { closing, differs, formOf, newForm, patchesOf, poolOf, problemOf, toSend, withCount, withLook, withSubject } from './sendModel';

/* The settings of a link without a screen: what a new one starts with, what an edit sends, the choices that move each other. */

const NOW = new Date(2026, 9, 21, 10, 30);
const subject = (id: string, ready: number) => ({ id, title: id, ready }) as Parameters<typeof poolOf>[0][number];
const POOL = poolOf([subject('s-1', 4), subject('s-2', 2), subject('s-3', 0)]);
const row = (patch: Partial<QuizListRow> = {}): QuizListRow => ({
  id: 'q-1', container_id: 'c-1', code: 'k7m2', title: '9 Б', subject_ids: ['s-1', 's-2'], item_count: 6, same_set: true, shuffle_items: false, shuffle_options: true,
  time_limit_s: 1200, opens_at: null, closes_at: closing(newForm(POOL, NOW), 3, NOW), closed_at: null, attempts: 1, grading: 'best', allow_back: true, pass_percent: null, review: 'answers',
  members_only: false, guests: true, cover_path: null, accent: 'blue', offer_practice: false, design: true, protection: 'off', protection_limit: 3, created_at: '', updated_at: '', state: 'open', started: false,
  people: 0, writing: 0, finished: 0, avg_percent: null, ...patch,
});

describe('a new link', () => {
  it('whoever has it, no clock, a week to 23:59, one attempt, the right answers at the end, the page as it is', () => {
    const sent = toSend(newForm(POOL, NOW), 'Кислоты, 9 Б', NOW);
    expect(sent).toMatchObject({ title: 'Кислоты, 9 Б', guests: true, members_only: false, time_limit_min: null, attempts: 1, review: 'answers', design: true, same_set: true, shuffle_items: false, item_count: 6, subject_ids: ['s-1', 's-2'], opens_at: null });
    const closes = new Date(sent.closes_at!);
    expect([closes.getDate(), closes.getHours(), closes.getMinutes()]).toEqual([28, 23, 59]);
  });
  it('of 960 questions gives 200; one of an own name keeps it', () => {
    const big = newForm(poolOf([subject('s-1', 960)]), NOW);
    expect(toSend(big, 'Т', NOW).item_count).toBe(200);
    expect(toSend({ ...big, settings: { ...big.settings, title: ' 9 А ' } }, 'Т', NOW).title).toBe('9 А');
  });
  it('that opens later counts its days from there', () => {
    const later = { ...newForm(POOL, NOW), opens: 'at' as const };
    later.settings = { ...later.settings, opens_at: new Date(2026, 9, 25, 9).toISOString() };
    expect(new Date(toSend(later, 'Т', NOW).closes_at!).getDate()).toBe(1);
    expect(problemOf(later, POOL, NOW)).toBeNull();
    expect(problemOf({ ...later, closes: 'at', settings: { ...later.settings, closes_at: new Date(2026, 9, 24).toISOString() } }, POOL, NOW)).toBe('window');
    expect(problemOf({ ...later, settings: { ...later.settings, opens_at: null } }, POOL, NOW)).toBe('when');
  });
});

describe('a link that is out', () => {
  it('sends nothing when nothing changed, and only what did', () => {
    expect(patchesOf(row(), formOf(row()), 'Т', NOW)).toEqual([]);
    const form = formOf(row());
    expect(patchesOf(row(), { ...form, settings: { ...form.settings, attempts: 3 } }, 'Т', NOW)).toEqual([{ attempts: 3 }]);
  });
  it('once begun never sends what the server has locked', () => {
    const begun = row({ started: true });
    const form = formOf(begun);
    const all = { ...form, settings: { ...form.settings, time_limit_min: 45, protection: 'strict' as const, item_count: 3, design: false, review: 'score' as const } };
    expect(patchesOf(begun, all, 'Т', NOW)).toEqual([{ review: 'score' }]);
  });
  it('closed by hand opens again with a day ahead; «Без срока» takes a day first and then none', () => {
    const shut = row({ state: 'closed', closes_at: null, closed_at: NOW.toISOString() });
    expect(patchesOf(shut, formOf(shut), 'Т', NOW)).toEqual([]);
    expect(patchesOf(shut, { ...formOf(shut), closes: 3 }, 'Т', NOW)).toEqual([{ closes_at: closing(formOf(shut), 3, NOW) }]);
    const none = patchesOf(shut, { ...formOf(shut), closes: 'never' }, 'Т', NOW);
    expect(none).toHaveLength(2);
    expect(Date.parse(none[0].closes_at!)).toBeGreaterThan(NOW.getTime());
    expect(none[1]).toEqual({ closes_at: null });
  });
});

describe('the choices that move each other', () => {
  const start = newForm(POOL, NOW).settings;
  it('fewer questions than there are: drawn, so the look is the plain one; its own look takes all of them back', () => {
    const fewer = withCount(start, 3, POOL);
    expect(fewer).toMatchObject({ design: false, same_set: false, shuffle_items: true, item_count: 3 });
    expect(withLook(fewer, true, POOL)).toMatchObject({ design: true, same_set: true, shuffle_items: false, item_count: 6 });
  });
  it('a subject taken away takes its questions; with none there is nothing to send', () => {
    const plain = withLook(start, false, POOL);
    const one = withSubject(plain, 's-2', POOL);
    expect(one).toMatchObject({ subject_ids: ['s-1'], item_count: 4 });
    const none = { ...newForm(POOL, NOW), settings: withSubject(one, 's-1', POOL) };
    expect(problemOf(none, POOL, NOW)).toBe('subjects');
  });
  it('says in a line what is not as usual, and nothing when all is', () => {
    const words = sendWords(false);
    const form = newForm(POOL, NOW);
    expect(differs(form, words, POOL, { title: 'Т', opens: '' })).toBe('');
    const said = differs({ ...form, settings: { ...start, pass_percent: 60, protection: 'strict' } }, words, POOL, { title: 'Т', opens: '' }).replace(/\u00a0/g, ' ');
    expect(said).toBe('Проходной балл: 60 %, защита от списывания: строгая');
  });
});
