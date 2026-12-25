/**
 * Every Russian word of the new constructor: the sheet, its contents, «Оформление», the check, «Править текстом»
 * (konstr/DESIGN.md §6 and §8.4, konstr/server.md §6). «Ученик» and «тест» become «участник» and «экзамен» in an exam:
 * sheetWords(exam) gives the whole set. The words of the server's rule (ruleWords) count people, so they have the forms
 * of one, two, five and twenty-one. «Студия», «Холст» and «Блок» are words of the code: copySheet.test.ts keeps them,
 * and the learner's word in a test, off the screen. The sending has its own file, components/send/copySend.ts.
 */
import type { Lack, SaveLine, SheetDraft, SheetHold } from '../../types/sheet';
import type { AskAbout } from '../../types/itemRule';
import { DOC_MAX_BLOCKS, DOC_PAGE_BLOCKS, type DocBlockType } from '../../types/testDoc';
import { count as plainCount, EDITOR, letter, nb, NBSP, plural } from '../containers/copyImport';
import { draftProblems, type DraftProblem } from '../containers/keys/editorModel';
import { cleanDraft, formList, numberRange, sheetKind } from '../../lib/studio/sheetModel';
import type { QuestionType } from './copyStudio';

// ─────────────────────────────────────────────── typesetting

/** A short word stays with the next one: «С новым», never «С» at the end of a line. A number keeps its word. */
export const tie = (text: string): string =>
  nb(text).replace(/(^|[\s(«])((?:(?:[вксоуияа]|во|ко|со|об|из|на|по|за|до|не|но|от) )+)(?=\S)/gi, (_, before: string, short: string) => before + short.replace(/ /g, NBSP));

/** The same for a whole table of words, and for what its functions will say. */
export function tied<T>(words: T): T {
  if (typeof words === 'string') return tie(words) as T;
  if (typeof words === 'function') return ((...given: unknown[]) => tied((words as unknown as (...given: unknown[]) => unknown)(...given))) as T;
  if (words === null || typeof words !== 'object') return words;
  if (Array.isArray(words)) return words.map(tied) as T;
  return Object.fromEntries(Object.entries(words).map(([key, value]) => [key, tied(value)])) as T;
}

/** «2 100 вопросов»: thousands apart, the number and its word together. */
export const count = (n: number, one: string, few: string, many: string): string =>
  plainCount(n, one, few, many).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
const questions = (n: number) => count(n, 'вопрос', 'вопроса', 'вопросов');
const points = (n: number) => count(n, 'балл', 'балла', 'баллов');
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// ─────────────────────────────────────────────── the kinds and the parts

/** The names of the kinds and what a pupil does: the menus of kinds. */
export const KIND_WORDS: Record<QuestionType, { name: string; does: string }> = tied({
  single: { name: 'Один ответ', does: 'Выбрать один вариант' },
  multiple: { name: 'Несколько ответов', does: 'Отметить все верные' },
  truefalse: { name: 'Верно / неверно', does: 'Согласиться или нет' },
  short: { name: 'Короткий ответ', does: 'Вписать слово' },
  number: { name: 'Число', does: 'Вписать число' },
  order: { name: 'Порядок', does: 'Расставить по порядку' },
  match: { name: 'Соответствие', does: 'Найти пары' },
  cloze: { name: 'Пропуски в тексте', does: 'Вписать слова в текст' },
  essay: { name: 'Развёрнутый ответ', does: 'Написать своими словами' },
});
/** In the order of the menus. */
export const KIND_ORDER = Object.keys(KIND_WORDS) as QuestionType[];
/** The four of an empty test. */
export const START_KINDS = ['single', 'multiple', 'truefalse', 'short'] as const satisfies readonly QuestionType[];

export const PART_WORDS: Record<Exclude<DocBlockType, 'question'>, string> = {
  cover: 'Обложка', heading: 'Заголовок', text: 'Текст', image: 'Картинка', video: 'Видео', note: 'Заметка', divider: 'Разделитель', page: 'Новая страница',
};
/** What «Текст или картинка» offers. */
export const PART_ORDER = ['heading', 'text', 'image', 'video', 'note', 'divider', 'page'] as const satisfies ReadonlyArray<keyof typeof PART_WORDS>;

// ─────────────────────────────────────────────── the rule for a question people have met (§8.4)

interface Said {
  test: string;
  /** «3 ученика», «21 ученик». */
  people: (n: number) => string;
}
const SAID: Record<'test' | 'exam', Said> = {
  test: { test: 'тест', people: (n) => count(n, 'ученик', 'ученика', 'учеников') },
  exam: { test: 'экзамен', people: (n) => count(n, 'участник', 'участника', 'участников') },
};
const said = (exam: boolean) => SAID[exam ? 'exam' : 'test'];
/** «ответил 21 ученик», «ответили 12 учеников». */
const verb = (n: number, one: string, many: string) => plural(n, one, many, many);
/** Exactly one person is «его»; 21 are still «их». */
const lone = (n: number, one: string, many: string) => (n === 1 ? one : many);
const answeredBy = (who: Said, n: number) => `На вопрос уже ${verb(n, 'ответил', 'ответили')} ${who.people(n)}`;
const writtenBy = (who: Said, n: number) => `Сейчас ${who.test} ${verb(n, 'пишет', 'пишут')} ${who.people(n)}.`;
const whenDone = (n: number) => lone(n, 'когда он закончит', 'когда они закончат');
/** Those who learn the questions day by day are «человек»: they are not the ones who write by a link. */
const learnt = (n: number) => `${verb(n, 'учит', 'учат')} ${count(n, 'человек', 'человека', 'человек')}`;
const LINES: Partial<Record<QuestionType, string>> = { order: 'пункты', match: 'пары', cloze: 'пропуски' };

export interface RuleWords {
  text: string;
  /** The two answers of an ask; without them the box has «Понятно». */
  yes?: string;
  no?: string;
  /** «Сделать копию» beside «Понятно». */
  copy?: boolean;
}

/** What a hold says. `kind`: of the question as it stands in the row; `n`: its number. */
export function ruleWords(hold: Exclude<SheetHold, { status: 'changed' }>, kind: QuestionType, n: number, exam: boolean): RuleWords {
  const who = said(exam);
  const lines = LINES[kind] ?? 'варианты';
  const { answered, writing, members, shown } = hold;
  const say = (text: string, more: Omit<RuleWords, 'text'> = {}): RuleWords => ({ text: tie(text), ...more });
  if (hold.status === 'ask') {
    const again = members ? ` Этот вопрос ${learnt(members)}, у ${lone(members, 'него', 'них')} он начнётся заново.` : '';
    switch (hold.what) {
      case 'delete': {
        const lost = answered ? `На него ${verb(answered, 'ответил', 'ответили')} ${who.people(answered)}. ${lone(answered, 'Его ответ пропадёт', 'Их ответы пропадут')}, баллы пересчитаются. Кнопка «Вернуть» возвратит вопрос, но не ответы.`
          : shown ? `Он был в работах, которые ${verb(shown, 'сдал', 'сдали')} ${who.people(shown)}. ${lone(shown, 'Его', 'Их')} баллы пересчитаются.`
          : `Его ${learnt(members)}, ${lone(members, 'его', 'их')} отметки по нему пропадут.`;
        return say(`Удалить вопрос ${n}? ${lost}`, { yes: 'Удалить', no: 'Оставить' });
      }
      case 'members':
        return say(`Этот вопрос ${learnt(members)}. После правки он начнётся у ${lone(members, 'него', 'них')} заново.`, { yes: 'Поменять', no: 'Вернуть как было' });
      case 'partial':
        return say(`${answered ? `${answeredBy(who, answered)}.` : writtenBy(who, writing)} Если поменять баллы за часть ответа, ${lone(answered || writing, 'его результат изменится', 'их результаты изменятся')}.${again}`, { yes: 'Поменять и пересчитать', no: 'Вернуть как было' });
      case 'key':
        if (answered && writing) return say(`${answeredBy(who, answered)}, ещё ${writing} ${verb(writing, 'пишет', 'пишут')}. Всех проверим по новому ответу.${again}`, { yes: 'Поменять и пересчитать', no: 'Вернуть прежний ответ' });
        if (writing) return say(`${writtenBy(who, writing)} ${lone(writing, 'Его', 'Их')} проверим по новому ответу.${again}`, { yes: 'Поменять', no: 'Вернуть прежний ответ' });
        return say(`${answeredBy(who, answered)}. С новым верным ответом ${lone(answered, 'его', 'их')} баллы изменятся.${again}`, { yes: 'Поменять и пересчитать', no: 'Вернуть прежний ответ' });
    }
  }
  if (writing) {
    const later = hold.what === 'kind' ? 'Вид вопроса можно поменять' : hold.what === 'delete' ? 'Удалить вопрос можно' : hold.what === 'moved' ? `Переставлять ${lines} можно` : `Добавлять и убирать ${lines} можно`;
    return say(`${writtenBy(who, writing)} ${later}, ${whenDone(writing)}.`);
  }
  if (hold.what === 'kind') return say(`${answeredBy(who, answered)}, поэтому вид не поменять. Можно сделать копию и поменять её.`, { copy: true });
  if (hold.what === 'removed') return say(`Этот вариант ${verb(hold.chosen, 'выбрал', 'выбрали')} ${who.people(hold.chosen)}. Его можно исправить, но не убрать.`);
  return say(`${answeredBy(who, answered)}. ${capital(lines)} можно исправить, но не добавить и не убрать.`, { copy: true });
}
export const RULE = tied({
  ok: 'Понятно',
  copy: 'Сделать копию',
  changed: 'Этот вопрос поменяли в другой вкладке.',
  mine: 'Оставить моё',
  theirs: 'Взять оттуда',
  there: (words: string) => `Там: ${words}`,
  recounted: 'Баллы пересчитаны',
});

/** The short question: on a question at rest and, with its number, under the name of the test. */
export const waitWords = (what: AskAbout | 'changed'): string =>
  tie({ key: 'Поменять верный ответ?', partial: 'Поменять баллы за часть ответа?', members: 'Начать вопрос заново?', changed: 'Поменяли в другой вкладке' }[what]);

/** The line under the name of the test. */
export function saveWords(line: SaveLine): string {
  switch (line.kind) {
    case 'empty': return 'Пока пустой';
    case 'saving': return 'Сохраняем…';
    case 'saved': return line.at ? tie(`Сохранено в ${line.at}`) : 'Сохранено';
    case 'offline': return tie('Нет связи. Правки пока в этом браузере');
    case 'waits': return tie(`Вопрос ${line.n}: ${waitWords(line.what).toLowerCase()}`);
    // The general message begins with the same thing in other words.
    case 'failed': return tie(`Не сохранено. ${line.message.replace(/^Не получилось\. /, '')}`);
    case 'stale': return tie('Не сохранено. Страницу поменяли в другой вкладке');
  }
}

// ─────────────────────────────────────────────── what a question lacks

const LACKS: Record<Exclude<Lack, `gap:${number}` | `refused:${string}`>, [is: string, act: string]> = tied({
  stem: ['Нет текста вопроса', 'Напишите текст вопроса'],
  statement: ['Нет утверждения', 'Напишите утверждение'],
  options: ['Нужны хотя бы два варианта', 'Напишите хотя бы два варианта'],
  answer: ['Нет верного ответа', 'Отметьте верный ответ'],
  number: ['Нет верного числа', 'Напишите верное число'],
  items: ['Нужны хотя бы два пункта', 'Напишите хотя бы два пункта'],
  pairs: ['Нужны хотя бы две пары', 'Напишите хотя бы две пары'],
  pair: ['Не у всех есть пара', 'Допишите пары'],
  gaps: ['Нет пропусков', 'Сделайте пропуск'],
});
/** The editor's words for a limit; two of them speak of its one line for all answers, which the sheet does not have. */
function refusedWords(problem: string, exam: boolean): string {
  if (problem === 'forms') return 'Верных ответов больше десяти';
  if (problem === 'pairs_same') return `Два одинаковых ответа: ${exam ? 'участник' : 'ученик'} не поймёт, какой выбрать`;
  return (EDITOR.problems[problem as DraftProblem] ?? '').replace(/\.$/, '');
}
/** «Нет верного ответа»: beside the question and in the check. */
export function lackWords(lack: Lack, exam: boolean): string {
  if (lack.startsWith('gap:')) return tie(`Нет ответа в пропуске ${Number(lack.slice(4)) + 1}`);
  if (lack.startsWith('refused:')) return tie(refusedWords(lack.slice(8), exam));
  return LACKS[lack as keyof typeof LACKS][0];
}
/** The same as a request, where one cannot go on: «Отметьте верный ответ в вопросе 3.» */
export function lackAct(lack: Lack, n: number, kind: QuestionType, exam: boolean): string {
  if (lack.startsWith('refused:')) return tie(`Вопрос ${n}: ${refusedWords(lack.slice(8), exam).toLowerCase()}.`);
  const act = lack.startsWith('gap:') ? 'Впишите слова в пропуски' : lack === 'answer' && kind === 'short' ? 'Напишите верный ответ' : LACKS[lack as keyof typeof LACKS][1];
  return tie(`${act} в вопросе ${n}.`);
}

// ─────────────────────────────────────────────── an answer in one line

/** «Засчитаем от 97,9 до 98,1 г/моль», or how to write a number; '' when there is nothing to say. */
export function numberLine(draft: SheetDraft): string {
  const range = numberRange(draft);
  if (range) return tie(`Засчитаем от ${range.from} до ${range.to} ${range.unit}`.trimEnd());
  return (draft.numbers ?? '').trim() && draftProblems({ ...draft, stem: 'x' }).includes('numbers') ? tie('Напишите число, например 9,8') : '';
}
/** The right answer in a line: the table of answers, «Там: …». */
export function keyLine(draft: SheetDraft): string {
  const now = cleanDraft(draft);
  switch (sheetKind(now)) {
    case 'single':
    case 'multiple': return now.correct.map(letter).join(', ');
    case 'truefalse': return now.options[now.correct[0]]?.text ?? '';
    case 'short': return formList(now).join(' или ');
    case 'number': return [(now.numbers ?? '').trim(), (now.tolerance ?? '').trim() && `± ${(now.tolerance ?? '').trim()}`, (now.unit ?? '').trim()].filter(Boolean).join(NBSP);
    case 'order': return now.options.map((option) => option.text).join(' → ');
    case 'match': return now.options.map((option, at) => `${option.text} — ${now.rights?.[at] ?? ''}`).join('; ');
    case 'cloze': return (now.gaps ?? []).map((gap) => gap.split(/; ?/)[0]).join('; ');
    case 'essay': return now.materialIds?.length ? 'По лекции' : 'Проверяете вы';
  }
}

// ─────────────────────────────────────────────── the screens

function build(exam: boolean) {
  const one = exam ? 'участник' : 'ученик';
  const One = capital(one);
  const Many = exam ? 'Участники' : 'Ученики';
  const test = exam ? 'экзамен' : 'тест';
  const who = said(exam);
  return tied({
    bar: {
      label: capital(test),
      back: exam ? 'К экзаменам' : 'К тестам',
      name: exam ? 'Название экзамена' : 'Название теста',
      untitled: exam ? 'Новый экзамен' : 'Новый тест',
      tabs: { write: 'Вопросы', look: 'Оформление' },
      tabsLabel: 'Что вы делаете',
      undo: 'Отменить (Ctrl + Z)',
      redo: 'Вернуть (Ctrl + Shift + Z)',
      save: 'Сохранить',
      savedNow: 'Сохранено',
      view: 'Посмотреть',
      viewHint: `Посмотреть, как видит ${one}`,
      more: 'Ещё',
      send: exam ? 'Отправить участникам' : 'Отправить ученикам',
      sendShort: 'Отправить',
      reload: 'Обновить',
      again: 'Ещё раз',
      opening: 'Открываем…',
    },
    start: {
      ask: 'Какой будет первый вопрос?',
      paste: 'Вставить готовые вопросы', pasteNote: 'Из Word, из чата или из файла',
      example: 'Взять готовый пример', exampleNote: 'Контрольная, викторина, входной тест',
      kinds: 'Выбрать другой вид вопроса', kindsNote: 'Число, порядок, пары, пропуски',
      lecture: 'Meldy составит вопросы', lectureNote: 'Из вашей лекции, текста или файла',
      examples: 'Готовый пример', exampleOf: (n: number, lead: string) => `${questions(n)}. ${lead}`,
      exampleTaken: (title: string) => `Пример «${title}»: поменяйте вопросы на свои`,
    },
    head: {
      sub: 'Предмет, класс или пояснение',
      listName: (name: string) => `В списке ${exam ? 'экзаменов' : 'тестов'} он называется «${name}».`,
      sameName: 'Назвать так же',
      writing: (n: number) => `${writtenBy(who, n)} Слова можно править. Вид вопроса и число вариантов поменяете, ${whenDone(n)}.`,
      coverOff: 'Убрать обложку',
    },
    question: {
      no: (n: number) => `Вопрос ${n}`,
      stem: 'Напишите вопрос', statement: 'Напишите утверждение', whole: 'Напишите текст целиком',
      option: (at: number) => `Вариант ${letter(at)}`,
      right: 'верный',
      rightHint: 'Верный ответ', markHint: 'Отметить верным',
      mark: (at: number, on: boolean) => `Вариант ${letter(at)}: ${on ? 'верный' : 'отметить верным'}`,
      addOption: 'Добавить вариант',
      optionOff: (at: number) => `Убрать вариант ${letter(at)}`,
      optionPicture: (at: number) => `Картинка к варианту ${letter(at)}`,
      answer: 'Ответ:', or: 'или', addForm: 'Засчитать и другой ответ', formOff: 'Убрать ответ',
      noAnswer: 'впишите верный ответ', noNumber: 'впишите число',
      tolerance: 'допуск ±', unit: 'единица',
      item: (at: number) => `Пункт ${at + 1}`, addItem: 'Добавить пункт', itemOff: (at: number) => `Убрать пункт ${at + 1}`,
      orderNote: `Пишите в верном порядке. ${One} увидит их вперемешку.`,
      left: 'Слово', pair: 'Его пара', addPair: 'Добавить пару', pairOff: (at: number) => `Убрать пару ${at + 1}`,
      extra: 'Лишнее, без пары', addExtra: 'Добавить лишний ответ', extras: 'Лишнее', extraOff: 'Убрать лишнее',
      makeGap: 'Сделать пропуск', gapHow: 'Выделите слово в тексте и нажмите сюда.',
      gap: (at: number) => `Пропуск ${at + 1}:`, gapWord: 'верное слово', noGaps: 'В тексте пока нет пропусков.',
      checks: 'Кто проверяет:', checksMe: 'Я сам', checksMeldy: 'Meldy по лекции', checksCost: 'Проверка тратит ваш дневной лимит.',
      essay: `${One} пишет ответ сам.`, essayMeldy: 'Проверит Meldy по лекции.', essayMe: 'Проверяете вы.',
      drag: 'Перетащить', dragQuestion: 'Перетащить вопрос', below: 'Индекс внизу', above: 'Степень',
      /** The words of the editor's own list of lectures (keys/KindFields.tsx), kept the same here. */
      lectures: 'Лекции для проверки', noLectures: 'У вас пока нет лекций. Ответы проверите сами.', lecturesLoading: 'Загружаем лекции…', lecturesFailed: 'Не удалось загрузить лекции.', lectureNoName: 'Лекция без названия',
      left20: (n: number) => `${plural(n, 'Остался', 'Осталось', 'Осталось')} ${count(n, 'знак', 'знака', 'знаков')}`, noRoom: 'Больше не поместится.',
      markOne: 'Нажмите на букву верного ответа', markMany: 'Нажмите на буквы верных ответов', markTrue: 'Нажмите на верный ответ',
      behind: `Пока вопрос не дописан, ${Many.toLowerCase()} видят его прежним.`,
    },
    picture: {
      loading: 'Загружаем…', failed: 'Не загрузилась', again: 'Ещё раз', other: 'Выбрать другую', off: 'Убрать картинку',
      wrong: 'Это не картинка. Подойдут JPEG, PNG, GIF и WebP.',
      pick: 'Выбрать картинку', paste: 'или вставить: Ctrl + V',
    },
    foot: {
      kind: 'Вид вопроса',
      points, pointsLabel: 'Баллы за вопрос', less: 'Меньше баллов', more1: 'Больше баллов',
      picture: 'Картинка', why: 'Пояснение', whyNote: `${One} увидит его вместе с верным ответом.`, whyHint: 'Почему этот ответ верный', whyLabel: 'Пояснение:', whyOff: 'Убрать пояснение',
      more: 'Ещё', newLine: 'Новая строка в вопросе',
      required: 'Обязательный', requiredNote: 'Без ответа дальше не пустит',
      keepOrder: 'Не перемешивать варианты', partial: 'Баллы за часть ответа',
      code: 'Показывать как код', codeNote: 'Для текста программ',
      place: exam ? 'Место в экзамене' : 'Место в тесте', placeOf: (n: number) => `из ${n}`, placeLabel: 'Номер места', placeDone: 'Готово',
      addAfter: 'Добавить вопрос после этого',
      up: 'Выше', down: 'Ниже', copy: 'Копия', remove: 'Удалить',
      upKeys: 'Alt ↑', downKeys: 'Alt ↓', copyKeys: 'Ctrl D', removeKeys: 'Delete', afterKeys: 'Ctrl Enter',
    },
    add: {
      question: 'Вопрос', other: 'Вопрос другого вида', part: 'Текст или картинка', here: 'Вставить сюда', what: 'Что добавить', otherShort: 'Другой вид',
      next: (title: string) => `Дальше: ${title}`, back: (title: string) => `К странице «${title}»`, page: (n: number) => `Страница ${n}`, pages: `Страницы ${test}а`,
    },
    part: {
      words: `Текст для ${exam ? 'участников' : 'учеников'}`, note: 'На что обратить внимание', heading: 'Заголовок', caption: 'Подпись', video: 'Ссылка на видео YouTube, RuTube или VK Видео', pageName: 'Название страницы',
      sizes: { l: 'Крупный', m: 'Поменьше' }, aligns: { left: 'Слева', center: 'По центру' }, tones: { info: 'Сведение', tip: 'Совет', warn: 'Важно' }, widths: { narrow: 'Узкая', wide: 'Широкая', full: 'Во всю ширину' },
      replace: 'Заменить',
    },
    toast: {
      back: 'Вернуть',
      removed: (n: number, answered: boolean) => `Вопрос ${n} удалён${answered ? ' вместе с ответами' : ''}`,
      partRemoved: (type: keyof typeof PART_WORDS) => `Удалено: ${PART_WORDS[type].toLowerCase()}`,
      added: (n: number, bare: number, skipped: readonly string[]) => [`Добавлено: ${questions(n)}`, bare && `без верного ответа ${bare}`, skipped.length && `не добавили «${skipped[0].slice(0, 24)}»`].filter(Boolean).join(', '),
      optionsAdded: (n: number) => `Вставлено вариантов: ${n}`,
      moved: (n: number, of: number) => `Теперь это место ${n} из ${of}`,
    },
    full: {
      test: `В ${test}е уже ${count(DOC_MAX_BLOCKS, 'вопрос', 'вопроса', 'вопросов')}, текстов и картинок. Больше не поместится.`,
      page: `На этой странице уже ${count(DOC_PAGE_BLOCKS, 'вопрос', 'вопроса', 'вопросов')}, текстов и картинок. Добавьте на новую.`,
      pageNew: 'Начать новую страницу',
      join: `Страницы не объединить: вместе на них больше ${count(DOC_PAGE_BLOCKS, 'вопроса', 'вопросов', 'вопросов')}, текстов и картинок.`,
      drafts: 'Слишком много недописанных вопросов. Допишите часть из них или удалите лишние.',
      move: `Не переставить: на той странице уже ${count(DOC_PAGE_BLOCKS, 'вопрос', 'вопроса', 'вопросов')}, текстов и картинок.`,
    },
    contents: {
      title: 'Содержание', label: `Содержание ${test}а`, find: 'Номер или слова', findLabel: 'Найти вопрос по номеру или словам', none: 'Ничего не нашли',
      unfinished: (n: number) => `Дописать: ${n}`, all: 'Показать все', show: 'Показать содержание', hide: 'Убрать содержание', close: 'Закрыть содержание', noWords: 'Без текста',
      open: 'Развернуть', shut: 'Свернуть', page: (n: number, title: string) => title.trim() || `Страница ${n}`,
      bySubject: 'Страница на каждый предмет', bySubjectNote: 'Каждый предмет начнётся с новой страницы.',
    },
    more: {
      view: `Посмотреть как ${one}`, check: `Проверить ${test}`, checkNote: 'Чего не хватает и таблица ответов',
      paste: 'Вставить готовые вопросы', lecture: 'Meldy составит вопросы', lectureNote: 'Из лекции, текста или файла', example: 'Взять готовый пример',
      text: 'Править текстом', textNote: `Весь ${test} одним текстом`, sheet: 'Вернуться к листу',
      file: 'Скачать файлом', fileNote: 'Moodle, Kahoot, GIFT, Aiken',
      home: `Страница ${test}а`, homeNote: 'Ссылки, группа, соревнование, удалить', keys: 'Горячие клавиши',
    },
    paste: {
      how: 'Верный вариант отметьте звёздочкой или строкой «Ответ: б».', reading: 'Читаем вопросы…',
      found: (n: number) => `Нашли ${questions(n)}.`, bare: (n: number) => `Без верного ответа: ${n}. Отметите на листе.`,
      skipped: (n: number) => `Не добавим ${count(n, 'строку', 'строки', 'строк')}, это не вопросы`,
      pictures: 'Картинки из файла добавьте на листе сами.',
      none: 'Вопросов не видно. Начните вопрос с номера «1.», вариант с буквы «а)».',
      offline: 'Нет связи. Текст останется здесь.', retry: 'Прочитать ещё раз', offlineKept: 'Нет связи. Текст остался в этом окне.',
      label: 'Текст с вопросами', file: 'Взять из файла', addNone: 'Добавить вопросы', add: (n: number) => `Добавить ${questions(n)}`,
    },
    text: {
      title: `Весь ${test} текстом`, found: (n: number) => questions(n), odd: (line: number) => `строка ${line} не похожа на вопрос`, how: 'Как писать',
      howText: 'Можно писать и так: вопрос с номера, вариант с буквы, верный со звёздочкой или строкой «Ответ: б». Картинки, баллы и оформление останутся.',
      oddMore: (n: number) => ` и ещё ${n}`,
      apply: 'Применить и вернуться', drop: 'Не применять правки', check: 'Проверьте правки',
      removes: (numbers: readonly number[], answered: number) => {
        const list = numbers.join(', ');
        const goes = `${plural(numbers.length, 'Удалится', 'Удалятся', 'Удалятся')} ${questions(numbers.length)}: ${list}.`;
        return answered ? `${goes} На ${numbers.length === 1 ? 'него' : 'них'} ${verb(answered, 'ответил', 'ответили')} ${who.people(answered)}, ${lone(answered, 'этот ответ пропадёт', 'эти ответы пропадут')}, баллы пересчитаются.` : goes;
      },
      /** What is no question stays, as a text part of the page. */
      oddNote: (words: string, more = 0) => `Не похоже на вопрос: «${words}»${more ? ` и ещё ${count(more, 'строка', 'строки', 'строк')}` : ''}. Останется на листе обычным текстом.`,
      asks: (numbers: readonly number[]) => (numbers.length === 1 ? `Новый верный ответ в вопросе ${numbers[0]} подтвердите на листе.` : `Новые верные ответы в вопросах ${numbers.join(', ')} подтвердите на листе.`),
      back: 'Вернуться к тексту', go: 'Применить', closed: 'Так поменять не получится',
      held: 'Текст не применён', heldNote: 'Если не применить, правки текста пропадут.',
    },
    check: {
      title: `Проверить ${test}`, sum: (n: number, all: number) => `${questions(n)}, ${points(all)}`, noReady: 'Готовых вопросов пока нет', empty: 'Вопросов пока нет',
      unseen: (n: number) => `${Many} не увидят ${questions(n)}:`, finish: 'Дописать', look: 'Стоит посмотреть:', open: 'Открыть', answer: 'Ответить', all: (n: number) => `Показать все ${n}`,
      good: 'Во всех вопросах есть верный ответ', answers: 'Таблица ответов', answersCut: (shown: number, all: number) => `Показаны первые ${shown}. Все ${all} есть в «Скачать файлом».`,
      twin: (n: number) => `Такой же, как вопрос ${n}`, twinFix: 'Удалить повтор', twinWords: (n: number) => `Текст тот же, что в вопросе ${n}`,
      same: (words: string) => `Два одинаковых варианта «${words}»`, sameFix: 'Убрать лишний',
      allOf: 'Есть «все перечисленные», а варианты перемешаются', allOfFix: 'Не перемешивать',
      oneOfMany: 'Верный ответ один, а вид «Несколько ответов»', oneOfManyFix: 'Сделать «Один ответ»',
      manyOfOne: 'Просят отметить все верные, а выбрать можно один', manyOfOneFix: 'Сделать «Несколько ответов»',
      mixed: (a: string, b: string) => `Варианты «${a}» и «${b}» перемешаются`,
      comma: (is: string, other: string) => `Ответ «${is}» могут записать и как «${other}»`, commaFix: 'Засчитать оба', commaFixAll: 'Засчитать все', inWords: (is: string) => `Ответ «${is}» могут написать и словом`,
      longest: (n: number, of: number) => `Верный ответ самый длинный в ${count(n, 'вопросе', 'вопросах', 'вопросах')} из ${of}, его легко угадать`,
      letter: (n: number, of: number, at: string) => `Верный ответ под буквой ${at} в ${count(n, 'вопросе', 'вопросах', 'вопросах')} из ${of}, поменяйте варианты местами`,
      noTitle: exam ? 'У экзамена нет названия' : 'У теста нет названия', roughTitle: (title: string) => `${Many} увидят название «${title}»`, coverTitle: (title: string) => `На обложке осталось «${title}»`, name: 'Назвать',
      page: (title: string) => `Страница «${title.trim() || 'без названия'}» пустая`, pageFix: 'Удалить страницу',
      noPicture: 'Место для картинки пустое', noVideo: 'Место для видео пустое', emptyFix: 'Убрать',
      light: 'Свой цвет светлый, надписи на кнопках плохо видно', lightFix: 'Сделать темнее',
    },
    look: {
      parts: { page: `Страница ${test}а`, after: exam ? 'После экзамена' : 'После теста' }, partsLabel: 'Что оформить',
      /** Their names stand with them: lib/studio/templates.ts READY_THEMES. */
      themes: 'Готовый вид',
      colour: 'Цвет', colours: { blue: 'Синий', green: 'Зелёный', orange: 'Оранжевый', violet: 'Фиолетовый', pink: 'Розовый', graphite: 'Графит' }, ownColour: 'Свой цвет',
      ground: 'Фон', grounds: { plain: 'Ровный', soft: 'Мягкий', color: 'Цвет', image: 'Картинка' }, groundColour: 'Цвет фона', upload: 'Загрузить свою', dim: 'Затемнить',
      cover: 'Обложка', coverUpload: 'Загрузить картинку', replace: 'Заменить', off: 'Убрать',
      layout: 'Как показывать вопросы', layouts: { one_by_one: 'По одному', one_page: 'Все сразу', pages: 'Страницами' }, noPages: `Поставьте на лист «Новую страницу», и ${test} разделится.`,
      more: 'Подробнее',
      font: 'Шрифт', fonts: { onest: 'Простой', serif: 'Книжный', mono: 'Машинка' }, radius: 'Углы', radii: { soft: 'Мягкие', round: 'Круглые', square: 'Прямые' },
      density: 'Отступы', densities: { airy: 'Свободно', compact: 'Плотно' }, answers: 'Варианты ответа', answersAs: { list: 'Списком', grid: 'Плиткой' }, buttons: 'Кнопки', buttonsAs: { pill: 'Круглые', rounded: 'Мягкие', square: 'Прямые' },
      device: exam ? 'Экран участника' : 'Экран ученика', devices: { desktop: 'Компьютер', phone: 'Телефон' },
    },
    after: {
      got: (percent: number) => `${One} набрал ${percent} %`, slider: 'Какой результат показать',
      note: `Баллы и проценты ${one} увидит всегда. Добавьте к ним свои слова.`,
      from: 'От', to: (n: number) => `до ${n} %`, first: (n: number) => `От 0 до ${n} %`, fromLabel: 'От какого процента',
      title: 'Заголовок', words: exam ? 'Что сказать участнику' : 'Что сказать ученику', add: 'Добавить сообщение', off: 'Убрать сообщение',
      button: 'Кнопка со ссылкой', buttonName: 'Надпись, например «К материалам»', buttonNameLabel: 'Надпись на кнопке', buttonUrl: 'Ссылка кнопки',
    },
    view: { title: `Так ${test} видит ${one}`, back: exam ? 'Вернуться к экзамену' : 'Вернуться к тесту', nothing: 'Здесь пока нет ни одного готового вопроса.' },
    keys: {
      title: 'Горячие клавиши',
      list: [
        ['Следующий вариант, строка или вопрос', 'Enter'],
        ['Новая строка внутри вопроса', 'Shift Enter'],
        ['Новый вопрос сразу', 'Ctrl Enter'],
        ['Отметить верный вариант', '* в конце или Alt Enter'],
        ['К кнопкам варианта и обратно', '→ в конце строки'],
        ['Выйти из текста к вопросу целиком', 'Esc'],
        ['Удалить выбранный вопрос', 'Delete'],
        ['Переставить выше или ниже', 'Alt ↑ ↓'],
        ['Копия вопроса', 'Ctrl D'],
        ['Отменить', 'Ctrl Z'],
        ['Вернуть', 'Ctrl Shift Z'],
        ['Сохранить', 'Ctrl S'],
        ['Вставить картинку или готовые вопросы', 'Ctrl V'],
      ],
    },
    leave: {
      unsaved: exam ? 'Экзамен не сохранён' : 'Тест не сохранён', slow: `Сохраняем ${test}`, slowMore: 'Связь медленная, подождите немного.',
      offline: 'Нет связи.', stale: 'Страницу поменяли в другой вкладке.',
      kept: `Последние правки останутся в этом браузере. Они сохранятся, когда вы снова откроете ${test} здесь.`, lost: 'Если выйти, последние правки пропадут.',
      save: 'Сохранить и выйти', apply: 'Применить и выйти', go: 'Выйти', stay: 'Остаться',
    },
    menu: { close: 'Закрыть', cancel: 'Отмена' },
  });
}

export type SheetWords = ReturnType<typeof build>;
const WORDS = { test: build(false), exam: build(true) };
/** The words of a test or of an exam; the same object each time. */
export const sheetWords = (exam: boolean): SheetWords => WORDS[exam ? 'exam' : 'test'];
