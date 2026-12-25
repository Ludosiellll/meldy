import { describe, expect, it } from 'vitest';
import { inputOf } from '../../components/containers/keys/editorModel';
import { itemFromInput } from '../../components/test/buildModel';
import { question } from '../../components/studio/testkit/examples';
import type { ItemPatch } from '../../types/container';
import type { SheetDraft } from '../../types/sheet';
import { answerBack, followLines, isNewLine, nextStage, placesOf, readiness, rebase, rememberPlaces, rowAfter, rowOf, rowTakes, sameQuestion, takeBack, type Row } from './questionEdits';
import { cleanDraft, turnKind, typed } from './sheetModel';

const stored = (draft: SheetDraft): Row => rowOf({ ...itemFromInput(inputOf(cleanDraft(draft), '1', 'x:1'), '20000000-0000-4000-8000-000000000001', 1, 's', 'c'), content_rev: 1 });
/** A change as the sheet makes it: the options go on being themselves. */
const changed = (was: SheetDraft, change: (draft: SheetDraft) => SheetDraft): SheetDraft => { const next = change(was); followLines(was.options, next.options); return next; };
const without = (at: number) => (draft: SheetDraft): SheetDraft => ({ ...draft, options: draft.options.filter((_, i) => i !== at), correct: draft.correct.filter((i) => i !== at).map((i) => (i > at ? i - 1 : i)) });
const plus = (text: string) => (draft: SheetDraft): SheetDraft => ({ ...draft, options: [...draft.options, { text, pictures: [] }] });
const written = (at: number, text: string) => (draft: SheetDraft) => typed(draft, `opt:${at}`, text);
/** All the calls one after another, each over the answer to the one before. */
function calls(row: Row, draft: SheetDraft): ItemPatch[] {
  const sent: ItemPatch[] = [];
  let now = row;
  for (let stage = nextStage(now, draft); stage; stage = nextStage(now, draft)) {
    sent.push(stage.patch);
    if (sent.length > 5) throw new Error('without end');
    now = rowAfter(now, stage, { status: 'saved', id: now.item.id, rev: 1, content_rev: now.item.content_rev + 2, rev_changed: false, doubts_resolved: 0, ai_key: false, points: 1 });
  }
  expect(sameQuestion(now.draft, draft)).toBe(true);
  return sent;
}
const four = question('single', 'Какая?', { options: ['а', 'б', 'в', 'г'], correct: [1] });

describe('one call does one thing', () => {
  it('sends nothing for a question that is as its row, and only what changed otherwise', () => {
    const row = stored(four);
    expect(nextStage(row, row.draft)).toBeNull();
    expect(calls(row, typed(row.draft, 'stem', 'Какие?'))).toEqual([{ stem: 'Какие?' }]);
  });
  it('first the words, then the places', () => {
    const row = stored(four);
    const moved = changed(changed(row.draft, written(0, 'А!')), ({ options: [a, b, c, d], ...rest }) => ({ ...rest, options: [b, a, c, d], correct: [0] }));
    expect(calls(row, moved)).toEqual([{ options: ['А!', 'б', 'в', 'г'] }, { options: ['б', 'А!', 'в', 'г'], correct: [0] }]);
  });
  it('first the new option, then the one that goes', () => {
    const row = stored(four);
    const next = changed(changed(row.draft, without(0)), plus('д'));
    expect(calls(row, next)).toEqual([{ options: ['а', 'б', 'в', 'г', 'д'] }, { options: ['б', 'в', 'г', 'д'], correct: [0] }]);
  });
  it('knows an option that took the words of one that was removed', () => {
    const row = stored(four);
    const next = changed(changed(row.draft, without(2)), written(2, 'в'));
    // «в» was removed and «г» corrected to «в»: whoever chose «г» goes with it, not with the old «в».
    expect(placesOf(row.draft, next)).toEqual([0, 1, 3]);
    expect(calls(row, next)).toEqual([{ options: ['а', 'б', 'в', 'в'] }, { options: ['а', 'б', 'в'] }]);
  });
  it('goes in one call when half of the change would be no question', () => {
    const row = stored(four);
    const swapped = changed(changed(row.draft, written(0, 'б')), written(1, 'а'));
    expect(calls(row, { ...swapped, correct: [0] })).toHaveLength(2);
    const pairs = stored(question('match', 'Соедините', { pairs: [['один', '1'], ['два', '2']] }));
    expect(calls(pairs, { ...changed(pairs.draft, written(0, 'два')), options: [{ text: 'два', pictures: [] }, { text: 'три', pictures: [] }] }).length).toBeLessThanOrEqual(2);
  });
  it('ends when a short answer still has the options and the picture it had as a choice', () => {
    const was = question('truefalse', 'Среда кислая.', { correct: [0], picture: 'data:image/png;base64,AA' });
    const now = typed(turnKind(was, 'short'), 'form:0', 'да');
    expect(calls(stored(was), now)).toEqual([{ kind: 'short', keep_order: false, options: [], correct: [], answers: ['да'] }]);
  });
  it('never sends the points: they stand on the page', () => {
    const row = stored(four);
    expect(nextStage(row, { ...row.draft, points: '5' })).toBeNull();
  });
  it('remembers the places through the store', () => {
    const row = stored(four);
    const next = changed(changed(row.draft, without(2)), written(2, 'в'));
    const lines = placesOf(row.draft, next);
    const again = stored(four);
    const read = JSON.parse(JSON.stringify(next)) as SheetDraft;
    rememberPlaces(again.draft, read, lines);
    expect(placesOf(again.draft, read)).toEqual(lines);
    expect(isNewLine(again.draft, read.options[2])).toBe(false);
    expect(isNewLine(again.draft, { text: 'новый', pictures: [] })).toBe(true);
  });
});

describe('what the server takes', () => {
  it('a finished question never loses its answer in the row', () => {
    const [bare, half] = [{ ...four, correct: [] }, typed(four, 'stem', '')];
    expect([four, bare, half].map(readiness)).toEqual(['whole', 'bare', null]);
    expect([four, bare, half].map((draft) => rowTakes(stored(four), draft))).toEqual([true, false, false]);
    expect(rowTakes(stored(bare), { ...bare, stem: 'Какая же?' })).toBe(true);
  });
  it('the word of the old palette is no answer', () => {
    const sample = { ...question('short', 'Как?'), sampleKey: true };
    expect([readiness(sample), readiness({ ...sample, forms: 'литий' }), readiness({ ...four, correct: [], sampleKey: true })]).toEqual([null, 'whole', null]);
  });
});

describe('a change that was refused', () => {
  const row = stored(four);
  it('gives the row its make back, with every word written since', () => {
    const sent = changed(changed(row.draft, without(3)), written(0, 'первый'));
    const now = changed(typed(sent, 'stem', 'Какая из них?'), plus('пятый'));
    const back = takeBack(now, sent, row.draft);
    expect(back.stem).toBe('Какая из них?');
    expect(back.options.map((option) => option.text)).toEqual(['первый', 'б', 'в', 'г', 'пятый']);
    expect(back.correct).toEqual([1]);
  });
  it('gives the kind back and keeps the refused one aside', () => {
    const turned = typed(turnKind(row.draft, 'short'), 'form:0', 'литий');
    const back = takeBack(turned, turned, row.draft);
    expect(sameQuestion(back, row.draft)).toBe(true);
    expect(turnKind(back, 'short').forms).toBe('литий');
  });
});

describe('«Вернуть прежний ответ»', () => {
  const row = stored(four);
  const back = (now: SheetDraft) => { const { options, correct } = answerBack(now, row.draft, 'key'); return [options.map((option) => option.text).join(' '), ...correct]; };
  it('moves the mark back; the words stay', () => {
    expect(back({ ...row.draft, correct: [3] })).toEqual(['а б в г', 1]);
    expect(back(changed({ ...row.draft, correct: [0] }, written(1, 'бор')))).toEqual(['а бор в г', 1]);
  });
  it('brings back the right option that was removed or emptied, beside the new one', () => {
    expect(back(changed(changed(row.draft, without(1)), (draft) => ({ ...plus('д')(draft), correct: [3] })))).toEqual(['а б в г д', 1]);
    expect(back(changed({ ...row.draft, correct: [0] }, written(1, '')))).toEqual(['а б в г', 1]);
  });
  it('puts back the forms of a short answer', () => {
    const short = stored(question('short', 'Как?', { forms: ['литий'] }));
    expect(answerBack({ ...short.draft, forms: 'бор' }, short.draft, 'key').forms).toBe('литий');
  });
});

describe('one question in two tabs', () => {
  const base = four;
  it('each part from the side that changed it', () => {
    const met = rebase(base, typed(base, 'stem', 'Моя?'), typed(base, 'why', 'Их слова'));
    expect(met).toMatchObject({ clash: false, draft: { stem: 'Моя?', explanation: 'Их слова' } });
  });
  it('asks when both changed one part, and holds mine until then', () => {
    expect(rebase(base, typed(base, 'stem', 'Моя?'), typed(base, 'stem', 'Их?'))).toMatchObject({ clash: true, draft: { stem: 'Моя?' } });
    expect(rebase(base, { ...base, correct: [0] }, typed(base, 'opt:3', 'ГГ')).clash).toBe(true);
    expect(rebase(base, typed(base, 'stem', 'Одна'), typed(base, 'stem', 'Одна')).clash).toBe(false);
  });
  it('a text with gaps is one with its answers', () => {
    const gaps = question('cloze', 'Соль ___ воды', { gaps: ['из'] });
    expect(rebase(gaps, typed(gaps, 'stem', 'Соль ___ моря'), typed(gaps, 'gap:0', 'для')).clash).toBe(true);
  });
  it('«верно / неверно» on its way to other options is what its words are', () => {
    const half = { ...question('truefalse', 'Какая?', { correct: [0] }), options: [{ text: 'а', pictures: [] }, { text: 'б', pictures: [] }] };
    const row = stored({ ...question('single', 'Какая?', { options: ['а', 'б'], correct: [0] }), keepOrder: true }).draft;
    expect(sameQuestion(half, row)).toBe(true);
    expect(rebase(half, { ...row, correct: [1] }, row)).toMatchObject({ clash: false, draft: { correct: [1] } });
  });
  it('empty lines and the kinds a draft remembers are no difference', () => {
    expect(sameQuestion(base, plus('')(base))).toBe(true);
    expect(sameQuestion(base, { ...base, forms: 'литий' })).toBe(true);
    expect(sameQuestion(base, turnKind(turnKind(base, 'number'), 'single'))).toBe(true);
    expect(sameQuestion(base, { ...base, correct: [2] })).toBe(false);
  });
});
