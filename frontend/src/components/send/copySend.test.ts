import { describe, expect, it } from 'vitest';
import { NBSP } from '../containers/copyImport';
import { sendWords, TESTS } from './copySend';

const plain = (text: string) => text.split(NBSP).join(' ');
const T = sendWords(false);
const E = sendWords(true);

describe('the words of the sending (DESIGN §6)', () => {
  it('count days, minutes, seconds and questions', () => {
    expect(plain(T.rows.until.day('30 декабря', 7))).toBe('До 30 декабря, 7 дней');
    expect([20, 60].map((n) => plain(T.rows.time.of(n)))).toEqual(['20 минут', '1 час']);
    expect([8, 960].map((n) => plain(T.rows.count.all(n)))).toEqual(['Все, 8', '200, больше нельзя']);
    expect([1, 3].map((n) => plain(T.rows.leaves.after(n)))).toEqual(['После 1 ухода', 'После 3 уходов']);
    expect(plain(T.game.fit(5))).toBe('В игру войдут 5 вопросов. Порядка, пар, пропусков и развёрнутых ответов в игре не бывает.');
    expect(plain(T.game.fit(1))).toContain('В игру войдёт 1 вопрос.');
    expect([1, 2].map((n) => plain(TESTS.moreLinks(n)))).toEqual(['Ещё 1 ссылка', 'Ещё 2 ссылки']);
  });
  it('say what happens to a link that is closed or changed', () => {
    expect(plain(T.close.writing(3))).toBe('Сейчас тест пишут 3 ученика. Засчитаем ответы, которые уже есть.');
    expect(plain(T.close.writing(21))).toContain('пишет 21 ученик');
    expect(plain(T.edit.locked(true))).toBe('Тест по этой ссылке уже пишут. Время, порядок и число вопросов, защиту от списывания поменять нельзя. Остальное можно.');
    expect(plain(T.edit.locked(false))).toContain('уже писали');
  });
  it('are those of an exam in an exam', () => {
    expect([E.title, E.rows.options.same, E.rows.who.members, E.page.remove].map(plain)).toEqual(['Отправить участникам', 'Как в экзамене', 'Только участники экзамена', 'Удалить экзамен']);
    expect(plain(E.close.writing(5))).toContain('экзамен пишут 5 участников');
  });
});
