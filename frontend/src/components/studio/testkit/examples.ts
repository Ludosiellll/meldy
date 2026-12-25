/**
 * The tests of the clickable mock (konstr/mock/data.js) as examples for the fake: real school questions, so that a
 * screen is looked at with real words. The big one is arithmetic made by a rule: every right answer in it is right.
 */
import { blankDraft, joinForms } from '../../../lib/studio/sheetModel';
import { emptyDoc, newBlock } from '../../../lib/studio/doc';
import type { SheetDraft } from '../../../types/sheet';
import type { DocBlock, TestDoc } from '../../../types/testDoc';
import { newRef } from '../../../types/sheet';
import type { QuestionType } from '../copyStudio';
import type { FakePeople, SheetExample } from './fakeSheet';

const option = (text: string) => ({ text, pictures: [] });
interface Words {
  options?: string[];
  correct?: number[];
  forms?: string[];
  numbers?: string;
  tolerance?: string;
  unit?: string;
  items?: string[];
  pairs?: Array<[left: string, right: string]>;
  extras?: string[];
  gaps?: string[];
  why?: string;
  picture?: string;
}
/** A question of a kind with its words; what is not given stays empty, so a half-written one is made the same way. */
export function question(kind: QuestionType, stem: string, words: Words = {}): SheetDraft {
  const { options, items, pairs, forms } = words;
  const blank = blankDraft(kind);
  return {
    ...blank,
    stem,
    explanation: words.why ?? '',
    stemPictures: words.picture ? [words.picture] : [],
    options: (options ?? items ?? pairs?.map(([left]) => left))?.map(option) ?? blank.options,
    correct: words.correct ?? [],
    forms: forms ? joinForms(forms) : '',
    ...(kind === 'number' ? { numbers: words.numbers ?? '', tolerance: words.tolerance ?? '', unit: words.unit ?? '' } : {}),
    ...(kind === 'match' ? { rights: pairs?.map(([, right]) => right) ?? blank.rights, extras: words.extras ?? [] } : {}),
    ...(kind === 'cloze' ? { gaps: words.gaps ?? [] } : {}),
  };
}

type Part = SheetDraft | Exclude<DocBlock, { type: 'question' }>;
interface More {
  points?: number[];
  people?: Array<Partial<FakePeople>>;
  percents?: number[];
  exam?: boolean;
  listName?: string;
  writing?: number;
  sub?: string;
  doc?: Partial<TestDoc>;
}
/** A test of these questions and parts, its blocks named q1, q2… and p1, p2…, so that a test can speak of them. */
export function example(title: string, parts: readonly Part[], { points = [], people = [], percents = [], sub = '', doc, ...rest }: More = {}): SheetExample {
  const drafts = new Map<string, SheetDraft>();
  let others = 0;
  const blocks = parts.map((part): DocBlock => {
    if ('type' in part) return { ...part, id: `p${(others += 1)}` };
    const id = `q${drafts.size + 1}`;
    drafts.set(id, part);
    return { ...newBlock('question', newRef(id)), id, points: points[drafts.size - 1] ?? 1 };
  });
  const cover: DocBlock[] = sub ? [{ ...newBlock('cover'), id: 'cover', title, subtitle: sub }] : [];
  const byQuestion = <T,>(list: readonly T[]) => new Map(list.map((value, at) => [`q${at + 1}`, value]));
  return { ...rest, drafts, doc: { ...emptyDoc(title), title, blocks: [...cover, ...blocks], ...doc }, people: byQuestion(people), percents: byQuestion(percents) };
}

const heading = (text: string): Part => ({ ...newBlock('heading'), text, size: 'm' });
/** The scale of pH with a mark at three: the picture of a question. */
const PH_SCALE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="150" viewBox="0 0 720 150"><rect width="720" height="150" fill="#fff"/><g font-family="Arial, sans-serif" font-size="17" fill="#0b121c" text-anchor="middle"><path d="M50 84H670" stroke="#0b121c" stroke-width="2"/>${Array.from({ length: 15 }, (_, at) => `<path d="M${50 + (at * 620) / 14} 76v16" stroke="#0b121c" stroke-width="2"/><text x="${50 + (at * 620) / 14}" y="116">${at}</text>`).join('')}<path d="M${50 + (3 * 620) / 14} 70l-11-20h22z" fill="#b3261e"/><text x="24" y="90" font-weight="bold">pH</text></g></svg>`)}`;

const CHEMISTRY: readonly SheetDraft[] = [
  question('single', 'Какая кислота содержится в желудочном соке?', { options: ['Серная', 'Соляная', 'Азотная', 'Фосфорная'], correct: [1], why: 'Соляная кислота помогает переваривать белки.' }),
  question('multiple', 'Какие из этих веществ относятся к щелочам?', { options: ['NaOH', 'KOH', 'Cu(OH)₂', 'Fe(OH)₃'], correct: [0, 1] }),
  question('truefalse', 'Красная отметка на шкале показывает кислую среду.', { picture: PH_SCALE, correct: [0] }),
  question('short', 'Как называется реакция между кислотой и основанием?', { forms: ['нейтрализация', 'реакция нейтрализации'] }),
  question('number', 'Чему равна молярная масса серной кислоты H₂SO₄?', { numbers: '98', tolerance: '0,1', unit: 'г/моль' }),
  question('order', 'Расставьте вещества так, чтобы получилась цепочка превращений серы.', { items: ['S', 'SO₂', 'SO₃', 'H₂SO₄'] }),
  question('match', 'Найдите название каждой соли.', { pairs: [['NaCl', 'хлорид натрия'], ['CaCO₃', 'карбонат кальция'], ['CuSO₄', 'сульфат меди(II)']], extras: ['нитрат калия'] }),
  question('cloze', 'В кислоте лакмус становится ___, а в щёлочи ___.', { gaps: ['красным', 'синим'] }),
  question('essay', 'Почему раствор соды на ощупь мылкий?', { why: 'Раствор щелочной, он частично растворяет жир на коже.' }),
  question('single', 'Какой газ выделяется, когда цинк реагирует с соляной кислотой?', { options: ['Кислород', 'Водород', 'Хлор', 'Азот'], correct: [1] }),
];
const POINTS = [1, 2, 1, 1, 1, 2, 3, 2, 3, 1];
const chemistry = (n: number) => example('Кислоты и основания, 9 Б', [...CHEMISTRY.slice(0, 3), heading('Часть 2. Запишите ответ'), ...CHEMISTRY.slice(3, n)], { points: POINTS, sub: 'Химия, проверка после темы' });

const answered = (counts: readonly number[], picked: readonly number[][] = [], more: Partial<FakePeople> = {}) => counts.map((n, at) => ({ ...more, shown: Math.max(...counts), answered: n, picked: picked[at] ?? [] }));

/** Four parts of 240 questions, an exam by subjects; two questions of each part have no right answer yet. */
function arithmetic(): SheetExample {
  const sums: Array<[title: string, make: (at: number) => [stem: string, right: number, wrong: number[]]]> = [
    ['Сложение', (at) => { const [a, b] = [118 + at * 3, 47 + ((at * 7) % 90)]; return [`Сколько будет ${a} + ${b}?`, a + b, [a + b - 10, a + b + 1, a + b + 10]]; }],
    ['Вычитание', (at) => { const [a, b] = [520 + at * 2, 63 + ((at * 11) % 200)]; return [`Сколько будет ${a} − ${b}?`, a - b, [a - b - 10, a - b + 2, a - b + 10]]; }],
    ['Умножение', (at) => { const [a, b] = [12 + (at % 60), 3 + Math.floor(at / 60) * 2]; return [`Сколько будет ${a} · ${b}?`, a * b, [a * b - b, a * b + b, a * b + 10]]; }],
    ['Деление', (at) => { const [a, b] = [12 + (at % 60), 4 + Math.floor(at / 60) * 2]; return [`Сколько будет ${a * b} : ${b}?`, a, [a - 1, a + 1, a + 10]]; }],
  ];
  const parts = sums.flatMap(([title, make]): Part[] => [
    { ...newBlock('page'), title },
    ...Array.from({ length: 240 }, (_, at) => {
      const [stem, right, wrong] = make(at);
      const options = wrong.map(String);
      options.splice(at % 4, 0, String(right));
      return question('single', stem, { options, correct: at === 17 || at === 101 ? [] : [at % 4] });
    }),
  ]);
  return example('Арифметика, 960 заданий', parts, { doc: { layout: 'pages' } });
}

/** By name: the harness opens them by ?test=…, the tests by EXAMPLES.empty(). Made anew each time. */
export const EXAMPLES = {
  empty: () => example('', []),
  /** One question, half-written. */
  begun: () => example('Кислоты', [question('single', 'Какая кислота содержится в желудочном соке?', { options: ['Серная', 'Соляная', '', ''] })]),
  chemistry5: () => chemistry(5),
  chemistry10: () => chemistry(10),
  /** All nine kinds. */
  kinds: () => chemistry(9),
  /** Twelve pupils have answered. Nobody chose the fourth line of question 1 or the second of question 2: those may go. */
  answered: () => example('НЕ с глаголами, 6 А', [
    question('single', 'Где НЕ пишется слитно?', { options: ['(не)знал', '(не)годовал', '(не)читал', '(не)пришёл'], correct: [1] }),
    question('single', 'В каком слове НЕ пишется раздельно?', { options: ['(не)навидеть', '(не)взлюбить', '(не)спешить', '(не)доумевать'], correct: [2], why: 'Остальные глаголы без НЕ не употребляются.' }),
    question('truefalse', 'Глагол «нездоровится» пишется слитно.', { correct: [0] }),
    question('short', 'Какая буква пропущена в слове «ненавид…ть»?', { forms: ['е'] }),
    question('multiple', 'В каких словах НЕ пишется слитно?', { options: ['(не)домогать', '(не)годовать', '(не)бежать', '(не)верить'], correct: [0, 1] }),
  ], { points: [1, 1, 1, 1, 2], people: answered([12, 12, 12, 11, 12], [[1, 10, 1, 0], [3, 0, 7, 2], [], [], [9, 8, 4, 2]]), percents: [83, 58, 92, 75, 41] }),
  /** Three write now, nine have answered, four learn the first question. Its name in the list is another one. */
  writing: () => example('Проценты', [
    question('single', 'Сколько будет 15 % от 200?', { options: ['15', '20', '30', '35'], correct: [2] }),
    question('number', 'Цена выросла с 400 до 500 рублей. На сколько процентов?', { numbers: '25', unit: '%' }),
    question('order', 'Расставьте числа по возрастанию.', { items: ['5 %', '0,1', '1/4', '0,5'] }),
    question('single', 'Какое число равно половине?', { options: ['0,5', '50 %', '1/2', 'Все перечисленные'], correct: [3] }),
    question('short', 'Как называется сотая часть числа?', { forms: ['процент'] }),
    question('truefalse', 'Если цену снизить на 10 %, а потом поднять на 10 %, она станет прежней.', { correct: [1] }),
  ], {
    points: [1, 1, 2], sub: 'Математика, самостоятельная работа', listName: 'Проценты, 7 класс, вторая четверть', writing: 3,
    people: answered([9, 9, 9, 8, 9, 7], [[1, 0, 7, 1], [], [], [2, 1, 1, 5]], { writing: 3 }).map((who, at) => (at === 0 ? { ...who, members: 4 } : who)),
    percents: [78, 61, 55, 62, 90, 43],
  }),
  exam: () => example('Первая помощь, допуск', [
    question('single', 'С чего начинают помощь пострадавшему?', { options: ['С осмотра места', 'С измерения давления', 'С обезболивания'], correct: [0] }),
    question('order', 'Расставьте действия по порядку.', { items: ['Убедиться в своей безопасности', 'Проверить сознание', 'Вызвать скорую'] }),
    question('number', 'Сколько надавливаний на грудную клетку делают подряд перед двумя вдохами у взрослого?', { numbers: '30' }),
  ], { exam: true, sub: 'Ежегодная проверка знаний' }),
  big: arithmetic,
} satisfies Record<string, () => SheetExample>;
export type ExampleName = keyof typeof EXAMPLES;
