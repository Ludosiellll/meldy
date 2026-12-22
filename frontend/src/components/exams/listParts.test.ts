import { describe, expect, it } from 'vitest';
import type { TicketLayout } from '../../api/exams';
import { listParts, partLine } from './listParts';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const list = (count: number, section: (n: number) => number | null = () => null) =>
  Array.from({ length: count }, (_, index) => ({ id: `q${index + 1}`, position: index + 1, label: String(index + 1), section: section(index + 1) }));
const random: TicketLayout = { mode: 'random', per_ticket: 2 };
const view = (questions: ReturnType<typeof list>, layout: TicketLayout) => listParts(questions, layout).map((part) => [plain(part.title), part.ids.size, part.tickets && plain(part.tickets)]);

describe('listParts', () => {
  it('a list without sections is cut by number, in the department’s order', () => {
    expect(view(list(45), random)).toEqual([['Вопросы 1–20', 20, null], ['Вопросы 21–40', 20, null], ['Вопросы 41–45', 5, null]]);
    expect(view(list(41), random)[2]).toEqual(['Вопрос 41', 1, null]);
  });

  it('the department’s own tickets are not split between parts, and the line names them', () => {
    const questions = list(42);
    const tickets = (order = questions) => Array.from({ length: 14 }, (_, t) => ({ number: t + 1, question_ids: order.slice(t * 3, t * 3 + 3).map((q) => q.id) }));
    expect(view(questions, { mode: 'fixed', per_ticket: 3, tickets: tickets() })).toEqual([
      ['Вопросы 1–18', 18, 'билеты 1–6'],
      ['Вопросы 19–36', 18, 'билеты 7–12'],
      ['Вопросы 37–42', 6, 'билеты 13–14'],
    ]);
    // Tickets that take questions from all over the list: nothing true to say about them here.
    expect(view(questions, { mode: 'fixed', per_ticket: 3, tickets: tickets([...questions].reverse()) })[0]).toEqual(['Вопросы 1–20', 20, null]);
  });

  it('sections are the parts; one longer than 25 is cut by number under its name', () => {
    const layout: TicketLayout = { mode: 'sections', per_ticket: 2, section_titles: ['Деньги', ''] };
    expect(view(list(50, (n) => (n <= 10 ? 1 : 2)), layout)).toEqual([['Деньги', 10, null], ['Раздел 2: вопросы 11–30', 20, null], ['Раздел 2: вопросы 31–50', 20, null]]);
  });

  it('every question is in one part', () => {
    const questions = list(97, (n) => (n < 8 ? null : n % 30 === 0 ? null : n < 50 ? 1 : 2));
    const ids = listParts(questions, random).flatMap((part) => [...part.ids]);
    expect(ids).toEqual(questions.map((q) => q.id));
  });
});

describe('partLine', () => {
  const row = (coverage: 'full' | 'none' | 'checking' | 'unmapped', readiness: 'confirmed' | 'once' | 'untested' = 'untested') => ({ coverage, readiness, selfRating: null });
  const base = { filtered: false, rating: false, checking: false, quietGaps: false };
  it('says how many are learned, started and in no lecture; nothing that is zero', () => {
    const rows = [row('full', 'confirmed'), row('full', 'once'), row('none')];
    expect(plain(partLine({ tickets: 'билет 1' }, rows, base))).toBe('3 вопроса, билет 1, выучен 1, начат 1, нет в лекциях 1');
    expect(plain(partLine({ tickets: null }, rows, { ...base, quietGaps: true }))).toBe('3 вопроса, выучен 1, начат 1');
    expect(plain(partLine({ tickets: null }, [row('full')], base))).toBe('1 вопрос');
  });
  it('during a check says how far it got here', () => {
    expect(plain(partLine({ tickets: null }, [row('full'), row('checking'), row('unmapped')], { ...base, checking: true }))).toBe('3 вопроса, проверено 1');
  });
});
