import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { typed } from '../../../lib/studio/sheetModel';
import { sheetCopies } from '../../../lib/draftRescue';
import { fromText, toText } from '../../../lib/studio/textFormat';
import type { SheetQuestion } from '../../../types/sheet';
import type { SheetExample } from '../testkit/fakeSheet';
import { EXAMPLES, example, question, type ExampleName } from '../testkit/examples';
import { openSheet } from './openSheet';
import { long, onServer, rowIdOf, type OnServer } from './testkit/onServer';

/** The promises of types/sheet.ts SheetData that testkit/fakeSheet.test.ts holds the fake to, asked of the real data. */
const clock = () => '14:32';
const q = (n: number) => long(`q${n}`);
const rest = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);

async function openOn({ server, meta }: OnServer) {
  const { data, close } = await openSheet({ server, meta, clock });
  await rest(0);
  const at = (id: string): SheetQuestion => data.get().questions.get(id)!;
  return {
    data, close, server, at,
    row: (n: number) => server.rowsById.get(rowIdOf(`q${n}`)),
    right: (n: number, ...correct: number[]) => data.edit(q(n), (draft) => ({ ...draft, correct })),
    type: (id: string, field: Parameters<typeof typed>[1], text: string) => data.edit(id, (draft) => typed(draft, field, text), field),
    sent: () => server.calls.filter((call) => call.name === 'change').map((call) => call.args[0]),
  };
}
const open = (name: ExampleName | SheetExample) => openOn(onServer(typeof name === 'string' ? EXAMPLES[name]() : name));

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe('one state, one question at a time', () => {
  it('opens every example with nothing to say about it, and writes nothing', async () => {
    for (const name of Object.keys(EXAMPLES) as ExampleName[]) {
      const { data, server } = await open(name);
      await rest();
      const { doc, questions, numbers, save, canUndo } = data.get();
      expect(questions.size).toBe(doc.blocks.filter((block) => block.type === 'question').length);
      expect(numbers.size).toBe(questions.size);
      // Two of them hold questions with everything but the answer: those the server takes as they are.
      const bare = [...questions.values()].some((one) => one.lack === 'answer');
      expect([name, save, canUndo]).toEqual([name, name === 'empty' ? { kind: 'empty' } : { kind: 'saved', at: bare ? '14:32' : null }, false]);
      if (!bare) expect(server.calls.filter((call) => !['page', 'rows', 'people', 'percents'].includes(call.name))).toEqual([]);
    }
  });
  it('leaves every other question the same object', async () => {
    const { data, type } = await open('chemistry10');
    const before = data.get();
    type(q(1), 'stem', 'Какая?');
    const after = data.get();
    expect([...after.questions].filter(([id, now]) => now !== before.questions.get(id)).map(([id]) => id)).toEqual([q(1)]);
    expect(after.doc).toBe(before.doc);
    expect(after.numbers).toBe(before.numbers);
    await rest();
    const sent = data.get();
    expect([...sent.questions].filter(([id, now]) => now !== before.questions.get(id)).map(([id]) => id)).toEqual([q(1)]);
  });
  it('tells once for a letter', async () => {
    const { data, type } = await open('chemistry10');
    const heard = vi.fn();
    data.subscribe(heard);
    type(q(1), 'stem', 'К');
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('writing', () => {
  it('goes two seconds after the last letter, or when the field is left', async () => {
    const { data, type, sent, row } = await open('chemistry5');
    type(q(1), 'stem', 'Какая?');
    await rest(1999);
    expect(sent()).toEqual([]);
    expect(data.get().save.kind).toBe('saving');
    await rest(1);
    expect(sent()).toEqual([rowIdOf('q1')]);
    type(q(1), 'stem', 'Какая кислота?');
    data.leaveField(q(1));
    await rest(0);
    expect(sent()).toHaveLength(2);
    expect(row(1)?.stem).toBe('Какая кислота?');
  });
  it('waits while the question is typed in again', async () => {
    const { data, type, server, at } = await open('answered');
    server.pause = 800;
    type(q(4), 'form:0', 'и');
    data.leaveField(q(4));
    type(q(4), 'form:0', 'и и');
    await rest(800);
    expect(at(q(4)).hold).toBeNull();
    await rest(2800);
    expect(at(q(4)).hold).toMatchObject({ what: 'key' });
  });
  it('is one step while the letters keep coming', async () => {
    const { data, type, at } = await open('chemistry5');
    const was = at(q(1)).draft;
    for (const stem of ['К', 'Ка', 'Как']) type(q(1), 'stem', stem);
    data.undo();
    expect(at(q(1)).draft).toEqual(was);
    expect(data.get()).toMatchObject({ canUndo: false, canRedo: true });
    data.redo();
    expect(at(q(1)).draft.stem).toBe('Как');
  });
  it('keeps the last complete version for the pupils while a question is not finished', async () => {
    const { data, type, at, server, row } = await open('chemistry5');
    type(q(1), 'stem', '');
    data.leaveField(q(1));
    await rest();
    expect(at(q(1))).toMatchObject({ lack: 'stem', behind: true });
    expect(data.get().save).toEqual({ kind: 'saved', at: '14:32' });
    expect(row(1)?.stem).toBe('Какая кислота содержится в желудочном соке?');
    expect(data.seen().items[0].stem).toBe('Какая кислота содержится в желудочном соке?');
    expect(data.written().items[0].stem).toBe('');
    expect(server.stored?.drafts).toMatchObject({ edits: { [rowIdOf('q1')]: { base: 1, draft: { stem: '' } } } });
    // Finished again: it goes to its row, and the drafts are empty.
    type(q(1), 'stem', 'Какая?');
    await rest(4000);
    expect([row(1)?.stem, server.stored?.drafts]).toEqual(['Какая?', {}]);
  });
  it('drops the empty lines of a question that is left', async () => {
    const { data, at } = await open('empty');
    const id = data.addQuestion('single', 0)!;
    data.edit(id, (draft) => ({ ...typed(typed(typed(draft, 'stem', 'Сколько?'), 'opt:0', '3'), 'opt:2', '4'), correct: [2] }));
    data.leave(id);
    expect(at(id).draft).toMatchObject({ options: [{ text: '3' }, { text: '4' }], correct: [1] });
  });
  it('takes out what no table can hold', async () => {
    const { data, type, row } = await open('chemistry5');
    type(q(1), 'stem', 'Ка\u0000кая \ud83d?');
    data.setHead({ title: 'Кис\u0000лоты' }, 'title');
    await rest();
    expect(row(1)?.stem).toBe('Какая ?');
    expect(data.get().doc.title).toBe('Кислоты');
    expect(data.get().save.kind).toBe('saved');
  });
});

describe('a question people have met', () => {
  it('asks before a new right answer, and the yes counts the points again', async () => {
    const { data, right, at, row } = await open('answered');
    right(1, 0);
    await rest();
    expect(at(q(1))).toMatchObject({ hold: { status: 'ask', what: 'key', answered: 12, writing: 0 }, behind: true });
    expect(data.get().save).toEqual({ kind: 'waits', id: q(1), n: 1, what: 'key' });
    expect(row(1)?.correct).toEqual([1]);
    expect(data.seen().items[0].correct).toEqual([1]);
    data.answer(q(1), true);
    await rest();
    expect(at(q(1))).toMatchObject({ hold: null, behind: false });
    expect(row(1)?.correct).toEqual([0]);
    expect(data.get()).toMatchObject({ said: 'Баллы пересчитаны', save: { kind: 'saved' } });
  });
  it('sends the words beside the question that waits, and asks nothing twice', async () => {
    const { data, right, type, at, row, server } = await open('answered');
    right(1, 0);
    await rest();
    type(q(1), 'stem', 'Где слитно?');
    await rest();
    expect(row(1)).toMatchObject({ stem: 'Где слитно?', correct: [1] });
    expect(at(q(1)).hold).toMatchObject({ what: 'key' });
    const asked = () => server.calls.filter((call) => call.name === 'change' && 'correct' in (call.args[1] as object)).length;
    expect(asked()).toBe(1);
    expect(server.stored?.drafts).toMatchObject({ edits: { [rowIdOf('q1')]: { draft: { correct: [0] } } } });
    data.answer(q(1), true);
    await rest();
    expect([row(1)?.correct, asked(), server.stored?.drafts]).toEqual([[0], 2, {}]);
  });
  it('puts back only the answer on a no', async () => {
    const { data, right, type, at, row } = await open('answered');
    right(1, 0);
    await rest();
    type(q(1), 'stem', 'Где слитно?');
    data.answer(q(1), false);
    await rest();
    expect(at(q(1))).toMatchObject({ hold: null, draft: { stem: 'Где слитно?', correct: [1] } });
    expect(row(1)?.stem).toBe('Где слитно?');
  });
  it('asks anew when a counted answer is undone', async () => {
    const { data, right, at } = await open('answered');
    right(1, 0);
    await rest();
    data.answer(q(1), true);
    await rest();
    data.undo();
    await rest();
    expect(at(q(1))).toMatchObject({ draft: { correct: [1] }, hold: { status: 'ask', what: 'key' } });
  });
  it('takes a closed change back and says why; the words written stay', async () => {
    const { data, at, row } = await open('answered');
    data.edit(q(1), (draft) => ({ ...draft, stem: 'Где слитно?', options: draft.options.slice(0, 2), correct: [1] }));
    await rest();
    expect(at(q(1))).toMatchObject({ hold: { status: 'closed', what: 'removed', chosen: 1 }, draft: { stem: 'Где слитно?' } });
    expect(at(q(1)).draft.options).toHaveLength(4);
    expect(row(1)).toMatchObject({ stem: 'Где слитно?', options: { length: 4 } });
    data.dismiss(q(1));
    expect(at(q(1)).hold).toBeNull();
    expect(data.get().save.kind).toBe('saved');
  });
  it('lets an option nobody chose go', async () => {
    const { data, at, row } = await open('answered');
    data.edit(q(1), (draft) => ({ ...draft, options: draft.options.slice(0, 3) }));
    await rest();
    expect(at(q(1)).hold).toBeNull();
    expect(row(1)?.options).toHaveLength(3);
  });
  it('never sends a line put in and a line taken out as one correction', async () => {
    const { data, at, row, sent } = await open('answered');
    // «(не)читал» is chosen by one: taken out and another written in its place within one pause.
    data.edit(q(1), (draft) => ({ ...draft, options: draft.options.filter((_, i) => i !== 2) }), 'opt:2');
    data.edit(q(1), (draft) => ({ ...draft, options: [...draft.options.slice(0, 2), { text: '(не)был', pictures: [] }, draft.options[2]] }), 'opt:2');
    await rest(5000);
    expect(row(1)?.options).toContain('(не)читал');
    expect(at(q(1)).hold).toMatchObject({ status: 'closed', what: 'removed', chosen: 1 });
    expect(sent().length).toBeGreaterThan(1);
  });
  it('knows some refusals before the press', async () => {
    const writing = await open('writing');
    expect(writing.data.may(q(1), 'kind')).toBe(false);
    expect(writing.at(q(1)).hold).toMatchObject({ status: 'closed', what: 'kind', writing: 3 });
    const { data } = await open('answered');
    expect([data.may(q(1), 'kind'), data.may(q(1), 'added'), data.may(q(1), 'moved')]).toEqual([false, true, true]);
    const begun = await open('begun');
    expect(begun.data.may(q(1), 'kind')).toBe(true);
  });
  it('asks before it is deleted, in its own place', async () => {
    const { data, at, server } = await open('answered');
    data.remove(q(2));
    expect(at(q(2)).hold).toMatchObject({ status: 'ask', what: 'delete', answered: 12 });
    expect(data.get().save.kind).toBe('saved');
    data.answer(q(2), false);
    expect(data.get().questions.size).toBe(5);
    data.remove(q(2));
    data.answer(q(2), true);
    expect(data.get().questions.has(q(2))).toBe(false);
    expect(data.get().toast).toMatchObject({ back: true });
    await rest();
    expect(server.rowsById.size).toBe(4);
    data.undo();
    await rest();
    expect(server.rowsById.size).toBe(5);
    expect(at(q(2))).toMatchObject({ people: { answered: 0 }, hold: null, lack: null });
    expect(at(q(2)).itemId).not.toBeNull();
    const now = await open('writing');
    now.data.remove(q(2));
    expect(at(q(2))).toBeDefined();
    expect(now.at(q(2)).hold).toMatchObject({ status: 'closed', what: 'delete' });
  });
  it('brings a question back when people met it after the page last asked', async () => {
    const { data, at, server } = await open('chemistry5');
    server.meet(rowIdOf('q2'), { writing: 2 });
    const before = data.get().doc.blocks.map((block) => block.id);
    data.remove(q(2));
    data.remove(q(3));
    expect(data.get().toast?.back).toBe(true);
    await rest();
    expect(at(q(2)).hold).toMatchObject({ status: 'closed', what: 'delete', writing: 2 });
    expect(data.get().doc.blocks.map((block) => block.id)).toEqual(before.filter((id) => id !== q(3)));
    expect([server.rowsById.has(rowIdOf('q2')), server.rowsById.has(rowIdOf('q3'))]).toEqual([true, false]);
    expect(server.calls.filter((call) => call.name === 'remove').every((call) => call.args[1] === false)).toBe(true);
  });
  it('asks before an addition people have met is undone', async () => {
    const { data, at, server } = await open('chemistry5');
    const id = data.copy(q(1))!;
    await rest();
    server.meet(at(id).itemId!, { shown: 3, answered: 3 });
    await data.refreshPeople();
    data.undo();
    expect(at(id).hold).toMatchObject({ status: 'ask', what: 'delete', answered: 3 });
    await rest();
    expect(server.rowsById.size).toBe(6);
    data.answer(id, true);
    await rest();
    expect([server.rowsById.size, data.get().questions.has(id), data.get().save.kind]).toEqual([5, false, 'saved']);
  });
  it('shows what another tab did, and takes either side', async () => {
    for (const whose of ['theirs', 'mine'] as const) {
      const { data, type, at, server, row } = await open('chemistry5');
      server.rowsById.set(rowIdOf('q1'), { ...row(1)!, stem: 'Чужое', content_rev: 5 });
      type(q(1), 'stem', 'Моё');
      await rest();
      expect(at(q(1)).hold).toMatchObject({ status: 'changed', theirs: { stem: 'Чужое' } });
      expect(data.get().save).toMatchObject({ kind: 'waits', what: 'changed' });
      expect(row(1)?.stem).toBe('Чужое');
      data.resolve(q(1), whose);
      await rest();
      expect(at(q(1))).toMatchObject({ hold: null, draft: { stem: whose === 'mine' ? 'Моё' : 'Чужое' } });
      expect(row(1)?.stem).toBe(whose === 'mine' ? 'Моё' : 'Чужое');
      expect(data.get().save.kind).toBe('saved');
    }
  });
  it('puts two tabs together when they touched different parts', async () => {
    const { data, type, at, server, row } = await open('chemistry5');
    server.rowsById.set(rowIdOf('q1'), { ...row(1)!, explanation: 'Чужое пояснение', content_rev: 5 });
    type(q(1), 'stem', 'Моё');
    await rest();
    expect(at(q(1))).toMatchObject({ hold: null, draft: { stem: 'Моё', explanation: 'Чужое пояснение' } });
    expect(row(1)).toMatchObject({ stem: 'Моё', explanation: 'Чужое пояснение' });
    data.undo();
    await rest();
    expect(row(1)).toMatchObject({ stem: 'Какая кислота содержится в желудочном соке?', explanation: 'Чужое пояснение' });
  });
});

describe('the order of the test', () => {
  it('adds an empty question at once and makes it a row once it is finished and left', async () => {
    const { data, at, server } = await open('empty');
    const id = data.addQuestion('truefalse', 0)!;
    expect(at(id)).toMatchObject({ kind: 'truefalse', lack: 'statement', itemId: null, behind: false });
    await rest();
    expect(server.stored?.drafts).toMatchObject({ parts: [{ id, after: null, block: { type: 'question' } }] });
    data.edit(id, (draft) => ({ ...typed(draft, 'stem', 'Земля круглая.'), correct: [0] }));
    await rest();
    expect([at(id).lack, at(id).itemId, server.rowsById.size]).toEqual([null, null, 0]);
    expect(data.get().save.kind).toBe('saved');
    data.leave(id);
    await rest();
    const [row] = server.rowsById.values();
    expect(at(id).itemId).toBe(row.id);
    expect(data.get().doc.blocks[0]).toMatchObject({ item_id: row.id });
    expect(server.stored?.doc.blocks).toMatchObject([{ id, item_id: row.id }]);
    expect((server.stored?.drafts as { parts?: unknown[] }).parts).toEqual([]);
  });
  it('makes a new question a row when «Сохранить» is pressed', async () => {
    const { data, at, server } = await open('empty');
    const id = data.addQuestion('truefalse', 0)!;
    data.edit(id, (draft) => ({ ...typed(draft, 'stem', 'Земля круглая.'), correct: [0] }));
    const done = data.save();
    await rest(0);
    expect(await done).toEqual({ kind: 'saved' });
    expect([at(id).itemId !== null, server.rowsById.size, server.stored?.doc.blocks.length]).toEqual([true, 1, 1]);
  });
  it('cuts a pasted test into pages: 960 questions at once, one step back', async () => {
    const { data, server } = await open('empty');
    const added = data.addReady(Array.from({ length: 960 }, (_, at) => ({ ref: `x:${at}`, stem: `Вопрос ${at + 1}?`, options: ['да', 'нет'], correct: [0] })), 0)!;
    const { blocks } = data.get().doc;
    expect([added.ids.length, blocks.filter((block) => block.type === 'page').length, data.get().full]).toEqual([960, 2, null]);
    await data.save();
    await rest();
    expect([server.rowsById.size, server.stored?.doc.blocks.length]).toEqual([960, 962]);
    data.undo();
    expect(data.get().doc.blocks).toHaveLength(0);
  });
  it('puts ready questions in the place of an empty one and names those without an answer', async () => {
    const { data, server } = await open('empty');
    const empty = data.addQuestion('single', 0)!;
    const base = { ref: 'x:1', stem: 'Сколько будет 2 + 2?', options: ['3', '4'], topic: 7, flags: ['ai_key'], key_source: 'bold' as const };
    const added = data.addReady([{ ...base, correct: [1] }, { ...base, ref: 'x:2', correct: [] }], 0, empty)!;
    expect(added.ids).toHaveLength(2);
    expect(added.bare).toEqual([added.ids[1]]);
    expect(data.get().questions.has(empty)).toBe(false);
    await rest();
    // The server keeps a question without its answer; what was said of it when it was read goes with it.
    expect([...server.rowsById.values()]).toMatchObject([{ correct: [1], topic: 7, flags: ['ai_key'], key_source: 'bold' }, { correct: [], topic: 7 }]);
    data.undo();
    expect([...data.get().questions.keys()]).toEqual([empty]);
    await rest();
    expect(server.rowsById.size).toBe(0);
  });
  it('takes a part away with a way back', async () => {
    const { data } = await open('chemistry10');
    data.remove(long('p1'));
    expect(data.get().toast?.words).toContain('заголовок');
    data.undo();
    expect(data.get().doc.blocks.some((block) => block.id === long('p1'))).toBe(true);
  });
  it('moves a question and says its new place; the numbers follow', async () => {
    const { data, server } = await open('answered');
    expect(data.move(q(1), 2)).toBe(true);
    expect([...data.get().numbers]).toEqual([[q(2), 1], [q(3), 2], [q(1), 3], [q(4), 4], [q(5), 5]]);
    expect(data.get().said.replace(/\u00a0/g, ' ')).toBe('Теперь это место 3 из 5');
    await rest();
    expect(server.stored?.doc.blocks.map((block) => block.id)).toEqual([q(2), q(3), q(1), q(4), q(5)]);
  });
  it('copies a question as a new one', async () => {
    const { data, at, server } = await open('answered');
    const twin = data.copy(q(1))!;
    expect(at(twin)).toMatchObject({ points: 1, people: { answered: 0 }, draft: { correct: [1] } });
    expect(data.get().numbers.get(twin)).toBe(2);
    await rest();
    expect(server.rowsById.size).toBe(6);
  });
  it('says when a page is full', async () => {
    const { data } = await open('big');
    for (let i = 0; i < 159; i += 1) data.addPart('divider', 1);
    expect(data.addQuestion('single', 1)).toBeNull();
    expect(data.get().full).toEqual({ kind: 'page', index: 1 });
    data.clearFull();
    expect(data.get().full).toBeNull();
  });
  it('begins with a ready example, or puts it after what is written', async () => {
    const { data, server } = await open('empty');
    expect(data.addTemplate('topic_check')!.ids.length).toBeGreaterThan(3);
    const before = data.get().doc.blocks.length;
    data.addTemplate('quiz');
    expect(data.get().doc.blocks.length).toBeGreaterThan(before);
    data.undo();
    expect(data.get().doc.blocks).toHaveLength(before);
    await rest();
    expect(data.get().save.kind).toBe('saved');
    expect(server.rowsById.size).toBe(data.get().questions.size);
  });
  it('keeps an unfinished part of the page among the drafts, in its place', async () => {
    const { data, server, at } = await open('chemistry5');
    const id = data.addPart('heading', 2)!;
    await rest();
    expect(server.stored?.drafts).toMatchObject({ parts: [{ id, after: q(1), block: { type: 'heading', text: '' } }] });
    const again = await openOn({ server, meta: (await onServer(EXAMPLES.chemistry5())).meta });
    expect(again.data.get().doc.blocks[2]).toMatchObject({ id, type: 'heading', text: '' });
    expect(at(q(1))).toBeDefined();
  });
});

describe('saving', () => {
  it('sends everything and opens what waits, without a yes', async () => {
    const { data, right, server, row } = await open('answered');
    server.pause = 800;
    right(3, 1);
    data.setHead({ title: 'Другое имя' }, 'title');
    const done = data.save();
    await rest(8000);
    expect(await done).toEqual({ kind: 'waits', id: q(3) });
    expect(row(3)?.correct).toEqual([0]);
    expect(server.stored?.doc.title).toBe('Другое имя');
    expect(server.calls.filter((call) => call.name === 'change').every((call) => call.args[2] === false)).toBe(true);
  });
  it('says there is no network, keeps the words, and goes on by itself', async () => {
    const { data, type, server, row } = await open('chemistry5');
    server.fault = () => 'offline';
    type(q(1), 'stem', 'Какая?');
    const done = data.save();
    await rest(0);
    expect(await done).toEqual({ kind: 'offline' });
    expect(data.get().save).toEqual({ kind: 'offline' });
    server.fault = () => null;
    window.dispatchEvent(new Event('online'));
    await rest(0);
    expect(data.get().save.kind).toBe('saved');
    expect(row(1)?.stem).toBe('Какая?');
  });
  it('is honest while it saves', async () => {
    const { data, right, server } = await open('chemistry5');
    server.pause = 800;
    right(1, 0);
    expect(data.get().save).toEqual({ kind: 'saving' });
    await rest(799);
    expect(data.get().save).toEqual({ kind: 'saving' });
    await rest(1000);
    expect(data.get().save).toEqual({ kind: 'saved', at: '14:32' });
  });
  it('gives the lists the name of the page while they are the same, and on request', async () => {
    const { data, server } = await open('chemistry5');
    data.setHead({ title: 'Кислоты' }, 'title');
    await rest();
    expect([server.title, data.get().listName]).toEqual(['Кислоты', null]);
    const other = await open('writing');
    expect(other.data.get().listName).toBe('Проценты, 7 класс, вторая четверть');
    other.data.setHead({ title: 'Проценты!' }, 'title');
    await rest();
    expect(other.server.title).toBe('Проценты, 7 класс, вторая четверть');
    other.data.nameInList();
    await rest();
    expect([other.server.title, other.data.get().listName]).toEqual(['Проценты!', null]);
  });
  it('keeps a test without a name a test without a name', async () => {
    const { data, server } = await open('empty');
    const id = data.addQuestion('single', 0)!;
    await rest();
    expect(data.get().doc.title).toBe('');
    expect([server.stored?.doc.title, server.stored?.drafts]).toMatchObject(['Новый тест', { title: '', parts: [{ id }] }]);
    const again = await openOn({ server, meta: onServer(EXAMPLES.empty()).meta });
    expect(again.data.get().doc.title).toBe('');
  });
});

describe('a page two tabs or no network stood between', () => {
  it('says when both changed one part of the page, and takes the other tab\'s on request with a way back', async () => {
    const base = onServer(EXAMPLES.chemistry5());
    const [first, second] = [await openOn(base), await openOn(base)];
    first.data.setHead({ title: 'Первая' }, 'title');
    await rest();
    second.data.setHead({ title: 'Вторая' }, 'title');
    second.type(q(1), 'why', 'Слово');
    await rest();
    expect(second.data.get()).toMatchObject({ save: { kind: 'stale' }, doc: { title: 'Вторая' } });
    expect(await second.data.save()).toEqual({ kind: 'stale' });
    expect(base.server.stored?.doc.title).toBe('Первая');
    second.data.reload();
    await rest();
    expect(second.data.get()).toMatchObject({ save: { kind: 'saved' }, doc: { title: 'Первая' } });
    expect(second.at(q(1)).draft.explanation).toBe('Слово');
    second.data.undo();
    await rest();
    expect(base.server.stored?.doc.title).toBe('Вторая');
  });
  it('is not stale because an answer was lost', async () => {
    const { data, server } = await open('chemistry5');
    server.fault = (call) => (call.name === 'save' ? 'lost' : null);
    data.setHead({ title: 'Кислоты' }, 'title');
    await rest(1000);
    expect(data.get().save.kind).toBe('offline');
    server.fault = () => null;
    data.setHead({ title: 'Кислоты и соли' }, 'title');
    await rest(8000);
    expect([data.get().save.kind, server.stored?.doc.title, server.stored?.rev]).toEqual(['saved', 'Кислоты и соли', 3]);
  });
  it('is opened again with the words that could not go, one step back from the page without them', async () => {
    const base = onServer(EXAMPLES.chemistry5());
    const tab = async () => { const { data, close } = await openSheet({ ...base, clock, copies: sheetCopies('user', base.meta.testId) }); await rest(0); return { data, close }; };
    const first = await tab();
    base.server.fault = () => 'offline';
    first.data.edit(q(1), (draft) => typed(draft, 'stem', 'Какая?'), 'stem');
    first.data.addPart('note', 0);
    const closing = first.close();
    await rest(0);
    await closing;
    base.server.fault = () => null;
    const second = await tab();
    expect([second.data.get().canUndo, second.data.get().doc.blocks.length]).toEqual([true, base.server.stored!.doc.blocks.length + 1]);
    expect(second.data.get().questions.get(q(1))?.draft.stem).toBe('Какая?');
    await rest();
    expect([base.server.rowsById.get(rowIdOf('q1'))?.stem, second.data.get().save.kind, localStorage.length]).toEqual(['Какая?', 'saved', 0]);
    second.data.undo();
    await rest();
    expect(base.server.rowsById.get(rowIdOf('q1'))?.stem).toBe('Какая кислота содержится в желудочном соке?');
    expect(second.data.get().doc.blocks[0].type).toBe('cover');
  });
  it('still asks whose words stay when the tab was closed before that was answered', async () => {
    const base = onServer(EXAMPLES.chemistry5());
    const { server } = base;
    const copies = () => sheetCopies('user', base.meta.testId);
    const first = await openSheet({ ...base, clock, copies: copies() });
    server.rowsById.set(rowIdOf('q1'), { ...server.rowsById.get(rowIdOf('q1'))!, stem: 'Чужое', content_rev: 5 });
    first.data.edit(q(1), (draft) => typed(draft, 'stem', 'Моё'), 'stem');
    server.fault = (call) => (call.name === 'save' ? 'offline' : null);
    const closing = first.close();
    await rest();
    await closing;
    server.fault = () => null;
    const second = await openSheet({ ...base, clock, copies: copies() });
    await rest();
    expect(second.data.get().questions.get(q(1))).toMatchObject({ draft: { stem: 'Моё' }, hold: { status: 'changed', theirs: { stem: 'Чужое' } } });
    expect(server.rowsById.get(rowIdOf('q1'))?.stem).toBe('Чужое');
  });
});

describe('what the server does not take', () => {
  it('is said, kept among the drafts, and sent once it is another', async () => {
    const { data, type, server, row } = await open('chemistry5');
    server.fault = (call) => (call.name === 'change' && (call.args[1] as { stem?: string }).stem === 'Какая?' ? { code: '22023', detail: 'stem' } : null);
    type(q(1), 'stem', 'Какая?');
    await rest();
    expect(data.get().save.kind).toBe('failed');
    expect(server.stored?.drafts).toMatchObject({ edits: { [rowIdOf('q1')]: { draft: { stem: 'Какая?' } } } });
    type(q(1), 'stem', 'Какая кислота?');
    await rest();
    expect([data.get().save.kind, row(1)?.stem, server.stored?.drafts]).toEqual(['saved', 'Какая кислота?', {}]);
  });
  it('is not sent for ever when the server finds nothing new in it', async () => {
    const { data, type, server } = await open('chemistry5');
    const change = vi.spyOn(server, 'change').mockImplementation(async (id, _patch, _yes, seen) => ({ status: 'saved', id, rev: 1, rev_changed: false, content_rev: seen, doubts_resolved: 0, ai_key: false, points: 1 }));
    // The memory of the page is not told either, as when the two read a stored question differently.
    const row = data.get().questions.get(q(1))!.draft;
    type(q(1), 'stem', 'Какая?');
    await rest();
    type(q(1), 'stem', row.stem);
    await rest(60_000);
    expect(change.mock.calls.length).toBeLessThanOrEqual(2);
    expect(data.get().save.kind).toBe('saved');
  });
  it('is not sent when the unfinished questions no longer fit; the finished ones still go', async () => {
    const { data, type, server, row } = await open('chemistry5');
    const id = data.addQuestion('single', 0)!;
    type(id, 'why', 'ы'.repeat(130_000));
    type(q(1), 'stem', 'Какая?');
    await rest();
    expect(data.get().save).toMatchObject({ kind: 'failed', message: expect.stringContaining('недописанных') });
    expect([row(1)?.stem, server.stored?.rev]).toEqual(['Какая?', 1]);
    data.remove(id);
    await rest();
    expect(data.get().save.kind).toBe('saved');
  });
});

describe('«Править текстом»', () => {
  const edited = ({ data }: Awaited<ReturnType<typeof open>>, change: (text: string) => string) => {
    const { doc, items } = data.written();
    return data.planText(fromText(change(toText(doc, items)), doc, items));
  };
  it('says what will happen and does nothing yet', async () => {
    const sheet = await open('answered');
    const plan = edited(sheet, (text) => text.slice(0, text.lastIndexOf('В каких словах')).replace(/\n[^\n]*$/, '\n'));
    expect(plan).toMatchObject({ removed: [5], removedAnswered: 12, closed: [], asks: [] });
    expect(sheet.data.get().questions.size).toBe(5);
    sheet.data.applyText(plan);
    expect(sheet.data.get().questions.size).toBe(4);
    await rest();
    expect(sheet.server.rowsById.size).toBe(4);
    expect(sheet.data.get().save.kind).toBe('saved');
  });
  it('names what is closed while they write', async () => {
    const plan = edited(await open('writing'), (text) => text.slice(0, text.lastIndexOf('Если цену')).replace(/\n[^\n]*$/, '\n'));
    expect(plan.closed).toMatchObject([{ n: 6, hold: { status: 'closed', what: 'delete' } }]);
  });
  it('applies the words as one step', async () => {
    const sheet = await open('answered');
    sheet.data.applyText(edited(sheet, (text) => text.replace('Где НЕ пишется слитно?', 'Где слитно?')));
    expect(sheet.at(q(1)).draft.stem).toBe('Где слитно?');
    await rest();
    expect(sheet.row(1)?.stem).toBe('Где слитно?');
    sheet.data.undo();
    expect(sheet.at(q(1)).draft.stem).toBe('Где НЕ пишется слитно?');
    await rest();
    expect(sheet.row(1)?.stem).toBe('Где НЕ пишется слитно?');
  });
});

describe('every kind of a question', () => {
  it('goes to its row and comes back the same', async () => {
    const kinds = EXAMPLES.kinds();
    const { data, server } = await open('empty');
    const ids = [...kinds.drafts.values()].map((draft, at) => {
      const id = data.addQuestion('single', at)!;
      data.edit(id, () => ({ ...draft, stemPictures: [] }));
      data.leave(id);
      return id;
    });
    await rest();
    expect(server.rowsById.size).toBe(9);
    const again = await openOn({ server, meta: onServer(EXAMPLES.empty()).meta });
    expect(ids.map((id) => again.at(id).draft.stem)).toEqual([...kinds.drafts.values()].map((draft) => draft.stem));
    expect(ids.map((id) => again.at(id).lack)).toEqual(ids.map(() => null));
    expect(ids.map((id) => again.at(id).kind)).toEqual(['single', 'multiple', 'truefalse', 'short', 'number', 'order', 'match', 'cloze', 'essay']);
  });
  it('is a question without its answer: the server keeps it, no pupil gets it', async () => {
    const { data, server, at } = await open(example('Тест', [question('single', 'Сколько?', { options: ['1', '2'] })]));
    await rest();
    expect(server.rowsById.size).toBe(1);
    expect(at(q(1))).toMatchObject({ lack: 'answer', behind: false });
    expect(data.seen().items).toEqual([]);
    expect(data.written().items).toHaveLength(1);
  });
});
