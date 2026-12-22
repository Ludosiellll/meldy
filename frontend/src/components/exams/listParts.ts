/**
 * A long list of questions folded into its parts (owner's review of 2026-12-22: a list of 120 was 46 phone screens).
 * The parts are the department's sections; a list without them is cut by number, «Вопросы 1–20». The order and the
 * numbers stay the department's. The topics of «Осталось выучить», which gather questions of one lecture from all over
 * the list, stand beside the list already: the list stays the place to find a question by its number.
 */
import type { FixedTicket, TicketLayout } from '../../api/exams';
import { pluralRu } from '../conversation/visuals';
import { NBSP, numberOf } from './sheetModel';
import type { SheetRowView } from './ExamSheet';

/** A list of this many questions, or fewer, is shown whole. */
export const SHORT_LIST = 25;
/** A part cut by number has this many questions at most. */
export const PART_SIZE = 20;

export interface ListPart {
  /** «1», «2»…: its place in the whole list, the same under any filter (?part=2.3). */
  key: string;
  title: string;
  /** «билеты 1–5», when the department's tickets go through the list in order and none is split between parts. */
  tickets: string | null;
  ids: ReadonlySet<string>;
}

type PartQuestion = Pick<SheetRowView['question'], 'id' | 'section' | 'label' | 'position'>;

function range(one: string, many: string, from: string, to: string): string {
  return from === to ? `${one}${NBSP}${from}` : `${many}${NBSP}${from}–${to}`;
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

/** The department's own tickets as they lie in the list: each one is a run of questions, one after another. */
function ticketsInOrder(questions: readonly PartQuestion[], layout: TicketLayout): FixedTicket[] | null {
  const tickets = layout.mode === 'fixed' ? layout.tickets ?? [] : [];
  if (tickets.length === 0) return null;
  const flat = tickets.flatMap((ticket) => ticket.question_ids);
  return flat.length === questions.length && flat.every((id, index) => id === questions[index].id) ? tickets : null;
}

/** The parts of the whole list, in the department's order. */
export function listParts(questions: readonly PartQuestion[], layout: TicketLayout): ListPart[] {
  const parts: Array<Omit<ListPart, 'key'>> = [];
  const numbered = (items: readonly PartQuestion[]) => range('Вопрос', 'Вопросы', numberOf(items[0]), numberOf(items[items.length - 1]));
  const add = (title: string, items: readonly PartQuestion[], tickets: string | null = null) =>
    parts.push({ title, tickets, ids: new Set(items.map((item) => item.id)) });

  if (questions.some((question) => question.section !== null)) {
    // The list's own headings: a new part where the section changes (a question without one stays with those above it).
    const groups: Array<{ section: number | null; items: PartQuestion[] }> = [];
    for (const question of questions) {
      const last = groups[groups.length - 1];
      if (!last || (question.section !== null && question.section !== last.section)) groups.push({ section: question.section, items: [question] });
      else last.items.push(question);
    }
    for (const { section, items } of groups) {
      if (section === null) {
        for (const chunk of chunks(items, PART_SIZE)) add(numbered(chunk), chunk);
        continue;
      }
      const title = layout.section_titles?.[section - 1]?.trim() || `Раздел${NBSP}${section}`;
      if (items.length <= SHORT_LIST) add(title, items);
      else for (const chunk of chunks(items, PART_SIZE)) add(`${title}: ${numbered(chunk).toLowerCase()}`, chunk);
    }
  } else {
    const tickets = ticketsInOrder(questions, layout);
    const per = tickets?.[0].question_ids.length ?? 0;
    // A ticket is never split between two parts.
    const even = tickets !== null && per > 0 && per <= PART_SIZE && tickets.every((ticket) => ticket.question_ids.length === per);
    const size = even ? Math.floor(PART_SIZE / per) * per : PART_SIZE;
    chunks(questions, size).forEach((chunk, index) => {
      const own = even ? tickets.slice((index * size) / per, (index * size + chunk.length) / per) : [];
      add(numbered(chunk), chunk, own.length > 0 ? range('билет', 'билеты', String(own[0].number), String(own[own.length - 1].number)) : null);
    });
  }
  return parts.map((part, index) => ({ ...part, key: String(index + 1) }));
}

const questionsWord = (count: number) => `${count}${NBSP}${pluralRu(count, ['вопрос', 'вопроса', 'вопросов'])}`;

/** What the line of a part says under its name. */
export function partLine(
  part: Pick<ListPart, 'tickets'>,
  rows: ReadonlyArray<Pick<SheetRowView, 'coverage' | 'readiness' | 'selfRating'>>,
  view: {
    /** A filter is on: `rows` are only the questions it found. */
    filtered: boolean;
    /** «Самооценка». */
    rating: boolean;
    /** A check against the lectures is going on. */
    checking: boolean;
    /** The status says already that the lectures have almost none of the answers. */
    quietGaps: boolean;
  },
): string {
  const total = rows.length;
  const bits = [questionsWord(total)];
  if (view.filtered) return bits[0];
  if (view.rating) return `${bits[0]}, отмечено${NBSP}${rows.filter((row) => row.selfRating !== null).length}`;
  if (part.tickets) bits.push(part.tickets);
  if (view.checking) {
    bits.push(`проверено${NBSP}${rows.filter((row) => row.coverage !== 'checking' && row.coverage !== 'unmapped').length}`);
    return bits.join(', ');
  }
  const learned = rows.filter((row) => row.readiness === 'confirmed').length;
  const started = rows.filter((row) => row.readiness === 'once').length;
  const none = view.quietGaps ? 0 : rows.filter((row) => row.coverage === 'none').length;
  if (learned > 0) bits.push(`${pluralRu(learned, ['выучен', 'выучено', 'выучено'])}${NBSP}${learned}`);
  if (started > 0) bits.push(`${pluralRu(started, ['начат', 'начато', 'начато'])}${NBSP}${started}`);
  if (none > 0) bits.push(`нет в${NBSP}лекциях${NBSP}${none}`);
  return bits.join(', ');
}
