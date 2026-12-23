import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ changeItem: vi.fn() }));
vi.mock('../../../api/itemRule', () => ({ changeItem: api.changeItem }));

import type { TestItem } from '../../../types/container';
import { linesOf } from './changeSteps';
import { draftOf, type Draft } from './editorModel';
import { agreedTo, changeKey, keyIn, mergeDraft, recounted, saveDraft, type Editing, type RuleHold } from './sendChange';
import { item } from '../testkit/fixtures';

const ROW = { ...item({ id: 'q-1', stem: 'Столица', options: ['а', 'б', 'в'], correct: [0], flags: ['ai_key'] }), content_rev: 4 } as TestItem;
const saved = (rev: number, more: object = {}) => ({ status: 'saved', id: 'q-1', rev: 2, content_rev: rev, rev_changed: false, doubts_resolved: 0, ai_key: false, points: 1, ...more });
const held = (status: 'ask' | 'closed', what: string, more: object = {}) => ({ status, what, shown: 0, answered: 0, writing: 0, members: 0, chosen: 0, ...more }) as RuleHold;
const sent = () => api.changeItem.mock.calls.map(([, patch, how]) => [patch, how]);
const editing = (draft: Draft, lines = linesOf(draft), row = ROW): Editing => ({ row, rowLines: linesOf(draftOf(row)), draft, lines });
const save = (start: Editing, agreed = new Map<string, number>()) => {
  const heard: Array<[TestItem, boolean]> = [];
  return saveDraft(start, agreed, () => 90, (now, one) => heard.push([now.row, one !== null])).then((end) => ({ ...end, heard }));
};

beforeEach(() => api.changeItem.mockReset());

describe('changeKey: a right answer chosen on the card', () => {
  it('goes without a yes and with the number of the row the page has; the row comes back as the database left it', async () => {
    api.changeItem.mockResolvedValue(saved(5));
    const { row, hold } = await changeKey(ROW, { correct: [1] });
    expect(sent()).toEqual([[{ correct: [1] }, { yes: false, seen: 4 }]]);
    expect(hold).toBeNull();
    expect(row).toMatchObject({ correct: [1], key_source: 'manual', rev: 2, content_rev: 5, flags: [] });
  });

  it('a question comes back as it is; after the yes the same call goes with it, and says whose points changed', async () => {
    const ask = held('ask', 'key', { answered: 12 });
    api.changeItem.mockResolvedValueOnce(ask);
    expect(await changeKey(ROW, { correct: [1] })).toEqual({ row: ROW, saved: null, hold: ask });
    api.changeItem.mockResolvedValueOnce(ask).mockResolvedValueOnce(saved(5));
    const agreed = agreedTo(new Map(), ask);
    expect((await changeKey(ROW, { correct: [1] }, agreed)).saved).not.toBeNull();
    expect(sent().slice(1)).toEqual([[{ correct: [1] }, { yes: false, seen: 4 }], [{ correct: [1] }, { yes: true, seen: 4 }]]);
    expect(recounted(agreed)).toBe(true);
    expect(recounted(agreedTo(new Map(), held('ask', 'members', { members: 3 })))).toBe(false);
  });

  it('a yes to one thing is not a yes to another: they began to write meanwhile', async () => {
    const closed = held('closed', 'removed', { writing: 1 });
    api.changeItem.mockResolvedValueOnce(held('ask', 'key', { answered: 1 })).mockResolvedValueOnce(closed);
    expect((await changeKey(ROW, { correct: [1] }, new Map([['key', 1]]))).hold).toBe(closed);
    api.changeItem.mockReset().mockResolvedValueOnce(held('ask', 'partial', { answered: 1 }));
    expect((await changeKey(ROW, { correct: [1] }, new Map([['key', 1]]))).hold).toMatchObject({ what: 'partial' });
    expect(api.changeItem).toHaveBeenCalledTimes(1);
  });

  it('another tab changed the words only: the answer goes on over them; the options too: the author decides', async () => {
    const theirs = { ...ROW, stem: 'Столица?', content_rev: 9 };
    api.changeItem.mockResolvedValueOnce({ status: 'changed', row: theirs }).mockResolvedValueOnce(saved(10));
    expect((await changeKey(ROW, { correct: [1] })).row).toMatchObject({ stem: 'Столица?', correct: [1], content_rev: 10 });
    expect(sent()[1]).toEqual([{ correct: [1] }, { yes: false, seen: 9 }]);
    const moved = { ...ROW, options: ['б', 'а', 'в'], correct: [1], content_rev: 9 };
    api.changeItem.mockReset().mockResolvedValueOnce({ status: 'changed', row: moved });
    expect((await changeKey(ROW, { correct: [1] })).hold).toEqual({ status: 'changed', row: moved });
    // «Оставить моё»: the same words, wherever they stand now
    expect(keyIn(ROW, moved, { correct: [1] })).toEqual({ correct: [0] });
    expect(keyIn(ROW, { ...moved, options: ['а', 'в'] }, { correct: [1] })).toBeNull();
  });
});

describe('saveDraft: «Сохранить» in the editor', () => {
  it('waits for each call before the next, each with the number the last one gave', async () => {
    api.changeItem.mockResolvedValueOnce(saved(5)).mockResolvedValueOnce(saved(8));
    const draft: Draft = { ...draftOf(ROW), options: [{ text: 'а', pictures: [] }, { text: 'б', pictures: [] }, { text: 'г', pictures: [] }] };
    const end = await save(editing(draft, [0, 1, 50]));
    expect(sent()).toEqual([
      [{ options: ['а', 'б'] }, { yes: false, seen: 4 }],
      [{ options: ['а', 'б', 'г'] }, { yes: false, seen: 5 }],
    ]);
    expect(end.hold).toBeNull();
    expect(end.heard.map(([row]) => row.options.length)).toEqual([2, 3]);
    expect(end.now.row).toMatchObject({ options: ['а', 'б', 'г'], content_rev: 8 });
  });

  it('stops where the rule stops it: what went before is saved, the rest is not sent', async () => {
    const closed = held('closed', 'removed', { answered: 5, chosen: 2 });
    api.changeItem.mockResolvedValueOnce(saved(5)).mockResolvedValueOnce(closed);
    const draft: Draft = { ...draftOf(ROW), options: [{ text: 'аа', pictures: [] }, { text: 'б', pictures: [] }] };
    const end = await save(editing(draft, [0, 1]));
    expect(sent().map(([patch]) => patch)).toEqual([{ options: ['аа', 'б', 'в'] }, { options: ['аа', 'б'] }]);
    expect(end).toMatchObject({ hold: closed, now: { row: { options: ['аа', 'б', 'в'] }, rowLines: [0, 1, 2] } });
  });

  it('another tab wrote an explanation: it is kept, and is not taken for the author’s wiping it out', async () => {
    const theirs = { ...ROW, explanation: 'Потому что', content_rev: 9 };
    api.changeItem.mockResolvedValueOnce({ status: 'changed', row: theirs }).mockResolvedValueOnce(saved(10));
    const end = await save(editing({ ...draftOf(ROW), stem: 'Столица?' }));
    expect(sent()).toEqual([[{ stem: 'Столица?' }, { yes: false, seen: 4 }], [{ stem: 'Столица?' }, { yes: false, seen: 9 }]]);
    expect(end.now.draft.explanation).toBe('Потому что');
    expect(end.heard.map(([row, own]) => [row.explanation, own])).toEqual([['Потому что', false], ['Потому что', true]]);
  });

  it('a call that was saved but not heard of (the row comes with the answer) is the row of the page', async () => {
    const row = { ...ROW, stem: 'Столица?', explanation: 'Там', content_rev: 12 };
    api.changeItem.mockResolvedValueOnce(saved(12, { row }));
    expect((await save(editing({ ...draftOf(ROW), stem: 'Столица?' }))).now.row).toEqual(row);
  });

  it('nothing changed: nothing is sent', async () => {
    expect(await save(editing(draftOf(ROW)))).toMatchObject({ hold: null, saved: [] });
    expect(api.changeItem).not.toHaveBeenCalled();
  });
});

describe('mergeDraft: the author’s draft over another tab’s row', () => {
  it('the options and the right answer go together', () => {
    const theirs = { ...ROW, options: ['а', 'б', 'в', 'г'], correct: [3] };
    expect(mergeDraft(ROW, theirs, { ...draftOf(ROW), correct: [1] })).toMatchObject({ both: true, draft: { correct: [1], options: draftOf(ROW).options } });
    expect(mergeDraft(ROW, theirs, { ...draftOf(ROW), stem: 'Новое' })).toMatchObject({ both: false, draft: { correct: [3], options: draftOf(theirs).options, stem: 'Новое' } });
  });
  it('the same change in both is no quarrel', () => {
    const theirs = { ...ROW, stem: 'Новое' };
    expect(mergeDraft(ROW, theirs, { ...draftOf(ROW), stem: 'Новое' }).both).toBe(false);
  });
});
