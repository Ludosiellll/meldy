/**
 * «Письменная подготовка» (owner, 04.12: «мы 21 декабря будем писать аккредитацию, 4 вопроса на каждый билет, 120
 * вопросов… нужно будет письменно вручную отвечать»; «на билет каждый у нас по 45 минут будет»): the exam's
 * questions with their answer points, studied by writing from memory and checking oneself against the points.
 *
 * Pure: the page gives the sheet's questions (GET /api/oral/sheet), their blocks (lib/exams/cheatSheet buildSheet:
 * each point's history of namings and misses) and the moment; this module says what to do today, what a ticket holds
 * and what a self-checked answer saves. The rule of «выучено» is the app's own (cheatSheet.ts): a point named in two
 * answers on different days, 20 hours apart, with a miss starting the count again. A self-check writes the same
 * oral_point events as a checked answer (record_oral_attempt), so «Осталось выучить», the day plan and the group's
 * figures count it with no change.
 */
import { localDateKey } from '../../utils/streak';
import { gradeAnswer } from '../oral/oralGrade';
import type { OralAttemptPayload, OralAttemptPoint } from '../oral/oralPersistence';
import { blockKind, localDayOf, type SheetBlock, type SheetQuestion } from './cheatSheet';
import { questionFacts, type QuestionFacts } from './learnFacts';

/** How a point came out in a self-check: written whole, in part, or left out. */
export type Mark = 'covered' | 'partial' | 'missing';

/**
 * The door for an exam by tickets with ready answers: the editor with the list of tickets and the lectures (the files
 * with answers). «Новый экзамен» itself is the import page; this is its second door.
 */
export const TICKETS_EDITOR_PATH = '/exams/new/list';

/** A ticket's time at the owner's accreditation: 45 minutes for 4 questions; other sizes in proportion, to 5 minutes. */
export const TICKET_MINUTES_FOR_FOUR = 45;
/** The last days before the exam are for whole tickets: new questions are planned to end this many days earlier. */
export const TICKET_DAYS = 3;
/** New questions a day when the exam has no date. */
export const NEW_PER_DAY = 10;
/** More new questions than this in a day is no longer learning: the rest waits for tomorrow, and the page says so. */
export const NEW_PER_DAY_MAX = 24;
const DAY_MS = 86_400_000;

export function ticketMinutes(questions: number): number {
  return Math.max(10, Math.round((TICKET_MINUTES_FOR_FOUR * questions) / 4 / 5) * 5);
}

/**
 * new — has points, never answered; review — answered on an earlier day, not learned yet (or a point was missed);
 * wait — answered today, comes back tomorrow; learned — every main point written on two days; none — no points to
 * check against (not in the lectures, or not prepared yet).
 */
export type WrittenStatus = 'new' | 'review' | 'wait' | 'learned' | 'none';

export interface WrittenItem {
  question: SheetQuestion;
  block: SheetBlock | undefined;
  facts: QuestionFacts;
  status: WrittenStatus;
  /** The first and the latest answer of the question (ms); null — never answered. */
  firstAt: number | null;
  lastAt: number | null;
  /** The subject: the lecture the answer came from, else the list's section number. */
  subject: string;
}

function answerTimes(block: SheetBlock | undefined): { first: number | null; last: number | null } {
  let first: number | null = null;
  let last: number | null = null;
  for (const line of block?.lines ?? []) {
    for (const event of line.status.history) {
      const at = Date.parse(event.at);
      if (!Number.isFinite(at)) continue;
      if (first === null || at < first) first = at;
      if (last === null || at > last) last = at;
    }
  }
  return { first, last };
}

/** A file of answers is often headed «Вопросы и ответы по ТРПО» or «… по предмету «Тестирование ПО»»: the subject is
 *  the words after it. Any other title stays as it is. */
const ANSWERS_HEAD = /^вопросы\s+и\s+ответы\s+по\s+(?:(?:предмету|дисциплине|курсу)\s+)?/i;

export function subjectName(title: string): string {
  const clean = title.trim();
  const rest = clean.replace(ANSWERS_HEAD, '').replace(/^[«"„“]+|[»"“”]+$/g, '').trim();
  return rest.length >= 2 ? rest : clean;
}

export function subjectOf(question: SheetQuestion, sectionTitles: readonly string[] = []): string {
  const fromLecture = subjectName(question.rubric?.materials[0]?.title ?? '');
  if (fromLecture) return fromLecture;
  if (question.section !== null) return sectionTitles[question.section - 1]?.trim() || `Раздел ${question.section}`;
  return '';
}

/** Every question of the sheet with what the student has done with it by `now`. */
export function writtenItems(
  questions: readonly SheetQuestion[],
  blocks: readonly SheetBlock[],
  now: number = Date.now(),
  sectionTitles: readonly string[] = [],
): WrittenItem[] {
  const byId = new Map(blocks.map((block) => [block.questionId, block]));
  const today = localDayOf(now);
  return questions
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((question) => {
      const block = byId.get(question.question_id);
      const facts = questionFacts(question, block);
      const { first, last } = answerTimes(block);
      let status: WrittenStatus;
      if (blockKind(question) !== 'lines' || !block || block.lines.length === 0) status = 'none';
      else if (facts.state === 3) status = 'learned';
      else if (last === null) status = 'new';
      else if (localDayOf(last) === today && !facts.missed) status = 'wait';
      else status = 'review';
      return { question, block, facts, status, firstAt: first, lastAt: last, subject: subjectOf(question, sectionTitles) };
    });
}

/** Whole days from today to the exam's day ('yyyy-MM-dd'); 0 — the exam is today; below 0 — it has passed; null — no date. */
export function daysToExam(examDate: string | null | undefined, now: number = Date.now()): number | null {
  if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return null;
  const exam = Date.parse(`${examDate}T00:00:00`);
  const today = Date.parse(`${localDayOf(now)}T00:00:00`);
  if (!Number.isFinite(exam) || !Number.isFinite(today)) return null;
  return Math.round((exam - today) / DAY_MS);
}

/**
 * What today holds. By the date while the exam is ahead (or today). Once it has passed (`daysLeft` below 0) no day has a
 * share: every start brings the next ten new questions, however many were started today.
 */
export interface TodayPlan {
  /** Answered before today and not learned: the oldest answer first, a missed one before the rest. */
  reviews: WrittenItem[];
  /** New questions for today, in the list's order. */
  fresh: WrittenItem[];
  /** New questions left after today's. */
  newLater: number;
  /** New questions the plan gives a day (before what was already started today is taken off). */
  perDay: number;
  /** New questions started today already. */
  startedToday: number;
  daysLeft: number | null;
  learned: number;
  /** Questions that have points (the ones this page can teach). */
  total: number;
  /** Questions with no points: not in the lectures, or not prepared yet. */
  without: number;
}

export function planToday(items: readonly WrittenItem[], now: number = Date.now(), examDate?: string | null): TodayPlan {
  const today = localDayOf(now);
  const withPoints = items.filter((item) => item.status !== 'none');
  const fresh = withPoints.filter((item) => item.status === 'new');
  const startedToday = withPoints.filter((item) => item.firstAt !== null && localDayOf(item.firstAt) === today).length;
  const daysLeft = daysToExam(examDate, now);
  const toStart = fresh.length + startedToday; // what was new this morning
  const passed = daysLeft !== null && daysLeft < 0;
  const learnDays = daysLeft === null || passed ? null : Math.max(1, daysLeft - TICKET_DAYS);
  const perDay = Math.min(NEW_PER_DAY_MAX, learnDays === null ? NEW_PER_DAY : Math.ceil(toStart / learnDays));
  const take = Math.max(0, Math.min(fresh.length, passed ? perDay : perDay - startedToday));
  const reviews = withPoints
    .filter((item) => item.status === 'review')
    .sort((a, b) => Number(b.facts.missed) - Number(a.facts.missed) || (a.lastAt ?? 0) - (b.lastAt ?? 0) || a.question.position - b.question.position);
  return {
    reviews,
    fresh: fresh.slice(0, take),
    newLater: fresh.length - take,
    perDay,
    startedToday,
    daysLeft,
    learned: withPoints.filter((item) => item.status === 'learned').length,
    total: withPoints.length,
    without: items.length - withPoints.length,
  };
}

export interface SubjectProgress {
  subject: string;
  total: number;
  learned: number;
  /** Answered at least once, not learned yet. */
  started: number;
}

/** New questions are read and written in groups of about this many (the live walk of 04.12: with nine answers read
 *  in a row the first is forgotten by its turn). */
export const READ_GROUP = 3;

/** `items` in their order, cut into groups of about `size`: as equal as they come, so a lone question is left for
 *  a group of its own only when it is the only one. */
export function readGroups<T>(items: readonly T[], size: number = READ_GROUP): T[][] {
  const count = Math.ceil(items.length / Math.max(1, size));
  const out: T[][] = [];
  let at = 0;
  for (let group = 0; group < count; group += 1) {
    const take = Math.ceil((items.length - at) / (count - group));
    out.push(items.slice(at, at + take));
    at += take;
  }
  return out;
}

/** Progress by subject, in the order the subjects first appear in the list; questions without points are left out. */
export function bySubject(items: readonly WrittenItem[]): SubjectProgress[] {
  const out = new Map<string, SubjectProgress>();
  for (const item of items) {
    if (item.status === 'none') continue;
    const row = out.get(item.subject) ?? { subject: item.subject, total: 0, learned: 0, started: 0 };
    row.total += 1;
    if (item.status === 'learned') row.learned += 1;
    else if (item.status !== 'new') row.started += 1;
    out.set(item.subject, row);
  }
  return [...out.values()];
}

export interface WrittenTicket {
  /** The department's number of the ticket; null — a ticket made up here (one question a subject). */
  number: number | null;
  items: WrittenItem[];
}

/** The exam's own tickets (ticket_layout.tickets) whose every question has points, in their order. */
export function fixedTickets(items: readonly WrittenItem[], tickets: ReadonlyArray<{ number: number; question_ids: string[] }> | undefined): WrittenTicket[] {
  const byId = new Map(items.map((item) => [item.question.question_id, item]));
  const out: WrittenTicket[] = [];
  for (const ticket of tickets ?? []) {
    const found = ticket.question_ids.map((id) => byId.get(id)).filter((item): item is WrittenItem => Boolean(item) && item!.status !== 'none');
    if (found.length > 0 && found.length === ticket.question_ids.length) out.push({ number: ticket.number, items: found });
  }
  return out;
}

/**
 * A ticket to write now: one of the exam's own (`random` picks which), else one question from each subject, up to
 * `size`. The ticket the student has seen least comes first: the one whose latest answer is the oldest.
 */
export function drawTicket(
  items: readonly WrittenItem[],
  tickets: ReadonlyArray<{ number: number; question_ids: string[] }> | undefined,
  size: number,
  random: () => number = Math.random,
): WrittenTicket | null {
  const fixed = fixedTickets(items, tickets);
  if (fixed.length > 0) {
    const age = (ticket: WrittenTicket) => Math.max(...ticket.items.map((item) => item.lastAt ?? 0));
    const oldest = Math.min(...fixed.map(age));
    const pool = fixed.filter((ticket) => age(ticket) === oldest);
    return pool[Math.floor(random() * pool.length)] ?? pool[0];
  }
  const withPoints = items.filter((item) => item.status !== 'none');
  if (withPoints.length === 0) return null;
  const groups = new Map<string, WrittenItem[]>();
  for (const item of withPoints) groups.set(item.subject, [...(groups.get(item.subject) ?? []), item]);
  const picked: WrittenItem[] = [];
  const pick = (pool: WrittenItem[]) => pool[Math.floor(random() * pool.length)] ?? pool[0];
  for (const pool of groups.values()) {
    if (picked.length >= size) break;
    picked.push(pick(pool));
  }
  while (picked.length < Math.min(size, withPoints.length)) {
    const rest = withPoints.filter((item) => !picked.includes(item));
    picked.push(pick(rest));
  }
  return { number: null, items: picked };
}

export interface MarkCounts {
  covered: number;
  partial: number;
  missing: number;
  total: number;
}

export function countMarks(marks: Readonly<Record<string, Mark>>, pointIds: readonly string[]): MarkCounts {
  const counts: MarkCounts = { covered: 0, partial: 0, missing: 0, total: pointIds.length };
  for (const id of pointIds) {
    const mark = marks[id];
    if (mark) counts[mark] += 1;
  }
  return counts;
}

const clip = (value: string, max: number): string => value.trim().slice(0, max);

/**
 * A self-checked answer as record_oral_attempt takes it: each point with the student's own mark, the score and the
 * grade by the app's formula (oralGrade), no follow-up, no model's words. Throws when a point has no mark.
 */
export function selfAttempt(input: {
  attemptId: string;
  question: SheetQuestion;
  marks: Readonly<Record<string, Mark>>;
  durationSeconds: number;
  localDate?: string;
}): OralAttemptPayload {
  const rubric = input.question.rubric;
  if (!rubric || rubric.points.length === 0) throw new Error('no points to check against');
  const material = rubric.materials[0] ?? null;
  const points: OralAttemptPoint[] = rubric.points.map((point) => {
    const status = input.marks[point.id];
    if (!status) throw new Error(`no mark for ${point.id}`);
    return {
      id: point.id,
      title: clip(point.title, 120),
      essential: point.essential === true,
      status,
      student_quote: '',
      comment: '',
      source_ids: point.source_ids,
      material_id: material?.material_id ?? null,
      source_quote: clip(point.source_quote, 300),
      source_label: clip(material?.title ?? '', 120),
      live: false,
    };
  });
  const grade = gradeAnswer(points.map((point) => ({ id: point.id, essential: point.essential, status: point.status })), null);
  if (grade.score === null || grade.grade === null) throw new Error('no grade to save');
  for (const point of points) {
    const credit = grade.credits[point.id];
    if (typeof credit === 'number') point.credit = credit;
  }
  return {
    attempt_id: input.attemptId,
    local_date: input.localDate ?? localDateKey(),
    exam_question_id: input.question.question_id,
    rubric_id: rubric.rubric_id,
    material_id: material?.material_id ?? null,
    duration_seconds: Math.max(0, Math.min(3600, Math.round(input.durationSeconds))),
    input: 'text',
    score: grade.score,
    grade: grade.grade,
    confidence: null,
    verdict: '',
    points,
    followup: null,
    errors: [],
    make_card: false,
  };
}

/** A new id for an attempt, in the form record_oral_attempt takes (8..64 of A-Za-z0-9_-). */
export function newAttemptId(random: () => number = Math.random, now: number = Date.now()): string {
  const tail = Array.from({ length: 10 }, () => Math.floor(random() * 36).toString(36)).join('');
  return `w${now.toString(36)}${tail}`;
}
