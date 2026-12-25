import { describe, expect, it } from 'vitest';
import type { TestItem } from '../../../types/container';
import { followLines, linesOf, matchLines, saveSteps, withoutClosed, type LineId } from './changeSteps';
import { appendOption, draftOf, patchOf, removeOption, toggleTick, typedDraft, type Draft } from './editorModel';
import { item as question } from '../testkit/fixtures';

const item = (more: Partial<TestItem>) => question({ id: 'q-1', ...more });

/** The editor's hands on a question: every change of the draft is followed as RuleEditor follows it. */
function hands(row: TestItem) {
  let next = row.options.length;
  let draft = draftOf(row);
  let lines: LineId[] = linesOf(draft);
  const fresh = () => (next += 1);
  const change = (made: Draft) => {
    lines = followLines(draft, lines, made, fresh);
    draft = made;
  };
  return {
    remove: (at: number) => change(removeOption(draft, at)),
    add: (text: string) => {
      change(appendOption(draft));
      change(typedDraft(draft, `option:${draft.options.length - 1}`, text));
    },
    type: (at: number, text: string) => change(typedDraft(draft, `option:${at}`, text)),
    tick: (at: number) => change(toggleTick(draft, at)),
    swap: (a: number, b: number) => change({ ...draft, options: draft.options.map((option, at) => (at === a ? draft.options[b] : at === b ? draft.options[a] : option)) }),
    set: (more: Partial<Draft>) => change({ ...draft, ...more }),
    get draft() { return draft; },
    get lines() { return lines; },
  };
}
/** What the calls say of the lines and the answer, one after another. */
function calls(row: TestItem, edit: ReturnType<typeof hands>) {
  const steps = saveSteps(row, linesOf(draftOf(row)), edit.draft, edit.lines);
  return steps && steps.map((step) => ({ options: step.draft.options.map((option) => option.text || option.pictures[0]), correct: step.draft.correct }));
}

const CHOICE = item({ options: ['а', 'б', 'в'], correct: [0] });

describe('saveSteps: calls the server cannot misread', () => {
  it('one call where one is enough: words, an answer, one option gone, one more', () => {
    const words = hands(CHOICE);
    words.type(1, 'бб');
    words.tick(1);
    expect(calls(CHOICE, words)).toEqual([{ options: ['а', 'бб', 'в'], correct: [0, 1] }]);
    const gone = hands(CHOICE);
    gone.remove(2);
    expect(calls(CHOICE, gone)).toHaveLength(1);
    const more = hands(CHOICE);
    more.add('г');
    expect(calls(CHOICE, more)).toHaveLength(1);
  });

  it('an option out and another in: two calls, so a pupil’s «в» is never read as «г»', () => {
    const edit = hands(CHOICE);
    edit.remove(2);
    edit.add('г');
    expect(calls(CHOICE, edit)).toEqual([
      { options: ['а', 'б'], correct: [0] },
      { options: ['а', 'б', 'г'], correct: [0] },
    ]);
  });

  it('corrected words go first, on their old places, with the old answer', () => {
    const edit = hands(CHOICE);
    edit.type(0, 'аа');
    edit.remove(1);
    edit.tick(0);
    edit.tick(1);
    expect(edit.draft.correct).toEqual([1]);
    expect(calls(CHOICE, edit)).toEqual([
      { options: ['аа', 'б', 'в'], correct: [0] },
      { options: ['аа', 'в'], correct: [1] },
    ]);
  });

  it('the right option gone: the call that takes it out brings the new answer', () => {
    const edit = hands(CHOICE);
    edit.remove(0);
    edit.tick(0);
    edit.add('г');
    expect(calls(CHOICE, edit)).toEqual([
      { options: ['б', 'в'], correct: [0] },
      { options: ['б', 'в', 'г'], correct: [0] },
    ]);
  });

  it('the right option replaced by a new one: the new one comes first, the question is never without an answer', () => {
    const edit = hands(CHOICE);
    edit.remove(0);
    edit.add('г');
    edit.tick(2);
    expect(calls(CHOICE, edit)).toEqual([
      { options: ['б', 'в', 'г', 'а'], correct: [2] },
      { options: ['б', 'в', 'г'], correct: [2] },
    ]);
  });

  it('eight options and the only right one replaced: no order of calls does it', () => {
    const row = item({ options: ['а', 'б', 'в', 'г', 'д', 'е', 'ж', 'з'], correct: [0] });
    const edit = hands(row);
    edit.remove(0);
    edit.add('и');
    edit.tick(7);
    expect(calls(row, edit)).toBeNull();
  });

  it('steps of an order corrected and moved: the words, then the places', () => {
    const row = item({ kind: 'order', options: ['один', 'два', 'три'], correct: [0, 1, 2] });
    const edit = hands(row);
    edit.type(0, 'Один');
    edit.type(1, 'Два');
    edit.swap(0, 1);
    expect(calls(row, edit)!.map((call) => call.options)).toEqual([['Один', 'Два', 'три'], ['Два', 'Один', 'три']]);
  });

  it('a pair keeps its right side through the calls', () => {
    const row = item({ kind: 'match', options: ['кот', 'пёс'], answers: ['мяу', 'гав', 'му'], correct: [] });
    const edit = hands(row);
    edit.type(0, 'кошка');
    edit.set({ options: [edit.draft.options[1], edit.draft.options[0]], rights: ['гав', 'мяу'] });
    const steps = saveSteps(row, [0, 1], edit.draft, edit.lines)!;
    expect(steps.map((step) => patchOf(row, step.draft))).toEqual([
      { options: ['кошка', 'пёс'] },
      { options: ['пёс', 'кошка'], answers: ['гав', 'мяу', 'му'] },
    ]);
  });

  it('a question without lines goes as it is', () => {
    const row = item({ kind: 'short', options: [], correct: [], answers: ['Минск'] });
    const edit = hands(row);
    edit.set({ forms: 'Минск; г. Минск' });
    expect(saveSteps(row, [], edit.draft, edit.lines)).toHaveLength(1);
  });
});

describe('withoutClosed: what the server did not take goes back, the words stay', () => {
  const back = (row: TestItem, edit: ReturnType<typeof hands>, what: string, chosen = 0) => {
    const { draft, lines } = withoutClosed(row, linesOf(draftOf(row)), edit.draft, edit.lines, what, chosen);
    return { options: draft.options.map((option) => option.text), correct: draft.correct, stem: draft.stem, lines };
  };

  it('an option somebody chose comes back to its place; a corrected word and a new option stay', () => {
    const edit = hands(CHOICE);
    edit.set({ stem: 'Новые слова' });
    edit.type(0, 'аа');
    edit.remove(1);
    edit.add('г');
    expect(back(CHOICE, edit, 'removed', 2)).toEqual({ options: ['аа', 'б', 'в', 'г'], correct: [0], stem: 'Новые слова', lines: [0, 1, 2, 4] });
  });

  it('while they write, the number of options is as it was', () => {
    const edit = hands(CHOICE);
    edit.type(1, 'бб');
    edit.add('г');
    edit.tick(3);
    edit.tick(0);
    expect(back(CHOICE, edit, 'added')).toMatchObject({ options: ['а', 'бб', 'в'], correct: [0] });
  });

  it('one answer stays one: the second tick goes, the options are the author’s', () => {
    const edit = hands(CHOICE);
    edit.tick(1);
    edit.add('г');
    expect(back(CHOICE, edit, 'kind')).toMatchObject({ options: ['а', 'б', 'в', 'г'], correct: [0] });
  });

  it('the right answer taken off comes back', () => {
    const edit = hands(CHOICE);
    edit.tick(0);
    expect(edit.draft.correct).toEqual([]);
    expect(back(CHOICE, edit, 'no_key')).toMatchObject({ options: ['а', 'б', 'в'], correct: [0] });
  });

  it('the steps of an order go back to their places with the words corrected', () => {
    const row = item({ kind: 'order', options: ['один', 'два', 'три'], correct: [0, 1, 2] });
    const edit = hands(row);
    edit.swap(0, 2);
    edit.type(0, 'ТРИ');
    expect(back(row, edit, 'moved')).toMatchObject({ options: ['один', 'два', 'ТРИ'], lines: [0, 1, 2] });
  });
});

describe('matchLines: a draft or a row nobody followed', () => {
  const lines = (from: string[], to: string[]) => matchLines(draftOf(item({ options: from })), [10, 11, 12], draftOf(item({ options: to })), () => 99);
  it('by words wherever they stand, then by the place', () => {
    expect(lines(['а', 'б', 'в'], ['в', 'б', 'а'])).toEqual([12, 11, 10]);
    expect(lines(['а', 'б', 'в'], ['а', 'бб', 'в'])).toEqual([10, 11, 12]);
    expect(lines(['а', 'б', 'в'], ['а', 'в', 'г'])).toEqual([10, 12, 99]);
  });
  it('a picture without words is known by itself', () => {
    const row = (paths: string[]) => draftOf(item({ options: paths.map((_, at) => `Рисунок ${'АБВ'[at]}`), images: { stem: [], options: paths.map((path) => [path]) } }));
    expect(matchLines(row(['1', '2', '3']), [0, 1, 2], row(['3', '1', '2']), () => 99)).toEqual([2, 0, 1]);
  });
});
