/**
 * A person at the sheet who does anything in any order, for the property tests: every word they type is one that was
 * never typed before, so a lost or a doubled one is seen. The same seed does the same.
 */
import { NOBODY, type SheetData, type SheetDraft } from '../../../../types/sheet';
import { sheetKind, turnKind, typed } from '../../../../lib/studio/sheetModel';
import type { MemoryServer } from './memoryServer';

export type Dice = () => number;
export function dice(seed: number): Dice {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(roll: Dice, list: readonly T[]): T => list[Math.floor(roll() * list.length)];

let words = 0;
const word = (what: string) => `${what}${(words += 1)}`;
const KINDS = ['single', 'multiple', 'truefalse', 'short', 'number', 'order', 'match', 'essay', 'cloze'] as const;

/** A question of that kind with nothing missing. */
export function whole(roll: Dice, kind: (typeof KINDS)[number] = pick(roll, KINDS)): SheetDraft {
  const option = (text: string) => ({ text, pictures: [] });
  const draft: SheetDraft = { stem: word('вопрос'), stemPictures: [], code: false, keepOrder: false, short: false, options: [], correct: [], multiple: false, forms: '', explanation: '', partial: false };
  const four = () => [1, 2, 3, 4].map(() => option(word('вариант')));
  switch (kind) {
    case 'single': return { ...draft, options: four(), correct: [Math.floor(roll() * 4)] };
    case 'multiple': return { ...draft, options: four(), correct: [0, 2], multiple: true };
    case 'truefalse': return { ...draft, options: [option('Верно'), option('Неверно')], correct: [0], keepOrder: true, trueFalse: true };
    case 'short': return { ...draft, short: true, forms: word('ответ') };
    case 'number': return { ...draft, kind, numbers: String((words += 1)), tolerance: '', unit: '' };
    case 'order': return { ...draft, kind, options: four() };
    case 'match': return { ...draft, kind, options: four(), rights: [1, 2, 3, 4].map(() => word('пара')), extras: [] };
    case 'cloze': return { ...draft, kind, stem: `${word('текст')} ___ и ___`, gaps: [word('слово'), word('слово')] };
    case 'essay': return { ...draft, kind, materialIds: [] };
  }
}

/** What a pair of hands may do; `shape`: also what changes a question's make. */
export function act(roll: Dice, data: SheetData): string {
  const { questions, doc } = data.get();
  const ids = [...questions.keys()];
  const id = pick(roll, ids);
  const one = id === undefined ? undefined : questions.get(id);
  const index = Math.floor(roll() * (doc.blocks.length + 1));
  const listed = one && ['single', 'multiple', 'order', 'match'].includes(sheetKind(one.draft));
  const at = one && one.draft.options.length ? Math.floor(roll() * one.draft.options.length) : 0;
  const all: Array<[number, string, (() => void) | null]> = [
    [10, 'type stem', one ? () => data.edit(id, (draft) => typed(draft, 'stem', draft.kind === 'cloze' ? `${word('текст')} ___ и ___` : word('вопрос')), 'stem') : null],
    [6, 'type why', one ? () => data.edit(id, (draft) => typed(draft, 'why', word('почему')), 'why') : null],
    [8, 'type option', listed ? () => data.edit(id, (draft) => typed(draft, `opt:${at}`, word('вариант')), `opt:${at}`) : null],
    [2, 'clear stem', one ? () => data.edit(id, (draft) => typed(draft, 'stem', ''), 'stem') : null],
    [2, 'clear option', listed ? () => data.edit(id, (draft) => typed(draft, `opt:${at}`, ''), `opt:${at}`) : null],
    [5, 'mark', one && ['single', 'truefalse'].includes(sheetKind(one.draft)) && one.draft.options.length ? () => data.edit(id, (draft) => ({ ...draft, correct: [at] })) : null],
    [4, 'add option', listed && one.draft.options.length < 7 ? () => data.edit(id, (draft) => ({ ...draft, options: [...draft.options, { text: word('вариант'), pictures: [] }], ...(draft.rights ? { rights: [...draft.rights, word('пара')] } : {}) })) : null],
    [4, 'drop option', listed && one.draft.options.length > 2 ? () => data.edit(id, (draft) => ({
      ...draft, options: draft.options.filter((_, i) => i !== at), correct: draft.correct.filter((i) => i !== at).map((i) => (i > at ? i - 1 : i)), ...(draft.rights ? { rights: draft.rights.filter((_, i) => i !== at) } : {}),
    })) : null],
    [3, 'move option', listed && at > 0 ? () => data.edit(id, (draft) => {
      const swap = <T,>(list: readonly T[]) => list.map((entry, i) => (i === at ? list[at - 1] : i === at - 1 ? list[at] : entry));
      return { ...draft, options: swap(draft.options), correct: draft.correct.map((i) => (i === at ? at - 1 : i === at - 1 ? at : i)).sort((a, b) => a - b), ...(draft.rights ? { rights: swap(draft.rights) } : {}) };
    }) : null],
    [2, 'turn kind', one ? () => data.edit(id, (draft) => turnKind(draft, pick(roll, KINDS))) : null],
    [3, 'finish', one ? () => { const next = whole(roll); data.edit(id, () => next); } : null],
    [6, 'leave field', one ? () => data.leaveField(id) : null],
    [8, 'leave', one ? () => data.leave(id) : null],
    [4, 'add question', () => { data.addQuestion(pick(roll, KINDS), index); }],
    [3, 'add ready', () => { data.addReady([0, 1].map((n) => ({ ref: `x:${words}:${n}`, stem: word('готовый'), options: [word('а'), word('б')], correct: n ? [] : [1] })), index); }],
    [2, 'add part', () => { data.addPart('heading', index); }],
    [3, 'write part', () => { const part = doc.blocks.find((block) => block.type === 'heading'); if (part?.type === 'heading') data.setPart({ ...part, text: roll() < 0.2 ? '' : word('заголовок') }, 'text'); }],
    [3, 'title', () => data.setHead({ title: roll() < 0.2 ? '' : word('тест') }, 'title')],
    [2, 'points', one ? () => data.settings(id, { points: 1 + Math.floor(roll() * 5) }) : null],
    [4, 'move', one ? () => { data.move(id, Math.floor(roll() * doc.blocks.length)); } : null],
    [2, 'copy', one ? () => { data.copy(id); } : null],
    [4, 'remove', ids.length > 2 ? () => data.remove(id) : null],
    [5, 'undo', () => data.undo()],
    [3, 'redo', () => data.redo()],
    [3, 'save', () => { void data.save(); }],
    [8, 'answer', one?.hold?.status === 'ask' ? () => data.answer(id, roll() < 0.5) : null],
    [8, 'resolve', one?.hold?.status === 'changed' ? () => data.resolve(id, roll() < 0.5 ? 'mine' : 'theirs') : null],
  ];
  const can = all.filter(([, , run]) => run !== null);
  let left = roll() * can.reduce((sum, [weight]) => sum + weight, 0);
  const [, name, run] = can.find(([weight]) => (left -= weight) < 0) ?? can[0];
  run!();
  return name === 'add question' || !one ? name : `${name} ${id}`;
}

/** Pupils do something: a question gets answers, somebody begins to write or hands in. */
export function pupils(roll: Dice, server: MemoryServer): void {
  const id = pick(roll, [...server.rowsById.keys()]);
  if (id === undefined) return;
  const options = server.rowsById.get(id)!.options.length;
  const picked = Array.from({ length: options }, () => Math.floor(roll() * 3));
  if (roll() < 0.3) server.meet(id, { ...NOBODY, picked: [] });
  else server.meet(id, { shown: 5, answered: 5, writing: roll() < 0.3 ? 2 : 0, members: roll() < 0.3 ? 3 : 0, picked });
}
