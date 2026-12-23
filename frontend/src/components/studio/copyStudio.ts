/**
 * The words of «Студия теста» (spec meldy-notes 10_Project/Test_Builder_Spec_2026-10-18.md §47.6): the page that
 * builds a test like a site — the canvas, the palette, the block settings, «Оформление», «Проверка теста», the text
 * view, the preview as a participant, and the participant's own words in DocView. Plain Russian, no exclamation
 * marks; words the constructor and the editor already have come from copyTest.ts / copyImport.ts.
 */
import { DOC_MAX_BLOCKS, DOC_PAGE_BLOCKS, type DocBlockType, type DocButtons, type DocDensity, type DocFont, type DocLayout, type DocRadius } from '../../types/testDoc';
import { count, EDITOR, plural } from '../containers/copyImport';

export type QuestionType = 'single' | 'multiple' | 'truefalse' | 'short' | 'number' | 'order' | 'match' | 'cloze' | 'essay';
export type StudioView = 'canvas' | 'list' | 'text';
export type Panel = 'block' | 'design' | 'result' | 'check';

const questions = (n: number) => count(n, 'вопрос', 'вопроса', 'вопросов');
const points = (n: number) => count(n, 'балл', 'балла', 'баллов');

export const STUDIO = {
  label: 'Студия',
  docTitle: 'Студия теста',
  views: { canvas: 'Холст', list: 'Список', text: 'Текст' } as Record<StudioView, string>,
  viewsLabel: 'Вид теста',
  device: { phone: 'Телефон', desktop: 'Компьютер' },
  deviceLabel: 'Показать как на экране',
  undo: 'Отменить',
  redo: 'Вернуть',
  undoKeys: 'Ctrl+Z',
  redoKeys: 'Ctrl+Shift+Z',
  check: 'Проверка теста',
  checkShort: 'Проверка',
  preview: 'Посмотреть как участник',
  previewShort: 'Как участник',
  send: 'Отправить по ссылке',
  /** The bottom bar's button on a screen narrower than 400 px (its name stays «Отправить по ссылке»). */
  sendShort: 'Отправить',
  sendWhy: 'Чтобы отправить, отметьте верный ответ хотя бы в одном вопросе.',
  panels: { block: 'Блок', design: 'Оформление', result: 'Результат', check: 'Проверка' } as Record<Panel, string>,
  panelsLabel: 'Настройки',

  // saving
  saved: 'Сохранено',
  saving: 'Сохраняю…',
  offline: 'Нет связи, не сохранено',
  failed: 'Не сохранено',
  retry: 'Сохранить ещё раз',
  stale: 'Тест изменён в другой вкладке',
  staleMore: 'Чтобы ничего не потерять, откройте последнюю версию.',
  reload: 'Обновить',
  invalid: 'Не сохранено',
  /** The top bar's status when nothing waits (owner, 04.11: «нет кнопки сохранить»). */
  allSaved: 'Все изменения сохранены',
  /** The same where the bar is short (below 1500 px, a phone: «Сохранено» whole at 360 px). */
  allSavedShort: 'Сохранено',
  /** The name of the studio's working area (a section inside the page's <main>). */
  workspace: 'Студия',
  /** A question editor holds changes: the page itself may be saved, the question is not. */
  questionUnsaved: (numbers: ReadonlyArray<number | null>) => {
    const known = numbers.filter((n): n is number => n !== null);
    if (known.length === 0) return 'Новый вопрос не сохранён';
    if (known.length === 1 && numbers.length === 1) return `Вопрос ${known[0]} не сохранён`;
    return 'Вопросы не сохранены';
  },
  /** The top bar's «Сохранить»: the page and the open question editor, both. */
  saveAll: 'Сохранить',
  saveAllKeys: 'Ctrl+S',
  saveAllHint: 'Сохранить тест и открытый вопрос',
  // the question before leaving with something not saved
  leaveQuestion: (numbers: ReadonlyArray<number | null>) => {
    const known = numbers.filter((n): n is number => n !== null);
    if (numbers.length === 1 && known.length === 1) return `В вопросе ${known[0]} есть несохранённые правки`;
    if (known.length === 0) return 'В новом вопросе есть несохранённые правки';
    return `В вопросах ${known.join(', ')} есть несохранённые правки`;
  },
  leaveQuestionText: 'Если не сохранить, правки пропадут.',
  leavePage: 'Тест не сохранён',
  leavePageText: 'Если уйти сейчас, последние изменения пропадут.',
  leaveStale: 'Тест изменён в другой вкладке: эти правки страницы уже не сохранятся.',
  leaveSave: { go: 'Сохранить и выйти', view: 'Сохранить и перейти', send: 'Сохранить и отправить' },
  /** «Текст» holds changes not applied: the status, the question before leaving, its answer. */
  textUnapplied: 'Текст не применён',
  leaveTextText: 'Если не применить, правки текста пропадут.',
  leaveApply: { go: 'Применить и выйти', view: 'Применить и перейти', send: 'Применить и отправить' },
  leaveFailedText: 'Текст не применился. Что мешает, написано рядом с ним.',
  leaveDiscard: 'Не сохранять',
  leaveStay: 'Остаться',
  leaveFailedQuestion: 'Вопрос не сохранился. Что мешает, написано в нём самом.',
  leaveFailedPage: (why: string) => `Тест не сохранился: ${why}`,
  // where the changes show (one quiet line on the canvas)
  // Since release 52 a question's edits wait for «Сохранить»; «сохраняются сами» was half true (audit 07.11, STAND-9).
  where: {
    design: 'После «Сохранить» участники по ссылке видят изменения сразу.',
    plain: 'Ссылка, созданная раньше, показывает тест без оформления студии — новую даст «Отправить по ссылке».',
    none: 'Участники увидят тест таким по ссылке из «Отправить по ссылке».',
  },
  whereOk: 'Понятно',
  loading: 'Открываю студию…',
  loadFailed: 'Студия не открылась.',
  rowFailed: 'Вопрос на сервере не изменился. Попробуйте ещё раз.',
  /** A copy, or a deleted question brought back, whose lecture was deleted meanwhile. */
  lecturesDropped: 'Вопрос добавлен без лекций для проверки: одной из них больше нет. Выберите лекции заново в настройках вопроса.',

  // the palette
  palette: 'Блоки',
  paletteHint: 'Нажмите на блок или перетащите его на страницу.',
  blocksGroup: 'Страница',
  questionsGroup: 'Вопросы',
  addBlock: 'Добавить блок',
  addHere: 'Добавить блок сюда',
  blockMenu: 'Какой блок вставить',
  types: {
    cover: 'Обложка',
    heading: 'Заголовок',
    text: 'Текст',
    image: 'Картинка',
    video: 'Видео',
    note: 'Заметка',
    divider: 'Разделитель',
    page: 'Новая страница',
    question: 'Вопрос',
  } as Record<DocBlockType, string>,
  qtypes: { single: 'Один ответ', multiple: 'Несколько ответов', truefalse: 'Верно / неверно', short: 'Короткий ответ', number: 'Число', order: 'Порядок', match: 'Соответствие', cloze: 'Пропуски в тексте', essay: 'Развёрнутый ответ' } as Record<QuestionType, string>,
  full: `В тесте уже ${DOC_MAX_BLOCKS} блоков. Больше не поместится.`,
  cap: `В тесте помещается ${DOC_MAX_BLOCKS} блоков. Остальные вопросы во вкладке «Список».`,
  /** A block added to a page of the canvas that holds DOC_PAGE_BLOCKS already: the canvas offers a new page. */
  pageFull: `На этой странице уже ${DOC_PAGE_BLOCKS} блоков. Добавьте блок на новую страницу.`,
  pageFullNew: 'Начать новую страницу',
  pageFullClose: 'Закрыть',
  pageJoinFull: `Страницы не объединить: вместе в них больше ${DOC_PAGE_BLOCKS} блоков.`,
  pageMoveFull: `Тогда на странице будет больше ${DOC_PAGE_BLOCKS} блоков. Блок остался на месте.`,

  // the canvas
  canvas: 'Страница теста',
  handle: (what: string) => `Перетащить: ${what}`,
  copy: 'Копировать',
  copyKeys: 'Ctrl+D',
  remove: 'Удалить',
  removeKeys: 'Delete',
  /** The phone's button over a block that opens its settings. */
  blockSettings: 'Настройки блока',
  up: 'Выше',
  down: 'Ниже',
  moreKeys: 'Alt+↑ и Alt+↓ — выше и ниже, Delete — удалить, Ctrl+D — копия',
  removeQuestion: (n: number) => `Удалить вопрос ${n}? Ответы участников по нему пропадут.`,
  removeYes: 'Удалить',
  removeNo: 'Оставить',
  /** Read out after a removal; a computer is told its keys, a touch screen gets «Вернуть» next to the words. */
  removed: (what: string, touch = false) => (touch ? `Блок «${what}» удалён.` : `Блок «${what}» удалён. Ctrl+Z вернёт его.`),
  undoRemove: 'Вернуть',
  moved: (n: number, of: number) => `Блок теперь ${n}-й из ${of}.`,
  added: (what: string) => `Добавлен блок «${what}».`,
  copied: 'Копия добавлена ниже.',
  gone: 'Вопрос этого блока удалили.',
  goneFix: 'Убрать блок',
  pageMark: (n: number) => `Страница ${n}`,
  pageUntitled: 'без названия',
  // the canvas shows one page at a time (owner, 05.11: 960 questions, «перейти на вторую страницу»)
  pagesNav: 'Страницы теста',
  pageOf: (n: number, of: number) => `Страница ${n} из ${of}`,
  pagePrev: 'Предыдущая страница',
  pageNext: 'Следующая страница',
  pageJump: 'Перейти на страницу',
  /** To a question by its number, in the same bar (a page of an exam may hold 240 of them). */
  jumpTo: '№\u00a0вопроса',
  jumpField: (total: number) => `Номер вопроса, от 1 до ${total}`,
  jumpGo: 'Перейти к вопросу',
  /** A page in the list of «Перейти на страницу»: its number, its title, its questions. */
  pageOption: (n: number, title: string, questions: string) => [`${n}. ${title || `Страница ${n}`}`, questions].filter(Boolean).join(' · '),
  pageQuestions: (first: number, n: number) => (n === 0 ? 'без вопросов' : n === 1 ? `вопрос ${first}` : `вопросы ${first}–${first + n - 1}`),
  /** Under the page's last block: the way on. */
  pageOn: (n: number, title: string) => (title ? `Страница ${n}: ${title}` : `Страница ${n}`),
  pageBack: (n: number) => `К странице ${n}`,
  // «Страница на каждый предмет» (the page's own settings)
  bySubject: 'Страница на каждый предмет',
  bySubjectHint: 'Каждый предмет начнётся с новой страницы. Блоки останутся на своих местах.',
  bySubjectDone: (n: number) => (n === 0 ? 'Каждый предмет уже начинается с новой страницы.' : n === 1 ? 'Добавлена одна страница.' : `Добавлено страниц: ${n}.`),
  emptyText: 'Пишите текст или нажмите «/», чтобы выбрать блок',
  imageEmpty: 'Картинки пока нет',
  imagePick: 'Загрузить свою картинку',
  /** First, while the file is read (it may turn out to need shrinking before it is sent). */
  imagePreparing: 'Готовлю картинку…',
  imageUploading: 'Загружаю картинку…',
  imageShrinking: 'Уменьшаю фото…',
  /** On the canvas: a file dragged over the page. */
  canvasDrop: 'Отпустите, и картинка встанет сюда',
  videoEmpty: 'Вставьте ссылку на видео YouTube, RuTube или VK Видео',
  videoPut: 'Вставить',
  videoPlaceholder: 'https://youtu.be/…',
  caption: 'Подпись',
  captionAdd: 'Добавить подпись',
  subtitleAdd: 'Добавить подзаголовок',
  coverTitle: 'Название',
  coverSubtitle: 'Подзаголовок',
  marks: { bold: 'Жирный', italic: 'Курсив', link: 'Ссылка' },
  marksLabel: 'Оформление текста',
  linkAsk: 'Адрес ссылки, https://…',
  linkBad: 'Ссылка должна начинаться с https://',
  linkPut: 'Вставить',
  editField: (what: string) => `Изменить: ${what}`,
  keyMark: 'верный',
  required: 'обязательный',
  points: (n: number) => points(n),
  questionNo: (n: number) => `Вопрос ${n}`,

  // hints near the selected block
  hints: {
    cover: 'Картинку и выравнивание меняйте в настройках блока.',
    heading: 'Alt+↑ и Alt+↓ двигают блок, Ctrl+D делает копию.',
    headingTouch: 'Кнопки над блоком двигают его выше и ниже и делают копию.',
    text: 'Выделите слова и нажмите Ж или К. Ссылки должны начинаться с https.',
    image: 'Ширину и подпись меняйте в настройках блока.',
    video: 'Ссылку и подпись меняйте в настройках блока.',
    note: 'Вид заметки выберите в настройках блока.',
    divider: 'Разделитель отделяет части страницы.',
    pageOff: 'Новая страница видна в режиме «По страницам».',
    pageOn: 'Здесь участник нажмёт «Дальше».',
    questionNoKey: 'Отметьте верный ответ в настройках блока. Без него вопрос не попадёт в контрольную.',
    questionDraft: 'Напишите вопрос и варианты в настройках блока.',
    questionDraftShort: 'Напишите вопрос и принятые ответы в настройках блока.',
    questionDraftTrueFalse: 'Напишите утверждение и отметьте верный ответ в настройках блока.',
    questionDraftAnswer: 'Напишите вопрос и верный ответ в настройках блока.',
    questionDraftEssay: 'Напишите вопрос в настройках блока.',
    questionSampleKey: 'Впишите верный ответ в настройках блока. Здесь пока образец.',
    questionRequired: 'В режиме «По одному» отметка «Обязательный» не работает.',
    question: 'Текст, варианты, верный ответ и баллы меняйте в настройках блока.',
    questionShort: 'Текст, принятые ответы и баллы меняйте в настройках блока.',
  },

  // the inspector
  nothingSelected: 'Выберите блок на странице, и здесь появятся его настройки.',
  pageSettings: 'Страница',
  pageTitle: 'Название для участников',
  pageTitleHint: 'Его видно во вкладке браузера и в ссылке.',
  layout: 'Как проходить',
  layouts: { one_by_one: 'По одному', one_page: 'Одна страница', pages: 'По страницам' } as Record<DocLayout, string>,
  layoutHints: {
    one_by_one: 'Вопрос за вопросом. Текст перед вопросом виден вместе с ним.',
    one_page: 'Все вопросы сразу, «Завершить» внизу.',
    pages: 'Делите блоком «Новая страница». Между страницами кнопка «Дальше».',
  } as Record<DocLayout, string>,
  align: 'Выравнивание',
  aligns: { left: 'Слева', center: 'По центру' },
  size: 'Размер',
  sizes: { l: 'Крупный', m: 'Поменьше' },
  width: 'Ширина',
  widths: { narrow: 'Узкая', wide: 'Широкая', full: 'Во всю ширину' },
  tone: 'Тон',
  tones: { info: 'Сведение', tip: 'Совет', warn: 'Важно' },
  picture: 'Картинка',
  /** The first button of every picture field. */
  pictureUpload: 'Загрузить свою картинку',
  /** …when a picture is there: a ready one (a cover, the background) is replaced by the author's own. */
  pictureReplaceOwn: 'Заменить своей',
  pictureReplace: 'Загрузить другую',
  pictureRemove: 'Убрать',
  /** Under the button on a computer: the other two ways in. */
  pictureDropHint: (paste: string) => `или перетащите файл сюда, или вставьте: ${paste}`,
  /** Under the button on a phone (the button opens the photos). */
  pictureTouchHint: 'Подойдёт фото из галереи. Большое уменьшим сами.',
  pictureDropNow: 'Отпустите, и картинка загрузится',
  pictureNow: 'Сейчас',
  presetsCover: 'Готовые обложки',
  presetsBackground: 'Готовые фоны',
  pictureType: 'Это не картинка. Подойдут JPEG, PNG, GIF, WebP и фото с телефона.',
  pictureSize: 'Картинка больше 3 МБ даже после сжатия.',
  pictureHeic: EDITOR.pictureHeic,
  pictureFailed: 'Картинка не загрузилась. Попробуйте ещё раз.',
  /** After a failed upload over a picture that was there. */
  pictureKept: 'Прежняя картинка осталась.',
  /** A picture block still without its picture: the page is saved without it (useStudio withoutUnfinished). */
  pictureNotSaved: 'Пока картинки нет, блок не сохраняется.',
  videoLink: 'Ссылка на видео',
  videoHint: 'YouTube, RuTube или VK Видео. Подойдёт и код для вставки с этих сайтов.',
  videoBad: 'Это не ссылка на видео YouTube, RuTube или VK Видео.',
  videoTitles: { youtube: 'Видео YouTube', rutube: 'Видео RuTube', vk: 'VK Видео' },
  pointsLabel: 'Баллы',
  pointsHint: 'От 1 до 100',
  pointsLess: 'Меньше',
  pointsMore: 'Больше',
  requiredLabel: 'Обязательный',
  requiredHint: 'Без ответа на него тест не отправить.',
  editorContext: (n: number, type: string) => `Вопрос ${n} · ${type}`,
  editorUnsaved: (n: number) => `В вопросе ${n} есть несохранённые правки`,
  editorSaved: 'Вопрос сохранён.',
  pageBlockTitle: 'Название страницы',

  // the result screen
  result: 'Экран результата',
  resultLead: 'Что увидит участник в конце. Сообщение зависит от процента баллов.',
  bands: 'Сообщения по баллам',
  band: (from: number, to: number) => `${from}–${to} %`,
  bandFrom: 'От, %',
  bandTo: 'До, %',
  bandTitle: 'Заголовок',
  bandText: 'Текст',
  bandAdd: 'Добавить сообщение',
  bandRemove: 'Убрать',
  bandsMax: 'Сообщений не больше шести.',
  bandOverlap: (a: string, b: string) => `Диапазоны ${a} и ${b} пересекаются. Поправьте границы.`,
  bandOrder: (a: string) => `В диапазоне ${a} начало больше конца.`,
  bandGap: (from: number, to: number) => `Для ${from}–${to} % сообщения нет. Участник увидит только баллы.`,
  bandNoTitle: 'Напишите заголовок сообщения.',
  bandDefaults: ['Тему стоит повторить', 'Хороший результат', 'Отлично'],
  bandPreview: 'Посмотреть экран',
  cta: 'Кнопка со ссылкой',
  ctaLead: 'Кнопка под результатом. Например, на следующую тему или анкету.',
  ctaLabel: 'Надпись',
  ctaLabelExample: 'Следующая тема',
  ctaUrl: 'Адрес',
  ctaShown: (address: string) => `Участник увидит адрес: ${address}`,
  ctaBad: 'Адрес должен начинаться с https:// и быть не длиннее 300 знаков.',
  ctaRemove: 'Убрать ссылку',

  // «Оформление»
  design: 'Оформление',
  readyThemes: 'Готовые темы',
  accent: 'Цвет',
  accents: { blue: 'Синий', green: 'Зелёный', orange: 'Оранжевый', violet: 'Фиолетовый', pink: 'Розовый', graphite: 'Графит' } as Record<string, string>,
  customColor: 'Свой цвет',
  nudged: 'Цвет чуть поправили, чтобы текст читался',
  background: 'Фон',
  backgrounds: { plain: 'Ровный', soft: 'Мягкий', color: 'Свой цвет', image: 'Картинка' },
  bgColor: 'Цвет фона',
  bgColorCode: 'Код цвета, например #f3e3c3',
  bgColorHint: 'Текст на фоне станет тёмным или светлым — как лучше читается.',
  dim: 'Затемнение',
  dimValue: (n: number) => `${n} %`,
  font: 'Шрифт',
  fonts: { onest: 'Onest', serif: 'С засечками', mono: 'Моноширинный' } as Record<DocFont, string>,
  radius: 'Скругление',
  radii: { soft: 'Мягкое', round: 'Круглое', square: 'Прямое' } as Record<DocRadius, string>,
  density: 'Плотность',
  densities: { airy: 'Воздушно', compact: 'Плотно' } as Record<DocDensity, string>,
  answers: 'Ответы',
  answerViews: { list: 'Списком', grid: 'Плиткой' },
  buttons: 'Кнопки',
  buttonShapes: { pill: 'Пилюля', rounded: 'Скруглённые', square: 'Прямые' } as Record<DocButtons, string>,
  sample: 'Образец',
  sampleStem: 'Какой газ составляет большую часть воздуха?',
  sampleOptions: ['Азот', 'Кислород', 'Аргон', 'Углекислый газ'],
  presetApplying: 'Готовлю картинку…',

  // «Проверка теста»
  checkLead: 'Что исправить до отправки и о чём подумать.',
  checkEmpty: 'Ошибок не нашли.',
  checkFix: 'Исправить',
  checkShow: 'Показать',
  checkFixGroup: 'Исправить',
  checkThinkGroup: 'Проверить',
  checkFixed: 'Исправлено.',
  checkCount: (n: number) => (n > 0 ? String(n) : ''),

  // «Текст»
  textLead: 'Весь тест текстом. Пустая строка разделяет блоки.',
  textApply: 'Применить',
  textReset: 'Вернуть как на холсте',
  textProblems: (n: number) => `${count(n, 'ошибка', 'ошибки', 'ошибок')}. Исправьте, чтобы применить текст.`,
  textNothing: 'Текст совпадает с холстом.',
  textApplied: 'Применено.',
  textApplying: 'Применяю…',
  textRemoves: (n: number) => `Удалятся ${questions(n)}. Ответы участников по ним пропадут.`,
  textRemovesYes: 'Удалить и применить',
  textRemovesNo: 'Отмена',
  textSyntax: 'Разметка',
  textLabel: 'Тест текстом',
  textExample: [
    '# Строение атома',
    '',
    '! Ответьте на все вопросы. Где верных несколько, это сказано в вопросе.',
    '',
    'Сколько электронов в атоме натрия?',
    '- 1',
    '+ 11',
    '- 23',
    '- 12',
    '> Число электронов равно порядковому номеру элемента.',
    '',
    'Какие частицы входят в ядро атома? Отметьте все верные.',
    '+ Протоны',
    '+ Нейтроны',
    '- Электроны',
    '',
    'Как называется частица с отрицательным зарядом?',
    '= электрон',
    '',
  ].join('\n'),

  // the empty test
  emptyTitle: 'С чего начать',
  emptyLead: 'Возьмите готовую основу или начните с первого вопроса. Всё можно поменять.',
  templateQuestions: (n: number) => questions(n),
  templateUse: 'Взять',
  pasteTest: 'Вставить готовый тест',
  pasteLead: 'Текст из Word или из чата: вопрос, под ним варианты.',
  orFirst: 'Или добавьте первый вопрос',
  templating: 'Добавляю вопросы…',

  // the tour
  tour: [
    { title: 'Блоки', text: 'Перетащите блок на страницу или нажмите на него. Он встанет после выбранного.' },
    { title: 'Где писать', text: 'Заголовок и текст пишите прямо на странице. Вопрос и ответы пишите справа, в настройках.' },
    { title: 'Косая черта', text: 'В пустом текстовом блоке нажмите «/», и откроется список блоков.' },
    { title: 'Как увидит участник', text: '«Посмотреть как участник» показывает тест на телефоне и компьютере. Ответы там не сохраняются.' },
  ],
  /** A phone's (and a tablet's) own words for the steps that speak of the computer's columns. */
  tourPhoneFirst: { title: 'Блоки', text: 'Нажмите «Блоки» внизу, затем «Заголовок». Там же тексты, картинки и вопросы.' },
  tourPhoneEdit: { title: 'Где писать', text: 'Заголовок и текст пишите прямо на странице. Вопрос и ответы пишите в настройках: их открывает кнопка с ползунками внизу.' },
  tourStep: (n: number, of: number) => `${n} из ${of}`,
  tourNext: 'Дальше',
  tourDone: 'Понятно',
  tourSkip: 'Пропустить',
  tourLabel: 'Знакомство со студией',

  // the preview
  previewTitle: 'Так увидит участник',
  previewNote: 'Ответы здесь не сохраняются.',
  previewClose: 'Закрыть',
  previewAgain: 'Пройти ещё раз',

  // drag and drop, read out (dnd-kit announcements)
  dnd: {
    instructions:
      'Чтобы взять блок, нажмите пробел или Enter. Стрелками вверх и вниз выберите место, пробелом или Enter поставьте блок, Escape — отмена.',
    start: (what: string) => `Блок «${what}» взят.`,
    over: (n: number, of: number) => `Место ${n} из ${of}.`,
    end: (what: string, n: number) => `Блок «${what}» поставлен на место ${n}.`,
    cancel: (what: string) => `Перетаскивание отменено, блок «${what}» на прежнем месте.`,
    outside: 'Блок вне страницы.',
  },
} as const;

/** The participant's own words (DocView in answer mode; the participant pages take them too). */
export const DOC = {
  next: 'Дальше',
  back: 'Назад',
  /**
   * The last step's button: the quiz's own word (release 47.2), in the author's preview too (release 47.3: the preview
   * said «Отправить», the participant's run «Завершить»). Words of a page that name the button name this one.
   */
  finish: 'Завершить',
  step: (n: number, of: number) => `${n} из ${of}`,
  questionNo: (n: number) => `Вопрос ${n}`,
  required: 'обязательный',
  points: (n: number) => points(n),
  multipleHint: 'Отметьте все верные варианты',
  shortLabel: 'Ваш ответ',
  options: 'Варианты ответа',
  /** In a required question the participant was told about. */
  needAnswer: 'Ответьте на этот вопрос, он обязательный.',
  missing: (list: number[]) => `Ответьте на ${plural(list.length, 'обязательный вопрос', 'обязательные вопросы', 'обязательные вопросы')}: ${list.join(', ')}.`,
  result: 'Результат',
  /** «2 из 3 баллов», «1 из 21 балла»: after «из» the word takes the genitive. */
  score: (score: number, max: number) => `${score} из ${max}\u00a0${plural(max, 'балла', 'баллов', 'баллов')}`,
  percent: (n: number) => `${n} %`,
  coverAlt: '',
  pageEmpty: 'На этой странице пока ничего нет.',
  empty: 'На странице пока нет блоков.',
  questionGone: 'Этот вопрос удалён.',
} as const;
