import { describe, expect, it } from 'vitest';
import type { LearningEvent } from '../../api/learning';
import { buildSheet, localDayOf, type SheetQuestion } from './cheatSheet';
import {
  bySubject,
  countMarks,
  daysToExam,
  drawTicket,
  fixedTickets,
  newAttemptId,
  planToday,
  selfAttempt,
  ticketMinutes,
  writtenItems,
  readGroups,
  subjectName,
} from './written';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hash = (n: number) => n.toString(16).padStart(32, '0');
const NOW = Date.parse('2026-12-04T12:00:00');
const at = (day: string, hour = 10) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString();

function question(n: number, subject = 'Ботаника', points = 3, withPoints = true): SheetQuestion {
  return {
    question_id: uuid(n),
    position: n,
    label: String(n),
    section: null,
    text: `Вопрос ${n}?`,
    question_hash: hash(n),
    coverage: 'full',
    coverage_method: 'lexical',
    coverage_reason: '',
    missing_note: '',
    rubric: withPoints
      ? {
          rubric_id: uuid(1000 + n),
          built_at: '2026-12-01T10:00:00Z',
          coverage: 'full',
          coverage_note: '',
          materials: [{ key: 'M1', material_id: uuid(5000 + (subject === 'Ботаника' ? 1 : 2)), title: subject }],
          points: Array.from({ length: points }, (_, k) => ({
            id: `p${k + 1}`,
            title: `Пункт ${k + 1} вопроса ${n}`,
            short: '',
            essential: true,
            source_quote: `Текст пункта ${k + 1} вопроса ${n}.`,
            source_ids: [],
          })),
          origin: 'answer',
        }
      : null,
  };
}

let seq = 0;
function answered(q: SheetQuestion, when: string, statuses: Array<'covered' | 'partial' | 'missing'>): LearningEvent[] {
  return q.rubric!.points.map((point, k) => {
    seq += 1;
    const status = statuses[k] ?? statuses[0];
    return {
      id: `e-${seq}`,
      created_at: when,
      local_date: localDayOf(Date.parse(when)),
      material_id: null,
      kind: 'oral_point',
      item_key: `oral:${q.rubric!.rubric_id}:${point.id}`,
      correct: status === 'covered',
      score: null,
      confidence: null,
      source_ids: [],
      session_id: `s-${when}-${q.position}`,
      payload: { v: 1, rubric_id: q.rubric!.rubric_id, point_id: point.id, question_hash: q.question_hash, title: point.title, status },
    } as LearningEvent;
  });
}

function items(questions: SheetQuestion[], events: LearningEvent[] = [], now = NOW) {
  return writtenItems(questions, buildSheet(questions, events, now).blocks, now);
}

describe('«Письменная подготовка»: what a question is today', () => {
  it('new, waiting until tomorrow, due for a review, learned, or without points', () => {
    const qs = [question(1), question(2), question(3), question(4), question(5, 'Ботаника', 3, false)];
    const events = [
      ...answered(qs[1], at('2026-12-04', 9), ['covered']), // today, all written: tomorrow
      ...answered(qs[2], at('2026-12-02'), ['covered']), // two days ago: a review today
      ...answered(qs[3], at('2026-12-01'), ['covered']),
      ...answered(qs[3], at('2026-12-03'), ['covered']), // on two days: learned
    ];
    const made = items(qs, events);
    expect(made.map((item) => item.status)).toEqual(['new', 'wait', 'review', 'learned', 'none']);
    expect(made[2].lastAt).toBe(Date.parse(at('2026-12-02')));
    expect(made[0].firstAt).toBeNull();
    expect(made[0].subject).toBe('Ботаника');
  });

  it('a point missed today keeps the question for another try today', () => {
    const qs = [question(1)];
    const made = items(qs, answered(qs[0], at('2026-12-04', 9), ['covered', 'missing', 'covered']));
    expect(made[0].status).toBe('review');
    expect(made[0].facts.missed).toBe(true);
  });
});

describe('today’s plan', () => {
  it('spreads the new questions over the days before the last three, reviews first', () => {
    const qs = Array.from({ length: 30 }, (_, n) => question(n + 1));
    const events = [...answered(qs[28], at('2026-12-02'), ['covered']), ...answered(qs[29], at('2026-12-03'), ['covered', 'missing', 'covered'])];
    const plan = planToday(items(qs, events), NOW, '2026-12-21');
    expect(plan.daysLeft).toBe(17);
    // 28 new over 17 − 3 = 14 days: two a day
    expect(plan.perDay).toBe(2);
    expect(plan.fresh.map((item) => item.question.position)).toEqual([1, 2]);
    expect(plan.newLater).toBe(26);
    // the missed one before the other, whatever its date
    expect(plan.reviews.map((item) => item.question.position)).toEqual([30, 29]);
    expect(plan).toMatchObject({ learned: 0, total: 30, without: 0, startedToday: 0 });
  });

  it('takes off the day’s share what was started today, and never plans more than a day can hold', () => {
    const qs = Array.from({ length: 12 }, (_, n) => question(n + 1));
    const events = [...answered(qs[0], at('2026-12-04', 8), ['covered']), ...answered(qs[1], at('2026-12-04', 8), ['covered'])];
    const plan = planToday(items(qs, events), NOW, '2026-12-08');
    // 12 were new this morning, one learning day left (4 − 3): all of them, two are done
    expect(plan.perDay).toBe(12);
    expect(plan.startedToday).toBe(2);
    expect(plan.fresh).toHaveLength(10);
    const many = planToday(items(Array.from({ length: 80 }, (_, n) => question(n + 1))), NOW, '2026-12-05');
    expect(many.perDay).toBe(24);
    expect(many.fresh).toHaveLength(24);
    expect(many.newLater).toBe(56);
    // no date: ten a day
    expect(planToday(items(Array.from({ length: 80 }, (_, n) => question(n + 1))), NOW, null).fresh).toHaveLength(10);
  });

  it('has no day’s share once the exam has passed: every start brings the next ten', () => {
    const qs = Array.from({ length: 30 }, (_, n) => question(n + 1));
    const events = [...answered(qs[0], at('2026-12-04', 8), ['covered']), ...answered(qs[1], at('2026-12-02'), ['covered'])];
    const plan = planToday(items(qs, events), NOW, '2026-12-03');
    expect(plan.daysLeft).toBe(-1);
    expect(plan.startedToday).toBe(1);
    expect(plan.fresh).toHaveLength(10);
    expect(plan.reviews.map((item) => item.question.position)).toEqual([2]);
    // on the day itself the plan is still by the date
    expect(planToday(items(qs, events), NOW, '2026-12-04')).toMatchObject({ daysLeft: 0, perDay: 24 });
  });

  it('counts the days to the exam by the calendar', () => {
    expect(daysToExam('2026-12-21', NOW)).toBe(17);
    expect(daysToExam('2026-12-04', NOW)).toBe(0);
    expect(daysToExam('2026-11-30', NOW)).toBe(-4);
    expect(daysToExam(null, NOW)).toBeNull();
    expect(daysToExam('скоро', NOW)).toBeNull();
  });

  it('shows progress by subject in the list’s order', () => {
    const qs = [question(1, 'Ботаника'), question(2, 'Зоология'), question(3, 'Ботаника'), question(4, 'Зоология', 3, false)];
    const events = [...answered(qs[0], at('2026-12-01'), ['covered']), ...answered(qs[0], at('2026-12-03'), ['covered']), ...answered(qs[1], at('2026-12-03'), ['covered'])];
    expect(bySubject(items(qs, events))).toEqual([
      { subject: 'Ботаника', total: 2, learned: 1, started: 0 },
      { subject: 'Зоология', total: 1, learned: 0, started: 1 },
    ]);
  });
});

describe('the subject of a question', () => {
  it('is the lecture’s title, without the heading of an answers file', () => {
    expect(subjectName('Вопросы и ответы по ТРПО')).toBe('ТРПО');
    expect(subjectName('Вопросы и ответы по предмету «Тестирование программного обеспечения»')).toBe('Тестирование программного обеспечения');
    expect(subjectName('вопросы и ответы по дисциплине "Ботаника"')).toBe('Ботаника');
    // any other title is the subject as it is
    expect(subjectName(' Ботаника, лекция 4 ')).toBe('Ботаника, лекция 4');
    expect(subjectName('Ответы к экзамену')).toBe('Ответы к экзамену');
    expect(subjectName('Вопросы и ответы по')).toBe('Вопросы и ответы по');
    expect(subjectName('')).toBe('');
  });
});

describe('reading in groups', () => {
  it('cuts the new questions into groups of about three, as equal as they come', () => {
    const sizes = (count: number) => readGroups(Array.from({ length: count }, (_, at) => at)).map((group) => group.length);
    expect(sizes(9)).toEqual([3, 3, 3]);
    expect(sizes(10)).toEqual([3, 3, 2, 2]);
    expect(sizes(7)).toEqual([3, 2, 2]);
    expect(sizes(4)).toEqual([2, 2]);
    expect(sizes(2)).toEqual([2]);
    expect(sizes(1)).toEqual([1]);
    expect(sizes(0)).toEqual([]);
    // the order is the list's
    expect(readGroups([1, 2, 3, 4, 5]).flat()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('a ticket', () => {
  const qs = [question(1, 'Ботаника'), question(2, 'Зоология'), question(3, 'Ботаника'), question(4, 'Зоология'), question(5, 'Зоология', 3, false)];
  const tickets = [
    { number: 1, question_ids: [uuid(1), uuid(2)] },
    { number: 2, question_ids: [uuid(3), uuid(4)] },
    { number: 3, question_ids: [uuid(3), uuid(5)] }, // a question without points: the ticket cannot be checked
  ];

  it('is the exam’s own when it has them: whole, and the one seen longest ago first', () => {
    const fresh = items(qs);
    expect(fixedTickets(fresh, tickets).map((ticket) => ticket.number)).toEqual([1, 2]);
    const seen = items(qs, answered(qs[0], at('2026-12-03'), ['covered']));
    const drawn = drawTicket(seen, tickets, 4, () => 0);
    expect(drawn?.number).toBe(2);
    expect(drawn?.items.map((item) => item.question.position)).toEqual([3, 4]);
  });

  it('is made of one question a subject when the exam has no tickets', () => {
    const drawn = drawTicket(items(qs), undefined, 2, () => 0);
    expect(drawn?.number).toBeNull();
    expect(drawn?.items.map((item) => item.subject)).toEqual(['Ботаника', 'Зоология']);
    expect(drawTicket(items([question(9, 'Ботаника', 3, false)]), undefined, 4)).toBeNull();
  });

  it('takes 45 minutes for four questions, less for fewer', () => {
    expect(ticketMinutes(4)).toBe(45);
    expect(ticketMinutes(2)).toBe(25);
    expect(ticketMinutes(1)).toBe(10);
  });
});

describe('a self-checked answer', () => {
  it('is saved as the app saves a checked one: every point with its mark, the score by the app’s formula', () => {
    const q = question(7);
    const payload = selfAttempt({ attemptId: 'w-test-0001', question: q, marks: { p1: 'covered', p2: 'partial', p3: 'missing' }, durationSeconds: 412.6, localDate: '2026-12-04' });
    expect(payload).toMatchObject({
      attempt_id: 'w-test-0001',
      local_date: '2026-12-04',
      exam_question_id: q.question_id,
      rubric_id: q.rubric!.rubric_id,
      material_id: q.rubric!.materials[0].material_id,
      duration_seconds: 413,
      input: 'text',
      score: 50,
      grade: 3,
      followup: null,
      errors: [],
      make_card: false,
    });
    expect(payload.points.map((point) => [point.id, point.status, point.credit])).toEqual([
      ['p1', 'covered', 1],
      ['p2', 'partial', 0.5],
      ['p3', 'missing', 0],
    ]);
    expect(payload.points[0]).toMatchObject({ title: 'Пункт 1 вопроса 7', essential: true, student_quote: '', source_label: 'Ботаника' });
    expect(countMarks({ p1: 'covered', p2: 'partial', p3: 'missing' }, ['p1', 'p2', 'p3'])).toEqual({ covered: 1, partial: 1, missing: 1, total: 3 });
  });

  it('is not saved half-marked or without points', () => {
    const q = question(7);
    expect(() => selfAttempt({ attemptId: 'w-test-0002', question: q, marks: { p1: 'covered' }, durationSeconds: 1 })).toThrow();
    expect(() => selfAttempt({ attemptId: 'w-test-0003', question: question(8, 'Ботаника', 3, false), marks: {}, durationSeconds: 1 })).toThrow();
  });

  it('has an id the database takes', () => {
    expect(newAttemptId()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newAttemptId()).not.toBe(newAttemptId());
  });
});
