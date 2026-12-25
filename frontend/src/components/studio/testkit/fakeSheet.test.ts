import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { typed } from '../../../lib/studio/sheetModel';
import type { SheetQuestion } from '../../../types/sheet';
import { fromText, toText } from '../../../lib/studio/textFormat';
import { EXAMPLES, question, type ExampleName } from './examples';
import { createFakeSheet } from './fakeSheet';

/** The promises of types/sheet.ts SheetData. The real data is held to the same ones by its own tests. */
const open = (name: ExampleName, pause = 0) => createFakeSheet(EXAMPLES[name](), { pause });
const at = (sheet: ReturnType<typeof open>, id: string): SheetQuestion => sheet.get().questions.get(id)!;
const right = (sheet: ReturnType<typeof open>, id: string, ...correct: number[]) => sheet.edit(id, (draft) => ({ ...draft, correct }));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('one state, one question at a time', () => {
  it('opens every example with nothing to say about it', () => {
    for (const name of Object.keys(EXAMPLES) as ExampleName[]) {
      const { doc, questions, numbers, save, canUndo } = open(name).get();
      expect(questions.size).toBe(doc.blocks.filter((block) => block.type === 'question').length);
      expect(numbers.size).toBe(questions.size);
      expect([save, canUndo]).toEqual([name === 'empty' ? { kind: 'empty' } : { kind: 'saved', at: null }, false]);
    }
    expect(open('big').get().questions.size).toBe(960);
    expect(open('big').get().doc.blocks).toHaveLength(964);
  });
  it('leaves every other question the same object', () => {
    const sheet = open('chemistry10');
    const before = sheet.get();
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Какая?'), 'stem');
    const after = sheet.get();
    expect([...after.questions].filter(([id, now]) => now !== before.questions.get(id)).map(([id]) => id)).toEqual(['q1']);
    expect([after.doc, after.numbers]).toEqual([before.doc, before.numbers]);
    expect(after.numbers).toBe(before.numbers);
  });
  it('tells once for a letter', () => {
    const sheet = open('chemistry10');
    const heard = vi.fn();
    sheet.subscribe(heard);
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'К'), 'stem');
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('writing', () => {
  it('goes two seconds after the last letter, or when the field is left', () => {
    const sheet = open('chemistry5');
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Какая?'), 'stem');
    expect(sheet.server.sent).toEqual([]);
    vi.advanceTimersByTime(1999);
    expect(sheet.server.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sheet.server.sent).toEqual(['q1']);
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Какая кислота?'), 'stem');
    sheet.leaveField('q1');
    expect(sheet.server.sent).toEqual(['q1', 'q1']);
    expect(sheet.server.row('q1')?.stem).toBe('Какая кислота?');
  });
  it('waits while the question is typed in again', () => {
    const sheet = open('answered', 800);
    sheet.edit('q4', (draft) => typed(draft, 'form:0', 'и'), 'form:0');
    sheet.leaveField('q4');
    sheet.edit('q4', (draft) => typed(draft, 'form:0', 'и и'), 'form:0');
    vi.advanceTimersByTime(800);
    expect(at(sheet, 'q4').hold).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(at(sheet, 'q4').hold).toMatchObject({ what: 'key' });
  });
  it('is one step while the letters keep coming', () => {
    const sheet = open('chemistry5');
    const was = at(sheet, 'q1').draft;
    for (const stem of ['К', 'Ка', 'Как']) sheet.edit('q1', (draft) => typed(draft, 'stem', stem), 'stem');
    sheet.undo();
    expect(at(sheet, 'q1').draft).toEqual(was);
    expect(sheet.get()).toMatchObject({ canUndo: false, canRedo: true });
    sheet.redo();
    expect(at(sheet, 'q1').draft.stem).toBe('Как');
  });
  it('keeps the last complete version for the pupils while a question is not finished', () => {
    const sheet = open('chemistry5');
    sheet.edit('q1', (draft) => typed(draft, 'stem', ''), 'stem');
    sheet.leaveField('q1');
    expect(at(sheet, 'q1')).toMatchObject({ lack: 'stem', behind: true });
    expect(sheet.get().save).toEqual({ kind: 'saved', at: '14:32' });
    expect(sheet.seen().items[0].stem).toBe('Какая кислота содержится в желудочном соке?');
    expect(sheet.written().items[0].stem).toBe('');
  });
  it('gives the readers a page with its new look, and the same one while nothing changed', () => {
    const sheet = open('chemistry5');
    const was = sheet.seen();
    expect(sheet.seen()).toBe(was);
    sheet.change((doc) => ({ ...doc, theme: { ...doc.theme, accent: 'green' } }));
    expect(sheet.seen().doc.theme.accent).toBe('green');
    expect(sheet.written().doc.theme.accent).toBe('green');
    expect(sheet.seen().items[0]).toBe(was.items[0]);
  });
  it('drops the empty lines of a question that is left', () => {
    const sheet = open('empty');
    const id = sheet.addQuestion('single', 0)!;
    sheet.edit(id, (draft) => ({ ...typed(typed(typed(draft, 'stem', 'Сколько?'), 'opt:0', '3'), 'opt:2', '4'), correct: [2] }));
    sheet.leave(id);
    expect(at(sheet, id).draft).toMatchObject({ options: [{ text: '3' }, { text: '4' }], correct: [1] });
  });
});

describe('a question people have met', () => {
  it('asks before a new right answer, and the yes counts the points again', () => {
    const sheet = open('answered');
    right(sheet, 'q1', 0);
    expect(at(sheet, 'q1')).toMatchObject({ hold: { status: 'ask', what: 'key', answered: 12, writing: 0 }, behind: true });
    expect(sheet.get().save).toEqual({ kind: 'waits', id: 'q1', n: 1, what: 'key' });
    expect(sheet.server.row('q1')?.correct).toEqual([1]);
    expect(sheet.seen().items[0].correct).toEqual([1]);
    sheet.answer('q1', true);
    expect(at(sheet, 'q1')).toMatchObject({ hold: null, behind: false });
    expect(sheet.server.row('q1')?.correct).toEqual([0]);
    expect(sheet.get().said).toBe('Баллы пересчитаны');
  });
  it('puts back only the answer on a no', () => {
    const sheet = open('answered');
    right(sheet, 'q1', 0);
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Где слитно?'), 'stem');
    sheet.answer('q1', false);
    vi.runAllTimers();
    expect(at(sheet, 'q1')).toMatchObject({ hold: null, draft: { stem: 'Где слитно?', correct: [1] } });
    expect(sheet.server.row('q1')?.stem).toBe('Где слитно?');
  });
  it('asks anew when a counted answer is undone', () => {
    const sheet = open('answered');
    right(sheet, 'q1', 0);
    sheet.answer('q1', true);
    sheet.undo();
    expect(at(sheet, 'q1')).toMatchObject({ draft: { correct: [1] }, hold: { status: 'ask', what: 'key' } });
  });
  it('takes a closed change back and says why; the words written stay', () => {
    const sheet = open('answered');
    sheet.edit('q1', (draft) => ({ ...draft, stem: 'Где слитно?', options: draft.options.slice(0, 3).filter((_, i) => i !== 2), correct: [1] }));
    expect(at(sheet, 'q1')).toMatchObject({ hold: { status: 'closed', what: 'removed', chosen: 1 }, draft: { stem: 'Где слитно?' } });
    expect(at(sheet, 'q1').draft.options).toHaveLength(4);
    sheet.dismiss('q1');
    expect(at(sheet, 'q1').hold).toBeNull();
  });
  it('lets an option nobody chose go', () => {
    const sheet = open('answered');
    sheet.edit('q1', (draft) => ({ ...draft, options: draft.options.slice(0, 3) }));
    expect(at(sheet, 'q1').hold).toBeNull();
    expect(sheet.server.row('q1')?.options).toHaveLength(3);
  });
  it('knows some refusals before the press', () => {
    const sheet = open('writing');
    expect(sheet.may('q1', 'kind')).toBe(false);
    expect(at(sheet, 'q1').hold).toMatchObject({ status: 'closed', what: 'kind', writing: 3 });
    const calm = open('answered');
    expect([calm.may('q1', 'kind'), calm.may('q1', 'added'), calm.may('q1', 'moved')]).toEqual([false, true, true]);
    const fresh = open('begun');
    fresh.server.writing(3);
    expect(fresh.may('q1', 'kind')).toBe(true);
  });
  it('asks before it is deleted, in its own place', () => {
    const sheet = open('answered');
    sheet.remove('q2');
    expect(at(sheet, 'q2').hold).toMatchObject({ status: 'ask', what: 'delete', answered: 12 });
    expect(sheet.get().save.kind).toBe('saved');
    sheet.answer('q2', false);
    expect(sheet.get().questions.size).toBe(5);
    sheet.remove('q2');
    sheet.answer('q2', true);
    expect(sheet.get().questions.has('q2')).toBe(false);
    expect(sheet.get().toast).toMatchObject({ back: true });
    sheet.undo();
    expect(at(sheet, 'q2')).toMatchObject({ people: { answered: 0 }, hold: null });
    const now = open('writing');
    now.remove('q2');
    expect(at(now, 'q2').hold).toMatchObject({ status: 'closed', what: 'delete' });
  });
  it('shows what another tab did, and takes either side', () => {
    const sheet = open('chemistry5', 800);
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Моё'), 'stem');
    sheet.server.otherTab('q1', (draft) => ({ ...draft, stem: 'Чужое' }));
    expect(at(sheet, 'q1').hold).toMatchObject({ status: 'changed', theirs: { stem: 'Чужое' } });
    expect(sheet.get().save).toMatchObject({ kind: 'waits', what: 'changed' });
    sheet.resolve('q1', 'theirs');
    vi.runAllTimers();
    expect(at(sheet, 'q1')).toMatchObject({ hold: null, draft: { stem: 'Чужое' } });
  });
});

describe('the order of the test', () => {
  it('adds an empty question at once and saves it once it is finished', () => {
    const sheet = open('empty');
    const id = sheet.addQuestion('truefalse', 0)!;
    expect(at(sheet, id)).toMatchObject({ kind: 'truefalse', lack: 'statement', itemId: null, behind: false });
    sheet.edit(id, (draft) => ({ ...typed(draft, 'stem', 'Земля круглая.'), correct: [0] }));
    expect(at(sheet, id)).toMatchObject({ lack: null, itemId: `item-${id}` });
    expect(sheet.get().doc.blocks[0]).toMatchObject({ item_id: `item-${id}` });
  });
  it('puts ready questions in the place of an empty one and names those without an answer', () => {
    const sheet = open('empty');
    const empty = sheet.addQuestion('single', 0)!;
    const base = { ref: 'x:1', stem: 'Сколько будет 2 + 2?', options: ['3', '4'] };
    const added = sheet.addReady([{ ...base, correct: [1] }, { ...base, ref: 'x:2', correct: [] }], 0, empty)!;
    expect(added.ids).toHaveLength(2);
    expect(added.bare).toEqual([added.ids[1]]);
    expect(sheet.get().questions.has(empty)).toBe(false);
    sheet.undo();
    expect([...sheet.get().questions.keys()]).toEqual([empty]);
  });
  it('takes a part away with a way back', () => {
    const sheet = open('chemistry10');
    sheet.remove('p1');
    expect(sheet.get().toast?.words).toContain('заголовок');
    sheet.undo();
    expect(sheet.get().doc.blocks.some((block) => block.id === 'p1')).toBe(true);
  });
  it('moves a question and says its new place; the numbers follow', () => {
    const sheet = open('answered');
    expect(sheet.move('q1', 2)).toBe(true);
    expect([...sheet.get().numbers]).toEqual([['q2', 1], ['q3', 2], ['q1', 3], ['q4', 4], ['q5', 5]]);
    expect(sheet.get().said.replace(/\u00a0/g, ' ')).toBe('Теперь это место 3 из 5');
  });
  it('copies a question as a new one', () => {
    const sheet = open('answered');
    const twin = sheet.copy('q1')!;
    expect(at(sheet, twin)).toMatchObject({ points: 1, people: { answered: 0 }, draft: { correct: [1] } });
    expect(sheet.get().numbers.get(twin)).toBe(2);
  });
  it('says when a page is full', () => {
    const sheet = open('big');
    for (let i = 0; i < 159; i += 1) sheet.addPart('divider', 1);
    expect(sheet.addQuestion('single', 1)).toBeNull();
    expect(sheet.get().full).toEqual({ kind: 'page', index: 1 });
    sheet.clearFull();
    expect(sheet.get().full).toBeNull();
  });
  it('begins with a ready example, or puts it after what is written', () => {
    const sheet = open('empty');
    expect(sheet.addTemplate('topic_check')!.ids.length).toBeGreaterThan(3);
    const before = sheet.get().doc.blocks.length;
    sheet.addTemplate('quiz');
    expect(sheet.get().doc.blocks.length).toBeGreaterThan(before);
    sheet.undo();
    expect(sheet.get().doc.blocks).toHaveLength(before);
  });
});

describe('saving', () => {
  it('sends everything and opens what waits, without a yes', async () => {
    const sheet = open('answered', 800);
    right(sheet, 'q3', 1);
    const done = sheet.save();
    await vi.advanceTimersByTimeAsync(800);
    expect(await done).toEqual({ kind: 'waits', id: 'q3' });
    expect(sheet.server.row('q3')?.correct).toEqual([0]);
  });
  it('says there is no network, keeps the words, and goes on by itself', async () => {
    const sheet = open('chemistry5');
    sheet.server.online(false);
    sheet.edit('q1', (draft) => typed(draft, 'stem', 'Какая?'), 'stem');
    expect(await sheet.save()).toEqual({ kind: 'offline' });
    expect(sheet.get().save).toEqual({ kind: 'offline' });
    sheet.server.online(true);
    expect(sheet.get().save.kind).toBe('saved');
    expect(sheet.server.row('q1')?.stem).toBe('Какая?');
  });
  it('is honest while it saves', () => {
    const sheet = open('chemistry5', 800);
    right(sheet, 'q1', 0);
    expect(sheet.get().save).toEqual({ kind: 'saving' });
    vi.advanceTimersByTime(800);
    expect(sheet.get().save).toEqual({ kind: 'saved', at: '14:32' });
  });
});

describe('«Править текстом»', () => {
  const edited = (sheet: ReturnType<typeof open>, change: (text: string) => string) => {
    const { doc, items } = sheet.written();
    return sheet.planText(fromText(change(toText(doc, items)), doc, items));
  };
  it('says what will happen and does nothing yet', () => {
    const sheet = open('answered');
    const plan = edited(sheet, (text) => text.slice(0, text.lastIndexOf('В каких словах')).replace(/\n[^\n]*$/, '\n'));
    expect(plan).toMatchObject({ removed: [5], removedAnswered: 12, closed: [], asks: [] });
    expect(sheet.get().questions.size).toBe(5);
  });
  it('names what is closed while they write', () => {
    const plan = edited(open('writing'), (text) => text.slice(0, text.lastIndexOf('Если цену')).replace(/\n[^\n]*$/, '\n'));
    expect(plan.closed).toMatchObject([{ n: 6, hold: { status: 'closed', what: 'delete' } }]);
  });
  it('applies the words as one step', () => {
    const sheet = open('answered');
    const plan = edited(sheet, (text) => text.replace('Где НЕ пишется слитно?', 'Где слитно?'));
    sheet.applyText(plan);
    expect(at(sheet, 'q1').draft.stem).toBe('Где слитно?');
    sheet.undo();
    expect(at(sheet, 'q1').draft.stem).toBe('Где НЕ пишется слитно?');
  });
});

describe('the examples', () => {
  it('are finished tests, but for the one half-written and eight of the big one', () => {
    const lacking = (name: ExampleName) => [...open(name).get().questions.values()].filter((one) => one.lack).length;
    expect((Object.keys(EXAMPLES) as ExampleName[]).map((name) => [name, lacking(name)])).toEqual([
      ['empty', 0], ['begun', 1], ['chemistry5', 0], ['chemistry10', 0], ['kinds', 0], ['answered', 0], ['writing', 0], ['exam', 0], ['big', 8],
    ]);
  });
  it('make a half-written question of any kind', () => {
    expect(question('match', 'Пары').options).toHaveLength(2);
  });
});
