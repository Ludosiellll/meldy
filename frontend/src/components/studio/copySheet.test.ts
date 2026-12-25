import { describe, expect, it } from 'vitest';
import { NOBODY, type SheetHold } from '../../types/sheet';
import { sheetDraft } from '../../lib/studio/sheetModel';
import { EVERY_KIND } from '../containers/testkit/kinds';
import { NBSP } from '../containers/copyImport';
import { count, keyLine, KIND_ORDER, lackAct, lackWords, numberLine, PART_ORDER, RULE, ruleWords, saveWords, sheetWords, tie, waitWords } from './copySheet';
import { question } from './testkit/examples';

/** As it reads: the no-break spaces are looked at apart. */
const plain = (text: string) => text.split(NBSP).join(' ');
type Held = Exclude<SheetHold, { status: 'changed' }>;
const ask = (what: Extract<Held, { status: 'ask' }>['what'], some: Partial<Held>): Held => ({ ...NOBODY, ...some, status: 'ask', what }) as Held;
const closed = (what: Extract<Held, { status: 'closed' }>['what'], some: Partial<Extract<Held, { status: 'closed' }>>): Held => ({ ...NOBODY, chosen: 0, ...some, status: 'closed', what }) as Held;
const said = (hold: Held, kind: Parameters<typeof ruleWords>[1] = 'single', exam = false) => plain(ruleWords(hold, kind, 3, exam).text);
const buttons = (hold: Held) => { const { yes, no, copy } = ruleWords(hold, 'order', 3, false); return [yes, no, copy].filter(Boolean); };

describe('the words of the rule (DESIGN §8.4)', () => {
  it('a new right answer, after 12 have answered', () => {
    expect(said(ask('key', { answered: 12 }))).toBe('На вопрос уже ответили 12 учеников. С новым верным ответом их баллы изменятся.');
    expect(buttons(ask('key', { answered: 12 }))).toEqual(['Поменять и пересчитать', 'Вернуть прежний ответ']);
  });
  it('…while 3 write', () => {
    expect(said(ask('key', { writing: 3 }))).toBe('Сейчас тест пишут 3 ученика. Их проверим по новому ответу.');
    expect(buttons(ask('key', { writing: 3 }))).toEqual(['Поменять', 'Вернуть прежний ответ']);
  });
  it('…with both, and with those who learn it', () => {
    expect(said(ask('key', { answered: 12, writing: 3 }))).toBe('На вопрос уже ответили 12 учеников, ещё 3 пишут. Всех проверим по новому ответу.');
    expect(said(ask('key', { answered: 12, writing: 1, members: 4 }))).toBe('На вопрос уже ответили 12 учеников, ещё 1 пишет. Всех проверим по новому ответу. Этот вопрос учат 4 человека, у них он начнётся заново.');
  });
  it('points for a part of the answer', () => {
    expect(said(ask('partial', { answered: 12 }))).toBe('На вопрос уже ответили 12 учеников. Если поменять баллы за часть ответа, их результаты изменятся.');
    expect(said(ask('partial', { writing: 3 }))).toBe('Сейчас тест пишут 3 ученика. Если поменять баллы за часть ответа, их результаты изменятся.');
    expect(buttons(ask('partial', { writing: 3 }))).toEqual(['Поменять и пересчитать', 'Вернуть как было']);
  });
  it('those who learn it day by day', () => {
    expect(said(ask('members', { members: 4 }))).toBe('Этот вопрос учат 4 человека. После правки он начнётся у них заново.');
    expect(said(ask('members', { members: 5 }))).toBe('Этот вопрос учат 5 человек. После правки он начнётся у них заново.');
    expect(buttons(ask('members', { members: 4 }))).toEqual(['Поменять', 'Вернуть как было']);
  });
  it('a deletion says what will be lost', () => {
    expect(said(ask('delete', { shown: 12, answered: 12, members: 4 }))).toBe('Удалить вопрос 3? На него ответили 12 учеников. Их ответы пропадут, баллы пересчитаются. Кнопка «Вернуть» возвратит вопрос, но не ответы.');
    expect(said(ask('delete', { members: 4 }))).toBe('Удалить вопрос 3? Его учат 4 человека, их отметки по нему пропадут.');
    expect(said(ask('delete', { shown: 12 }))).toBe('Удалить вопрос 3? Он был в работах, которые сдали 12 учеников. Их баллы пересчитаются.');
    expect(buttons(ask('delete', { answered: 1 }))).toEqual(['Удалить', 'Оставить']);
  });
  it('closed while they write', () => {
    const now = { writing: 3, answered: 9 };
    expect(said(closed('kind', now))).toBe('Сейчас тест пишут 3 ученика. Вид вопроса можно поменять, когда они закончат.');
    expect(said(closed('added', now))).toBe('Сейчас тест пишут 3 ученика. Добавлять и убирать варианты можно, когда они закончат.');
    expect(said(closed('removed', { ...now, chosen: 2 }))).toBe('Сейчас тест пишут 3 ученика. Добавлять и убирать варианты можно, когда они закончат.');
    expect(said(closed('count', now), 'match')).toBe('Сейчас тест пишут 3 ученика. Добавлять и убирать пары можно, когда они закончат.');
    expect(said(closed('moved', now), 'order')).toBe('Сейчас тест пишут 3 ученика. Переставлять пункты можно, когда они закончат.');
    expect(said(closed('delete', now))).toBe('Сейчас тест пишут 3 ученика. Удалить вопрос можно, когда они закончат.');
    expect(buttons(closed('kind', now))).toEqual([]);
  });
  it('closed because they have answered', () => {
    expect(said(closed('kind', { answered: 12 }))).toBe('На вопрос уже ответили 12 учеников, поэтому вид не поменять. Можно сделать копию и поменять её.');
    expect(said(closed('count', { answered: 12 }), 'order')).toBe('На вопрос уже ответили 12 учеников. Пункты можно исправить, но не добавить и не убрать.');
    expect(said(closed('count', { answered: 12 }), 'cloze')).toBe('На вопрос уже ответили 12 учеников. Пропуски можно исправить, но не добавить и не убрать.');
    expect(said(closed('removed', { answered: 12, chosen: 3 }))).toBe('Этот вариант выбрали 3 ученика. Его можно исправить, но не убрать.');
    expect([closed('kind', { answered: 12 }), closed('removed', { answered: 12, chosen: 3 })].map(buttons)).toEqual([[true], []]);
  });

  it('speaks of exactly one person as one, and of 21 as many', () => {
    expect(said(ask('key', { answered: 1 }))).toBe('На вопрос уже ответил 1 ученик. С новым верным ответом его баллы изменятся.');
    expect(said(ask('key', { answered: 2 }))).toBe('На вопрос уже ответили 2 ученика. С новым верным ответом их баллы изменятся.');
    expect(said(ask('key', { answered: 21 }))).toBe('На вопрос уже ответил 21 ученик. С новым верным ответом их баллы изменятся.');
    expect(said(ask('key', { writing: 1 }))).toBe('Сейчас тест пишет 1 ученик. Его проверим по новому ответу.');
    expect(said(ask('partial', { answered: 1 }))).toContain('его результат изменится');
    expect(said(ask('members', { members: 1 }))).toBe('Этот вопрос учит 1 человек. После правки он начнётся у него заново.');
    expect(said(ask('delete', { answered: 1 }))).toContain('На него ответил 1 ученик. Его ответ пропадёт, баллы пересчитаются.');
    expect(said(ask('delete', { members: 1 }))).toContain('Его учит 1 человек, его отметки по нему пропадут.');
    expect(said(ask('delete', { shown: 1 }))).toContain('которые сдал 1 ученик. Его баллы пересчитаются.');
    expect(said(closed('kind', { writing: 1 }))).toBe('Сейчас тест пишет 1 ученик. Вид вопроса можно поменять, когда он закончит.');
    expect(said(closed('kind', { writing: 21 }))).toBe('Сейчас тест пишет 21 ученик. Вид вопроса можно поменять, когда они закончат.');
    expect(said(closed('removed', { chosen: 1 }))).toBe('Этот вариант выбрал 1 ученик. Его можно исправить, но не убрать.');
  });
  it('speaks of an exam and its participants', () => {
    expect(said(ask('key', { writing: 3 }), 'single', true)).toBe('Сейчас экзамен пишут 3 участника. Их проверим по новому ответу.');
    expect(said(closed('count', { answered: 5 }), 'order', true)).toBe('На вопрос уже ответили 5 участников. Пункты можно исправить, но не добавить и не убрать.');
    expect(said(ask('members', { members: 2 }), 'single', true)).toBe('Этот вопрос учат 2 человека. После правки он начнётся у них заново.');
  });
});

describe('the line under the name', () => {
  it('says what is true', () => {
    expect([saveWords({ kind: 'empty' }), saveWords({ kind: 'saving' }), saveWords({ kind: 'saved', at: null })]).toEqual(['Пока пустой', 'Сохраняем…', 'Сохранено']);
    expect(plain(saveWords({ kind: 'saved', at: '14:32' }))).toBe('Сохранено в 14:32');
    expect(plain(saveWords({ kind: 'offline' }))).toBe('Нет связи. Правки пока в этом браузере');
    expect(plain(saveWords({ kind: 'waits', id: 'a', n: 2, what: 'key' }))).toBe('Вопрос 2: поменять верный ответ?');
    expect(plain(saveWords({ kind: 'waits', id: 'a', n: 2, what: 'partial' }))).toBe('Вопрос 2: поменять баллы за часть ответа?');
    expect(plain(saveWords({ kind: 'waits', id: 'a', n: 2, what: 'members' }))).toBe('Вопрос 2: начать вопрос заново?');
    expect(plain(waitWords('key'))).toBe('Поменять верный ответ?');
  });
});

describe('what is missing', () => {
  it('beside the question, and as a request with its number', () => {
    expect(plain(lackWords('answer', false))).toBe('Нет верного ответа');
    expect(plain(lackWords('gap:0', false))).toBe('Нет ответа в пропуске 1');
    expect(plain(lackAct('statement', 1, 'truefalse', false))).toBe('Напишите утверждение в вопросе 1.');
    expect(plain(lackAct('answer', 3, 'single', false))).toBe('Отметьте верный ответ в вопросе 3.');
    expect(plain(lackAct('answer', 3, 'short', false))).toBe('Напишите верный ответ в вопросе 3.');
    expect(plain(lackAct('options', 2, 'single', false))).toBe('Напишите хотя бы два варианта в вопросе 2.');
    expect(plain(lackAct('gap:1', 2, 'cloze', false))).toBe('Впишите слова в пропуски в вопросе 2.');
  });
  it('has words for a limit of the server, in the words of an exam too', () => {
    expect(plain(lackWords('refused:option_long', false))).toBe('Вариант длиннее 600 знаков');
    expect(plain(lackWords('refused:pairs_same', false))).toBe('Два одинаковых ответа: ученик не поймёт, какой выбрать');
    expect(plain(lackWords('refused:pairs_same', true))).toContain('участник не поймёт');
    expect(plain(lackAct('refused:option_long', 2, 'single', false))).toBe('Вопрос 2: вариант длиннее 600 знаков.');
  });
});

describe('an answer in one line', () => {
  it('of every kind', () => {
    expect(KIND_ORDER.map((kind) => plain(keyLine(sheetDraft(EVERY_KIND[kind]))))).toEqual([
      'Б', 'А, В', 'Верно', 'Париж или Paris', '9,8; 10 ± 0,1 м/с²', 'Раз → Два → Три', 'Франция — Париж; Италия — Рим', 'Париж; Рим', 'По лекции',
    ]);
    expect(keyLine(question('essay', 'Почему?'))).toBe('Проверяете вы');
  });
  it('a number with its edges, or how to write one', () => {
    expect(plain(numberLine(question('number', 'Масса?', { numbers: '98', tolerance: '0,1', unit: 'г/моль' })))).toBe('Засчитаем от 97,9 до 98,1 г/моль');
    expect(plain(numberLine(question('number', 'Масса?', { numbers: 'много' })))).toBe('Напишите число, например 9,8');
    expect(numberLine(question('number', 'Масса?', { numbers: '98' }))).toBe('');
    expect(numberLine(question('number', 'Масса?'))).toBe('');
  });
});

describe('the words of the screens', () => {
  const T = sheetWords(false);
  const E = sheetWords(true);
  it('count people, questions and points', () => {
    expect(plain(T.head.writing(3))).toBe('Сейчас тест пишут 3 ученика. Слова можно править. Вид вопроса и число вариантов поменяете, когда они закончат.');
    expect(plain(T.head.writing(1))).toBe('Сейчас тест пишет 1 ученик. Слова можно править. Вид вопроса и число вариантов поменяете, когда он закончит.');
    expect([1, 2, 5, 21].map((n) => plain(T.foot.points(n)))).toEqual(['1 балл', '2 балла', '5 баллов', '21 балл']);
    expect(plain(T.check.sum(8, 13))).toBe('8 вопросов, 13 баллов');
    expect(plain(T.check.unseen(8))).toBe('Ученики не увидят 8 вопросов:');
    expect([1, 3].map((n) => plain(T.paste.skipped(n)))).toEqual(['Не добавим 1 строку, это не вопросы', 'Не добавим 3 строки, это не вопросы']);
    expect([1, 3, 20].map((n) => plain(T.question.left20(n)))).toEqual(['Остался 1 знак', 'Осталось 3 знака', 'Осталось 20 знаков']);
    expect(plain(count(2100, 'вопрос', 'вопроса', 'вопросов'))).toBe('2 100 вопросов');
  });
  it('say what was added and what was taken away', () => {
    expect(plain(T.toast.added(6, 2, ['Вариант 1']))).toBe('Добавлено: 6 вопросов, без верного ответа 2, не добавили «Вариант 1»');
    expect(plain(T.toast.added(1, 0, []))).toBe('Добавлено: 1 вопрос');
    expect([T.toast.removed(1, false), T.toast.removed(1, true)].map(plain)).toEqual(['Вопрос 1 удалён', 'Вопрос 1 удалён вместе с ответами']);
    expect(plain(T.toast.partRemoved('heading'))).toBe('Удалено: заголовок');
  });
  it('say what «Править текстом» will do', () => {
    expect(plain(T.text.removes([3], 12))).toBe('Удалится 1 вопрос: 3. На него ответили 12 учеников, эти ответы пропадут, баллы пересчитаются.');
    expect(plain(T.text.removes([3, 5], 1))).toBe('Удалятся 2 вопроса: 3, 5. На них ответил 1 ученик, этот ответ пропадёт, баллы пересчитаются.');
    expect(plain(T.text.removes([3], 0))).toBe('Удалится 1 вопрос: 3.');
    expect(plain(T.text.asks([1]))).toBe('Новый верный ответ в вопросе 1 подтвердите на листе.');
    expect(plain(T.text.oddNote('Конец работы'))).toBe('Не похоже на вопрос: «Конец работы». Останется на листе обычным текстом.');
    expect(plain(T.text.oddNote('Конец работы', 2))).toContain('«Конец работы» и ещё 2 строки.');
  });
  it('are those of an exam in an exam', () => {
    expect([E.bar.name, E.bar.untitled, E.bar.back, E.bar.send, E.look.parts.page, E.look.parts.after, E.text.title, E.check.title].map(plain))
      .toEqual(['Название экзамена', 'Новый экзамен', 'К экзаменам', 'Отправить участникам', 'Страница экзамена', 'После экзамена', 'Весь экзамен текстом', 'Проверить экзамен']);
    expect(plain(E.view.title)).toBe('Так экзамен видит участник');
  });

  /** Every string of a table; a function is asked with a number, a name and a list. */
  const all = (words: unknown): string[] => {
    if (typeof words === 'string') return [words];
    if (typeof words === 'function') {
      const call = words as (...given: unknown[]) => unknown;
      return [[2, 5, []], ['heading', 5, []], [[1, 2], 5, []]].flatMap((given) => { try { return all(call(...given)); } catch { return []; } });
    }
    return words && typeof words === 'object' ? Object.values(words).flatMap(all) : [];
  };
  it('never speak of the studio, the canvas or a block, and keep the two kinds of people apart', () => {
    const [test, exam] = [T, E].map((table) => [...all(table), ...all(RULE)].map(plain));
    expect(test.length).toBeGreaterThan(280);
    for (const words of [...test, ...exam]) expect(words).not.toMatch(/студи|холст|блок|undefined|NaN/i);
    for (const words of test) expect(words).not.toMatch(/участник|экзамен/i);
    // «входной тест» is the name of a ready example, whoever takes it
    for (const words of exam.filter((line) => line !== plain(E.start.exampleNote))) expect(words).not.toMatch(/ученик|(^|[^а-яё])тест/i);
  });
  it('do not repeat: the parts offered are parts of the page', () => {
    expect(PART_ORDER).not.toContain('cover');
    expect(new Set(PART_ORDER).size).toBe(7);
  });
});

describe('a short word stays with the next one', () => {
  it('one or several in a row, not a part of a word', () => {
    expect(tie('С новым верным ответом')).toBe(`С${NBSP}новым верным ответом`);
    expect(tie('и в тексте, не у всех')).toBe(`и${NBSP}в${NBSP}тексте, не${NBSP}у${NBSP}всех`);
    expect(tie('верно 58 %')).toBe(`верно 58${NBSP}%`);
    expect(tie('Название для учеников')).toBe('Название для учеников');
  });
});
