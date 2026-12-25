import { describe, expect, it } from 'vitest';
import type { ItemPeople } from '../../types/itemRule';
import type { SheetDraft } from '../../types/sheet';
import { question } from '../../components/studio/testkit/examples';
import { changeOf, foresee, linesMap, putBack, putBackShape } from './changeRule';
import { turnKind, typed } from './sheetModel';

const who = (some: Partial<ItemPeople>): ItemPeople => ({ shown: 0, answered: 0, writing: 0, members: 0, ...some });
const NOBODY = who({});
const WRITING = who({ writing: 3 });
const ANSWERED = who({ shown: 12, answered: 12 });
const LEARNT = who({ members: 4 });
/** «сразу», or the answer: «ask key». */
const says = (was: SheetDraft, now: SheetDraft, people: ItemPeople, chosen?: (at: number) => number) => {
  const hold = foresee(was, now, people, chosen);
  return hold ? `${hold.status} ${hold.what}` : 'saved';
};
const row = (was: SheetDraft, now: SheetDraft) => [NOBODY, WRITING, ANSWERED, LEARNT].map((people) => says(was, now, people));

const options = (list: string[], correct: number[]) => ({ options: list.map((text) => ({ text, pictures: [] })), correct });
const single = question('single', 'Где НЕ пишется слитно?', { options: ['знал', 'годовал', 'читал', 'пришёл'], correct: [1] });
const many = question('multiple', 'Щёлочи?', { options: ['NaOH', 'KOH', 'Cu(OH)₂'], correct: [0, 1] });
const short = question('short', 'Столица?', { forms: ['Париж'] });
const number = question('number', 'Масса?', { numbers: '98', tolerance: '0,1', unit: 'г' });
const order = question('order', 'По порядку', { items: ['раз', 'два', 'три'] });
const match = question('match', 'Пары', { pairs: [['NaCl', 'хлорид'], ['CaCO₃', 'карбонат']], extras: ['нитрат'] });
const cloze = question('cloze', 'Небо ___, трава ___', { gaps: ['синее', 'зелёная'] });

describe('the table of DESIGN §8.4: nobody, they write, they have answered, somebody learns it', () => {
  it('words are saved at once', () => {
    for (const draft of [single, many, short, number, order, match, cloze]) {
      expect(row(draft, typed(draft, 'why', 'Потому что'))).toEqual(['saved', 'saved', 'saved', 'saved']);
    }
    expect(row(single, typed(single, 'opt:0', 'узнал'))).toEqual(['saved', 'saved', 'saved', 'saved']);
    expect(row(single, { ...single, keepOrder: true, code: true })).toEqual(['saved', 'saved', 'saved', 'saved']);
    expect(row(order, typed(order, 'item:0', 'один'))).toEqual(['saved', 'saved', 'saved', 'ask members']);
    expect(row(match, typed(match, 'left:0', 'соль'))).toEqual(['saved', 'saved', 'saved', 'ask members']);
  });
  it('a right answer asks', () => {
    const asks = ['saved', 'ask key', 'ask key', 'ask members'];
    expect(row(single, { ...single, correct: [2] })).toEqual(asks);
    expect(row(many, { ...many, correct: [0] })).toEqual(asks);
    expect(row(short, typed(short, 'form:0', 'Лион'))).toEqual(asks);
    expect(row(number, typed(number, 'num', '99'))).toEqual(asks);
    expect(row(number, typed(number, 'tol', '0,5'))).toEqual(asks);
    expect(row(number, typed(number, 'unit', 'кг'))).toEqual(asks);
    expect(row(cloze, typed(cloze, 'gap:0', 'голубое'))).toEqual(asks);
  });
  it('points for a part of the answer ask', () => {
    expect(row(many, { ...many, partial: true })).toEqual(['saved', 'ask partial', 'ask partial', 'saved']);
  });
  it('an option added is closed while they write', () => {
    expect(row(single, { ...single, ...options(['знал', 'годовал', 'читал', 'пришёл', 'бежал'], [1]) })).toEqual(['saved', 'closed added', 'saved', 'ask members']);
  });
  it('an option taken away is closed when somebody chose it', () => {
    const less = { ...single, ...options(['знал', 'годовал', 'читал'], [1]) };
    expect(row(single, less)).toEqual(['saved', 'closed removed', 'saved', 'ask members']);
    expect(foresee(single, less, ANSWERED, (at) => (at === 3 ? 2 : 0))).toMatchObject({ status: 'closed', what: 'removed', chosen: 2 });
  });
  it('options in another order follow their answers', () => {
    expect(row(single, { ...single, ...options(['знал', 'читал', 'годовал', 'пришёл'], [2]) })).toEqual(['saved', 'closed moved', 'saved', 'ask members']);
    expect(row(single, { ...single, ...options(['знал', 'годовал', 'пришёл', 'читал'], [1]) })).toEqual(['saved', 'closed moved', 'saved', 'saved']);
  });
  it('items in another order and other pairs are another key', () => {
    expect(row(order, { ...order, ...options(['два', 'раз', 'три'], []) })).toEqual(['saved', 'closed moved', 'ask key', 'ask members']);
    expect(row(match, { ...match, rights: ['карбонат', 'хлорид'] })).toEqual(['saved', 'closed moved', 'ask key', 'ask members']);
  });
  it('the number of items, pairs and gaps is closed once they have answered', () => {
    const closed = ['saved', 'closed count', 'closed count', 'ask members'];
    expect(row(order, { ...order, ...options(['раз', 'два'], []) })).toEqual(closed);
    expect(row(match, { ...match, extras: ['нитрат', 'сульфат'] })).toEqual(closed);
    expect(row(cloze, { ...cloze, stem: 'Небо ___, трава ___, снег ___', gaps: ['синее', 'зелёная', 'белый'] })).toEqual(closed);
  });
  it('the kind is closed once they have answered', () => {
    expect(row(single, turnKind(single, 'short'))).toEqual(['saved', 'closed kind', 'closed kind', 'ask members']);
    expect(row(single, turnKind(single, 'multiple'))).toEqual(['saved', 'closed kind', 'closed kind', 'ask members']);
  });
  it('says about those who learn it together with the rest', () => {
    expect(foresee(single, { ...single, correct: [2] }, who({ answered: 12, members: 4 }))).toMatchObject({ what: 'key', members: 4 });
    expect(foresee(many, { ...many, partial: true }, who({ answered: 12, members: 4 }))).toMatchObject({ what: 'partial', members: 0 });
  });
  it('sees no change in empty lines and in the memory of another kind', () => {
    const back = turnKind(turnKind(single, 'short'), 'single');
    expect(says(single, { ...back, options: [...back.options, { text: '', pictures: [] }] }, WRITING)).toBe('saved');
  });
});

describe('where the lines went', () => {
  it('knows them by their words, then by what is left over', () => {
    expect(linesMap(['Co', 'CO'], ['CO', 'Co'])).toEqual([1, 0]);
    expect(linesMap(['Да', 'Нет'], ['да', 'нет'])).toEqual([0, 1]);
    expect(linesMap(['а', 'б', 'в'], ['а', 'ббб', 'в'])).toEqual([0, 1, 2]);
    expect(linesMap(['а', 'б', 'в'], ['а', 'в'])).toEqual([0, null, 1]);
    expect(linesMap(['а', 'а'], ['а', 'а'])).toEqual([0, 1]);
  });
  it('gives up when one is gone and another written anew', () => {
    expect(linesMap(['а', 'б', 'в'], ['а', 'ггг'])).toBeNull();
    expect(changeOf(single, { ...single, ...options(['знал', 'годовал', 'совсем другое'], [1]) }).shape).toBe('count');
  });
});

describe('a line that is only a picture (server.md §2)', () => {
  const none = [null, null, null];
  it('is known by the picture, and by its words before it', () => {
    expect(linesMap(none, none, ['a', 'b', 'c'], ['c', 'b', 'a'])).toEqual([2, 1, 0]);
    expect(linesMap(none, [null, null], ['a', 'b', 'c'], ['b', 'c'])).toEqual([null, 0, 1]);
    expect(linesMap(['см', 'см', 'см'], ['см', 'см', 'см'], ['a', 'b', 'c'], ['c', 'b', 'a'])).toEqual([2, 1, 0]);
    expect(linesMap(['вход', 'выход'], ['вход', 'выход'], ['a', 'b'], ['b', 'a'])).toEqual([0, 1]);
    expect(linesMap([null, null, 'х'], ['х', null, 'у'], ['a', 'b', null], [null, 'a', 'b'])).toEqual([1, 2, 0]);
    expect(linesMap([null, null], [null, null], ['a', 'b'], ['b', 'd'])).toEqual([1, 0]);
  });
  it('takes its answer with it: pictures in another order are «moved», one taken away is «removed»', () => {
    const picture = (path: string) => ({ text: '', pictures: [path] });
    const maps = { ...single, options: ['a', 'b', 'c'].map(picture), correct: [0] };
    expect(says(maps, { ...maps, options: ['b', 'a', 'c'].map(picture) }, WRITING)).toBe('closed moved');
    expect(says(maps, { ...maps, options: ['b', 'a', 'c'].map(picture) }, ANSWERED)).toBe('ask key');
    expect(says(maps, { ...maps, options: ['a', 'b'].map(picture) }, ANSWERED, (at) => (at === 2 ? 3 : 0))).toBe('closed removed');
    expect(says(maps, { ...maps, options: ['a', 'b', 'd'].map(picture) }, ANSWERED)).toBe('saved');
  });
});

describe('«Вернуть прежний ответ»', () => {
  it('puts back the answer and keeps the words written since', () => {
    const now = typed({ ...single, correct: [2], stem: 'Где слитно?' }, 'opt:0', 'узнал');
    expect(putBack(now, single, 'key')).toEqual({ ...now, correct: [1], partial: false });
    expect(putBack({ ...short, stem: 'Какая столица?', forms: 'Лион' }, short, 'key')).toMatchObject({ stem: 'Какая столица?', forms: 'Париж' });
    expect(putBack({ ...number, numbers: '1', unit: 'кг' }, number, 'key')).toMatchObject({ numbers: '98', unit: 'г' });
  });
  it('finds the right option where its line stands now, over an empty one', () => {
    const now = { ...single, ...options(['', 'читал', 'знал', 'годовал', 'пришёл'], [1]) };
    expect(putBack(now, single, 'key').correct).toEqual([3]);
  });
  it('puts items and pairs back in their order with their new words', () => {
    const now = { ...order, ...options(['два', 'один', 'три'], []) };
    expect(putBack(now, order, 'key').options.map((option) => option.text)).toEqual(['один', 'два', 'три']);
    const pairs = putBack({ ...match, rights: ['карбонат', 'хлорид'] }, match, 'key');
    expect([pairs.rights, pairs.extras]).toEqual([['хлорид', 'карбонат'], ['нитрат']]);
  });
  it('takes back only the points for a part, or the whole make of the question', () => {
    const now = { ...many, partial: true, stem: 'Какие щёлочи?' };
    expect(putBack(now, many, 'partial')).toEqual({ ...now, partial: false });
    expect(putBack({ ...many, correct: [2], stem: 'Какие щёлочи?' }, many, 'members')).toMatchObject({ correct: [0, 1], stem: 'Какие щёлочи?' });
  });
});

describe('a closed change taken back', () => {
  it('returns the make of the row under the words written since', () => {
    const short2 = turnKind({ ...single, stem: 'Где слитно?' }, 'short');
    const back = putBackShape(short2, single);
    expect(back).toMatchObject({ stem: 'Где слитно?', options: single.options, correct: [1], short: false });
    expect(says(single, back, WRITING)).toBe('saved');
  });
  it('returns the text of a cloze when its gaps were taken with it', () => {
    expect(putBackShape({ ...cloze, stem: 'Небо синее, трава ___', gaps: ['зелёная'] }, cloze)).toMatchObject({ stem: cloze.stem, gaps: cloze.gaps });
    expect(putBackShape({ ...cloze, stem: 'Небо ___, а трава ___' }, cloze).stem).toBe('Небо ___, а трава ___');
  });
});
