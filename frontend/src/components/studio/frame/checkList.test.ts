import { describe, expect, it } from 'vitest';
import { createFakeSheet } from '../testkit/fakeSheet';
import { EXAMPLES, example, question } from '../testkit/examples';
import { answerRows, checkCount, checkList } from './checkList';

const plain = (words: string) => words.replace(/\u00a0/g, ' ');
const single = (stem: string, options: string[], correct: number[] = [0]) => question('single', stem, { options, correct });

describe('«Проверить тест»', () => {
  it('counts what a pupil gets; what waits for its author is named first, once, with the way to it', () => {
    const data = createFakeSheet(example('Проба', [single('Первый', ['раз', 'два']), single('Второй', ['раз', 'два'], []), question('single', '', { options: ['', ''] })], { points: [3, 2, 2] }));
    const list = checkList(data);
    expect(list).toMatchObject({ ready: 1, points: 3, asked: 3, look: [] });
    expect(list.unseen.map(({ n, words, act }) => [n, plain(words), act])).toEqual([[2, 'Нет верного ответа', 'finish'], [3, 'Нет текста вопроса', 'finish']]);
    expect(checkCount(list)).toBe(2);
  });
  it('a question met before and now unfinished is still seen, in its last words: it is worth a look, not missing', () => {
    const data = createFakeSheet(example('Проба', [single('Первый', ['раз', 'два'])]));
    const [id] = data.get().questions.keys();
    data.edit(id, (draft) => ({ ...draft, stem: '' }), 'stem');
    data.leave(id);
    const list = checkList(data);
    expect(list.ready).toBe(1);
    expect(list.unseen).toEqual([]);
    expect(list.look.map((row) => [row.id, row.act])).toEqual([[id, 'finish']]);
  });
  it('a question that waits for a yes is the first to look at', () => {
    const data = createFakeSheet(EXAMPLES.answered());
    const [first] = data.get().questions.keys();
    data.edit(first, (draft) => ({ ...draft, correct: [0] }));
    expect(checkList(data).look[0]).toMatchObject({ id: first, n: 1, act: 'answer' });
    // Pupils are still checked by the answer that stands.
    expect(answerRows(data, 1)).toMatchObject([{ id: first, n: 1, words: expect.stringMatching(/^Б/) as string }]);
  });
  it('one press mends what one press can; the rest leads to its question, or is about the whole test', () => {
    const data = createFakeSheet(example('', [single('Чему равно 2 + 2?', ['4', '4', '5']), single('Чему равно 2 + 2?', ['4', '4', '5']), question('short', 'Сколько это?', { forms: ['12,5'] })]));
    const rows = checkList(data).look.map(({ n, words, act, fix }) => [n, plain(words), act, fix && plain(fix.words)]);
    expect(rows).toContainEqual([1, 'Два одинаковых варианта «4»', 'open', 'Убрать лишний']);
    expect(rows).toContainEqual([2, 'Такой же, как вопрос 1', 'open', 'Удалить повтор']);
    expect(rows).toContainEqual([3, 'Ответ «12,5» могут записать и как «12.5»', 'open', 'Засчитать оба']);
    expect(rows).toContainEqual([null, 'У теста нет названия', 'name', undefined]);
  });
  it('nothing is wrong with a good test', () => {
    const list = checkList(createFakeSheet(EXAMPLES.kinds()));
    expect(list.ready).toBe(9);
    expect(list.look.map((row) => plain(row.words))).toEqual([]);
  });
  it('the table of answers has the numbers of the sheet and is cut where it is told', () => {
    const data = createFakeSheet(example('Проба', [single('Нет ответа', ['да', 'нет'], []), single('Есть', ['да', 'нет'], [1]), single('Тоже', ['да', 'нет'], [0])]));
    expect(answerRows(data, 1).map((row) => row.n)).toEqual([2]);
    expect(answerRows(data, 9).map((row) => row.n)).toEqual([2, 3]);
  });
});
