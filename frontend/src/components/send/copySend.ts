/**
 * The words of «Отправить», of the links of a test and of the game, of its card among «Тесты» and of its own page
 * (konstr/DESIGN.md §6, release 4). Written with the words of the sheet (components/studio/copySheet.ts), so that both
 * releases speak alike; «тест» and «ученик» become «экзамен» and «участник» the same way.
 */
import { count, tied } from '../studio/copySheet';

const questions = (n: number) => count(n, 'вопрос', 'вопроса', 'вопросов');
const minutes = (n: number) => (n % 60 === 0 ? count(n / 60, 'час', 'часа', 'часов') : count(n, 'минута', 'минуты', 'минут'));

function build(exam: boolean) {
  const test = exam ? 'экзамен' : 'тест';
  const Test = exam ? 'Экзамен' : 'Тест';
  const one = exam ? 'участник' : 'ученик';
  const people = (n: number) => (exam ? count(n, 'участник', 'участника', 'участников') : count(n, 'ученик', 'ученика', 'учеников'));
  return tied({
    title: exam ? 'Отправить участникам' : 'Отправить ученикам',
    /** The rows of the settings: the name at the left, the value at the right. */
    rows: {
      who: { name: 'Кто может писать', guests: 'Все, у кого есть ссылка', link: 'Кто вошёл в Meldy', members: `Только участники ${test}а` },
      time: { name: 'Сколько времени', none: 'Не ограничено', of: minutes },
      until: { name: 'До какого дня', day: (day: string, n: number) => `До ${day}, ${count(n, 'день', 'дня', 'дней')}`, pick: 'Выбрать день и время', none: 'Без срока' },
      tries: { name: 'Сколько попыток', one: 'Одна', two: 'Две', three: 'Три', any: 'Сколько угодно' },
      review: { name: `Что ${one} увидит в конце`, answers: 'Балл и верные ответы', later: 'Балл сразу, ответы после срока', mistakes: 'Балл и свои ошибки', score: 'Только балл' },
      title: { name: `Название для ${exam ? 'участников' : 'учеников'}` },
      from: { name: 'Когда откроется', now: 'Сразу', pick: 'Выбрать день и время' },
      options: { name: 'Порядок вариантов', mixed: 'Вперемешку', same: `Как в ${test}е` },
      count: { name: 'Сколько вопросов каждому', all: (n: number) => (n > 200 ? '200, больше нельзя' : `Все, ${n}`) },
      back: { name: 'Вернуться к прошлым вопросам', yes: 'Можно', no: 'Нельзя' },
      pass: { name: 'Проходной балл', none: 'Нет', of: (percent: number) => `${percent} %` },
      grading: { name: 'Какую попытку засчитать', best: 'Лучшую', last: 'Последнюю' },
      guard: {
        name: 'Защита от списывания', off: 'Выключена', normal: 'Обычная', strict: 'Строгая',
        normalNote: 'Вопрос скрывается, если уйти со страницы. Вы увидите каждый уход.',
        strictNote: 'Как обычная, но на весь экран и без копирования. Второй телефон сайт не заметит.',
      },
      leaves: { name: 'Завершить попытку', after: (n: number) => `После ${count(n, 'ухода', 'уходов', 'уходов')}` },
      practice: { name: 'После сдачи предложить тренировку', no: 'Нет', yes: 'Да', note: `Кнопка появится после срока. В тренировке видны все ответы ${test}а.` },
      // An exam sent in the plain look has its own set and order of questions.
      look: { name: 'Оформление', test: 'Ваше', plain: 'Простое' },
      subjects: { name: 'Предметы' },
      set: { name: 'Набор вопросов', same: 'Одинаковый у всех', own: 'Свой у каждого' },
      order: { name: 'Порядок вопросов', same: `Как в ${test}е`, mixed: 'Вперемешку' },
    },
    more: 'Ещё настройки',
    guestsNote: `Без входа ${one} может открыть ${test} в другом браузере и увидеть ответы заранее.`,
    guestsFix: 'Показать ответы после срока.',
    plainNote: 'Обложку и цвет для этой ссылки можно выбрать отдельно.',
    get: 'Получить ссылку',
    link: {
      openUntil: (day: string) => `Открыта до ${day}`, open: 'Открыта без срока', opens: (day: string) => `Откроется ${day}`, shut: 'Закрыта',
      writing: (n: number) => `${n === 1 ? 'Пишет' : 'Пишут'} ${n}`, done: (n: number) => `${n === 1 ? 'Сдал' : 'Сдали'} ${n}`, average: (percent: number) => `Средний результат ${percent} %`,
      nobody: 'Пока никто не начал. Здесь будет видно, кто пишет и кто сдал.',
      early: 'Ссылку можно отправить заранее, она откроется сама.',
      over: 'Писать по этой ссылке уже нельзя. Чтобы открыть её снова, поменяйте в настройках «До какого дня».',
      edited: `Кто ещё не начал, увидит ${test} с правками.`,
      plain: 'Эту ссылку сделали раньше, в ней нет вашего оформления. Чтобы оно было, сделайте ещё одну ссылку.',
      copy: 'Скопировать ссылку', copied: 'Ссылка скопирована', qr: 'QR на весь экран', share: 'Поделиться', results: 'Открыть результаты', settings: 'Изменить настройки', close: 'Закрыть', remove: 'Удалить',
      another: 'Ещё одна ссылка', anotherNote: 'Для другого класса: у неё свой срок и свои результаты.',
    },
    edit: {
      title: 'Настройки ссылки',
      locked: (writing: boolean) => `${Test} по этой ссылке уже ${writing ? 'пишут' : 'писали'}. Время, порядок и число вопросов, защиту от списывания поменять нельзя. Остальное можно.`,
      save: 'Сохранить настройки', cancel: 'Отмена',
    },
    close: {
      title: 'Закрыть ссылку?',
      writing: (n: number) => `Сейчас ${test} ${n % 10 === 1 && n % 100 !== 11 ? 'пишет' : 'пишут'} ${people(n)}. Засчитаем ответы, которые уже есть.`,
      idle: `Начать ${test} по ней будет нельзя. Результаты останутся.`,
      yes: 'Закрыть', no: 'Отмена',
    },
    remove: { title: (name: string) => `Удалить «${name}»?`, text: 'Ссылка перестанет открываться, все результаты по ней пропадут.', yes: 'Удалить', no: 'Отмена' },
    game: {
      what: `Вопросы на большом экране. ${exam ? 'Участники' : 'Ученики'} заходят с телефонов по коду и отвечают.`,
      time: 'Время на вопрос', seconds: (n: number) => count(n, 'секунда', 'секунды', 'секунд'),
      fit: (n: number) => `В игру ${n % 10 === 1 && n % 100 !== 11 ? 'войдёт' : 'войдут'} ${questions(n)}. Порядка, пар, пропусков и развёрнутых ответов в игре не бывает.`,
      start: 'Начать игру',
    },
    page: {
      edit: 'Изменить вопросы', links: 'Ссылки', noLinks: `${Test} ещё не отправляли. Здесь появятся ссылки и результаты.`, more: 'Что ещё можно',
      keys: 'Вопросы и ключи', keysNote: 'Поиск, сомнения, ответы от ИИ',
      group: 'Пригласить группу', groupNote: 'Участники учат эти вопросы',
      contest: 'Соревнование', contestNote: 'Кто больше ответит за неделю',
      duel: 'Дуэль', duelNote: 'Один на один по этим вопросам',
      settings: 'Настройки', settingsNote: 'Имя в списке, это тест или экзамен',
      remove: exam ? 'Удалить экзамен' : 'Удалить тест', removeNote: 'Вместе со ссылками и результатами',
    },
  });
}
const WORDS = { test: build(false), exam: build(true) };
export const sendWords = (exam: boolean) => WORDS[exam ? 'exam' : 'test'];

/** «Тесты»: the page of all tests and exams, and a card of it. */
export const TESTS = tied({
  title: 'Тесты', exams: 'Экзамены', add: 'Новый тест', addExam: 'Новый экзамен',
  questions, notSent: 'Ещё не отправлен', unfinished: (n: number) => `Дописать: ${n}`,
  edit: 'Изменить', results: 'Результаты', link: 'Ссылка', moreLinks: (n: number) => `Ещё ${count(n, 'ссылка', 'ссылки', 'ссылок')}`,
  game: 'Провести игру в классе', removeAsk: (name: string) => `Удалить «${name}»?`, removeText: 'Вопросы, ссылки и все результаты пропадут.', removed: (exam: boolean) => `${exam ? 'Экзамен' : 'Тест'} удалён.`,
});
