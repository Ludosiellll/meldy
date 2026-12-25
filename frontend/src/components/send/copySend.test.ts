import { describe, expect, it } from 'vitest';
import { NBSP } from '../containers/copyImport';
import { linkCounts, linkState, sendWords, TESTS } from './copySend';

const plain = (text: string) => text.split(NBSP).join(' ');
const T = sendWords(false);
const E = sendWords(true);

describe('the words of the sending (DESIGN §6)', () => {
  it('count days, minutes, seconds and questions', () => {
    expect(plain(T.rows.closes.days('30 декабря', 7))).toBe('До 30 декабря, 7 дней');
    expect([20, 60].map((n) => plain(T.rows.time.some(n)))).toEqual(['20 минут', '1 час']);
    expect([T.rows.count.all(8), T.rows.count.most(200)].map(plain)).toEqual(['Все, 8', '200, больше нельзя']);
    expect([1, 3].map((n) => plain(T.rows.leaves.some(n)))).toEqual(['После 1 ухода', 'После 3 уходов']);
    expect(plain(T.game.fit(5))).toBe('Для игры подходят 5 вопросов.');
    expect(plain(T.game.fit(1))).toBe('Для игры подходит 1 вопрос.');
    expect([1, 2].map((n) => plain(TESTS.moreLinks(n)))).toEqual(['Ещё 1 ссылка', 'Ещё 2 ссылки']);
  });
  it('say what happens to a link that is closed or changed', () => {
    expect(plain(T.ask.closeText(3))).toBe('Сейчас тест пишут 3 ученика. Засчитаем ответы, которые уже есть.');
    expect(plain(T.ask.closeText(21))).toContain('пишет 21 ученик');
    expect(plain(T.edit.locked(true))).toBe('Тест по этой ссылке уже пишут. Время, порядок и число вопросов, защиту от списывания поменять нельзя. Остальное можно.');
    expect(plain(T.edit.locked(false))).toContain('уже писали');
  });
  it('say how a link is and who has written', () => {
    const now = new Date('2026-12-23T10:00:00');
    expect(linkState({ state: 'closed', opens_at: null, closes_at: null }, now)).toBe('Закрыта');
    expect(linkState({ state: 'open', opens_at: null, closes_at: null }, now)).toBe('Открыта без срока');
    expect(plain(linkState({ state: 'open', opens_at: null, closes_at: new Date('2026-12-30T23:59:00').toISOString() }, now))).toBe('Открыта до 30 декабря');
    expect(linkCounts({ writing: 3, finished: 9, avg_percent: 64.4 }).map(plain)).toEqual(['Пишут 3', 'Сдали 9', 'Средний результат 64 %']);
    expect(linkCounts({ writing: 1, finished: 1, avg_percent: null }).map(plain)).toEqual(['Пишет 1', 'Сдал 1']);
    expect(linkCounts({ writing: 0, finished: 0, avg_percent: null })).toEqual([]);
  });
  it('are those of an exam in an exam', () => {
    expect([E.title, E.rows.options.same, E.rows.who.options.members, E.page.remove].map(plain)).toEqual(['Отправить участникам', 'Как в экзамене', 'Только участники экзамена', 'Удалить экзамен']);
    expect(plain(E.ask.closeText(5))).toContain('экзамен пишут 5 участников');
  });
});
