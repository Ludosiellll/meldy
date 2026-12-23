import { describe, expect, it } from 'vitest';
import { RULE, ruleWords } from '../../studio/copySheet';
import { flagsAfter } from '../aiKey';
import { item } from '../testkit/fixtures';
import { deleteWords, holdWords, RECOUNTED, thereWords } from './copyRule';
import type { RuleHold } from './sendChange';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const people = (more: object) => ({ shown: 0, answered: 0, writing: 0, members: 0, ...more });
const hold = (status: 'ask' | 'closed', what: string, more: object = {}) => ({ status, what, chosen: 0, ...people(more) }) as RuleHold;
const ONE = item({ id: 'q-1', options: ['а', 'б'], correct: [0] });

describe('holdWords: the constructor’s own sentences', () => {
  it('a question and a refusal are said word for word as the constructor says them', () => {
    const ask = hold('ask', 'key', { answered: 12 });
    expect(holdWords(ask, ONE, false)).toEqual(ruleWords(ask as Parameters<typeof ruleWords>[0], 'single', 0, false));
    const closed = hold('closed', 'removed', { answered: 5, chosen: 1 });
    expect(holdWords(closed, ONE, true)).toEqual(ruleWords(closed as Parameters<typeof ruleWords>[0], 'single', 0, true));
  });

  it('a question that had no right answer has nothing to go back to but what it was', () => {
    expect(holdWords(hold('ask', 'key', { answered: 1 }), { ...ONE, correct: [] }, false).no).toBe('Вернуть как было');
  });

  it('no right answer: who has met the question, and that it cannot be saved so', () => {
    const said = (more: object, exam: boolean) => plain(holdWords(hold('closed', 'no_key', more), ONE, exam).text);
    expect(said({ answered: 2 }, false)).toBe('На вопрос уже ответили 2 ученика. Без верного ответа его не сохранить.');
    expect(said({ writing: 1 }, true)).toBe('Сейчас экзамен пишет 1 участник. Без верного ответа его не сохранить.');
    expect(said({ shown: 21 }, false)).toBe('Вопрос был в работах, которые сдал 21 ученик. Без верного ответа его не сохранить.');
  });
});

describe('deleteWords: before a question is deleted', () => {
  it('names it by its number, and promises no «Вернуть»: this page has none', () => {
    const words = deleteWords('12а', people({ answered: 3, shown: 3 }), false);
    expect(words).toMatchObject({ ask: true, yes: 'Удалить', no: 'Оставить' });
    expect(plain(words.text)).toBe('Удалить № 12а? На него ответили 3 ученика. Их ответы пропадут, баллы пересчитаются.');
  });
  it('nobody has met it; or they are writing now', () => {
    expect(plain(deleteWords('7', null, false).text)).toBe('Удалить № 7? На него ещё никто не отвечал.');
    const writing = deleteWords('7', people({ writing: 2 }), true);
    expect(writing).toMatchObject({ ask: false });
    expect(writing.yes).toBeUndefined();
    expect(plain(writing.text)).toBe('Сейчас экзамен пишут 2 участника. Удалить вопрос можно, когда они закончат.');
  });
});

it('«Там: …» tells the question of the other tab with its right answer, one sentence after another', () => {
  expect(thereWords({ ...ONE, stem: 'Столица' })).toBe('Там: Столица. Ответ: а');
  expect(thereWords({ ...ONE, stem: 'Столица?' })).toBe('Там: Столица? Ответ: а');
  expect(thereWords({ ...ONE, stem: 'Столица', correct: [] })).toBe('Там: Столица');
});

it('the points were counted anew: the constructor’s words', () => {
  expect(RECOUNTED).toBe(`${RULE.recounted}.`);
});

it('the AI’s mark stays or goes as the database says', () => {
  expect(flagsAfter(['ai_key', 'other'], false)).toEqual(['other']);
  expect(flagsAfter(['other'], true)).toEqual(['other', 'ai_key']);
  expect(flagsAfter(['ai_key'], true)).toEqual(['ai_key']);
});
