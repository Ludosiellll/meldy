import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { fetchMaterialEvents, fetchQuestionEvents, type LearningEvent } from '../api/learning';
import { syncFlashcards } from '../api/flashcards';
import { normalizeLayout, type ExamKind, type TicketLayout } from '../api/exams';
import { confidenceVsConfirmed, examSummary, statesByHash, type QuestionState } from '../lib/learning/readiness';
import type { ProgressCard } from '../utils/progressMetrics';
import {
  cardStates,
  dueCount,
  forecast,
  lectureRows,
  recallShare,
  recallTally,
  recallWindow,
  todoItems,
  weekLede,
  JOURNAL_START,
  LECTURE_RECALL_MIN,
  RECALL_MIN_ANSWERS,
  RECALL_WINDOW_DAYS,
  type CardStates,
  type ForecastDay,
  type LectureRow,
  type MaterialInput,
  type RecallWindow,
  type TodoItem,
} from '../utils/progressModel';
import { analysisCards } from '../utils/lectureCards';
import { isDateKey, localDateKey, shiftDateKey } from '../utils/streak';
import { pluralRu } from '../components/conversation/visuals';
import { confirmedShares } from '../components/exams/sheetModel';
import { percent } from '../lib/exams/ticketMath';
import { daysUntil, formatDay, KIND_WORDS, phoneExamDay, relativeDays, subjectOf } from '../lib/exams/format';
import { READINESS_LABELS } from '../lib/learning/readiness';
import { displayMaterialTitle } from '../utils/materialTitle';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { dueToday, laterTodayWords, originPhrase, originSplit, waitingNowWords, FOLLOW_UP_ORIGIN } from '../lib/learning/cardCounts';
import { answersByDay, studyDayKeys, studyStreak, type DayAnswers, type ExamQuestionDay } from '../lib/learning/studyDays';
import { fetchAnswerDays, isContainersUnavailable } from '../api/containers';
import SectionCrumb from '../components/SectionCrumb';
import { ty } from '../components/landing/typo';
import { usePhone } from '../lib/usePhone';
import '../styles/paper.css';
import type { OverviewContainer } from '../types/container';
import { containerDays, useContainerLayer, type ContainerLayer } from './containerLayer';
import { containerDateLine, containerFigure, containerQuestions, containerSizeLine } from './containerFigure';
import './Analytics.css';

/**
 * «Прогресс», reworked on 2026-10-04 (the owner: the old ledger of counters was hard to read and
 * «как-будто бессмысленна»). The page answers three questions and gives each a way to act:
 * - what you already know — the cards by state (закреплены, учатся, новые);
 * - how your memory works — the share of cards recalled in 30 days, from the journal (which starts
 *   on 2026-10-03: until 30 days fit after it, the period is «с 3 октября», said in every place);
 * - what comes next — the reviews of the coming week by the cards' schedule, and «Что подтянуть»:
 *   the gaps the data shows, each with one button.
 * Then the exams (confirmed by answers), every lecture with its state and next step, and the days
 * of study. The numbers come from utils/progressModel.ts (pure, tested); every block reads its own
 * source and fails on its own with «Попробовать ещё раз», never with zeros. No mastery percentage, no
 * invented scores: «Как считается» at the end says how each number is made.
 *
 * On a phone (10_Project/Phone_Declutter_2026-10-08) the three tiles are one card with the page's one
 * blue «К карточкам», a part without data is not drawn, the rows' actions are quiet links, the exam card
 * keeps its date, figure and foot (the dots stay on the exam sheet), and the map is one link row.
 */

const PAGE_SIZE = 1000;
const ACTIVITY_DAYS = 30;
/** The days of study are read 60 days back: a run of days in a row can be longer than the 30 days drawn. */
const studySince = (): string => shiftDateKey(localDateKey(), -(2 * ACTIVITY_DAYS));
/**
 * «Занятия по дням» are drawn as columns from this many days with answers (a phone and a computer); fewer, the sentence
 * says it all.
 */
export const PHONE_BAR_DAYS = 5;
const BAR_DAYS = 2;
/** Card answers of the journal: the 30 days of the share, with a margin for the time zone. */
const JOURNAL_DAYS = 32;
const LOADING_LINE_MS = 300;
/**
 * The page is drawn once, when its sources and the exam containers have answered, or after this long at most: blocks
 * that came one by one pushed the ones under them down (usability check m7: CLS 0.16–0.32). A source slower than this
 * fills its own block later.
 */
export const SETTLE_WAIT = { ms: 2500 };

type Source<T> = { status: 'loading' } | { status: 'ok'; data: T } | { status: 'error' };

interface MaterialRow extends MaterialInput {
  subject: string | null;
}

interface CardRow extends ProgressCard {
  material_id: string | null;
}

interface SessionRow {
  date: string;
  cards_reviewed: number | null;
}

interface LegacyExamRow {
  id: string;
  score: number | null;
  subject: string | null;
  completed_at: string | null;
  kind?: string | null;
}

interface MistakeRow {
  topic: string | null;
  material_id: string | null;
}

interface ExamBlock {
  id: string;
  title: string;
  kind: ExamKind;
  examDate: string | null;
  /** exams.mapped_at: the oldest mark of the current mapping, null before the first run. */
  mappedAt: string | null;
  total: number;
  coverage: { full: number; partial: number; none: number; unverified: number; unmapped: number };
  summary: ReturnType<typeof examSummary>;
  confidence: ReturnType<typeof confidenceVsConfirmed>;
  /** Answers to this exam's tickets, spoken or typed (every attempt counts). */
  answers: number;
  /** Share of tickets whose every question is confirmed, in percent; null when it says nothing new. */
  confirmedTickets: number | null;
  perTicket: number;
}

type PageResult = { data: unknown[] | null; error: unknown };

async function readAll<T>(page: (from: number, to: number) => PromiseLike<PageResult>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const part = (data || []) as T[];
    rows.push(...part);
    if (part.length < PAGE_SIZE) return rows;
  }
}

/** The ticket share of confirmed questions: what «подтверждено» means for tickets of this exam. */
function confirmedTicketShare(
  rows: Array<{ id: string; section: number | null; question_hash: string | null }>,
  states: Map<string, QuestionState>,
  layout: TicketLayout,
): { pct: number | null; perTicket: number } {
  if (rows.length === 0 || layout.per_ticket <= 1) return { pct: null, perTicket: layout.per_ticket };
  const shares = confirmedShares(
    rows.map((row) => ({ id: row.id, section: row.section, readiness: (row.question_hash && states.get(row.question_hash)?.readiness) || 'untested' })),
    layout,
  );
  return { pct: shares.low.ok ? percent(shares.low.all) : null, perTicket: layout.per_ticket };
}

const loaders = {
  materials: async (userId: string): Promise<MaterialRow[]> => {
    // Only the small parts of the JSON columns: whether it is text-only, the cards, the test questions.
    const { data, error } = await supabase
      .from('materials')
      .select('id, title, subject, created_at, text_only:summary_json->text_only, flashcards_json, quiz:quiz_json->quiz')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as MaterialRow[];
  },
  cards: (userId: string): Promise<CardRow[]> =>
    readAll<CardRow>((from, to) =>
      supabase
        .from('flashcard_progress')
        .select('id, material_id, repetitions, next_review, last_reviewed_at, origin')
        .eq('user_id', userId)
        .order('id', { ascending: true })
        .range(from, to),
    ),
  quiz: (): Promise<LearningEvent[]> => fetchMaterialEvents({ kinds: ['quiz_answer'] }),
  journal: (): Promise<LearningEvent[]> => fetchMaterialEvents({ kinds: ['card_review', 'exam_answer'], sinceDays: JOURNAL_DAYS }),
  activity: async (userId: string): Promise<SessionRow[]> => {
    const { data, error } = await supabase
      .from('study_sessions')
      .select('date, cards_reviewed')
      .eq('user_id', userId)
      .gte('date', studySince())
      .order('date', { ascending: false });
    if (error) throw error;
    return (data || []) as SessionRow[];
  },
  // Answers to the questions of an exam's file per day (exam containers), as «Профиль» reads them for its days in a
  // row: the week under the title and «Занятия по дням» count them. A database without exam containers has none, and
  // the page is as before; any other failure is this source's own «Попробовать ещё раз».
  examDays: async (): Promise<ExamQuestionDay[]> => {
    try {
      return await fetchAnswerDays(studySince());
    } catch (error) {
      if (isContainersUnavailable(error)) return [];
      throw error;
    }
  },
  legacyExams: async (userId: string): Promise<LegacyExamRow[]> => {
    const { data, error } = await supabase
      .from('exam_sessions')
      .select('id, score, subject, completed_at, kind')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .eq('kind', 'professor')
      .order('completed_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    // Answers to exam tickets are 'oral_ticket' rows: never part of the old statistics.
    return ((data || []) as LegacyExamRow[]).filter((row) => !row.kind || row.kind === 'professor');
  },
  mistakes: async (userId: string): Promise<MistakeRow[]> => {
    const { data, error } = await supabase
      .from('mistake_diary')
      .select('topic, material_id')
      .eq('user_id', userId)
      .eq('is_resolved', false);
    if (error) throw error;
    return (data || []) as MistakeRow[];
  },
  exams: async (userId: string): Promise<ExamBlock[]> => {
    const { data, error } = await supabase
      .from('exams')
      .select('id, title, kind, exam_date, mapped_at, ticket_layout')
      .eq('user_id', userId)
      .order('exam_date', { ascending: true, nullsFirst: false });
    if (error) throw error;
    const exams = (data || []) as Array<{ id: string; title: string; kind?: string | null; exam_date: string | null; mapped_at?: string | null; ticket_layout?: unknown }>;
    if (exams.length === 0) return [];
    const questions = await readAll<{ id: string; exam_id: string; section: number | null; question_hash: string | null; coverage: string | null }>((from, to) =>
      supabase
        .from('exam_questions')
        .select('id, exam_id, section, question_hash, coverage')
        .eq('user_id', userId)
        .in('exam_id', exams.map((exam) => exam.id))
        .order('id', { ascending: true })
        .range(from, to),
    );
    const hashes = Array.from(new Set(questions.map((q) => q.question_hash).filter((h): h is string => !!h)));
    const states = statesByHash(hashes.length > 0 ? await fetchQuestionEvents(hashes) : []);
    return exams.map((exam) => {
      const rows = questions.filter((q) => q.exam_id === exam.id);
      const examHashes = rows.map((q) => q.question_hash).filter((h): h is string => !!h);
      const coverage = { full: 0, partial: 0, none: 0, unverified: 0, unmapped: 0 };
      for (const row of rows) {
        if (row.coverage === 'full' || row.coverage === 'partial' || row.coverage === 'none' || row.coverage === 'unverified') {
          coverage[row.coverage] += 1;
        } else coverage.unmapped += 1;
      }
      const layout = normalizeLayout(exam.ticket_layout);
      const tickets = confirmedTicketShare(rows, states, layout);
      return {
        id: exam.id,
        title: exam.title,
        kind: exam.kind === 'credit' || exam.kind === 'colloquium' ? exam.kind : 'exam',
        examDate: exam.exam_date,
        mappedAt: exam.mapped_at ?? null,
        total: rows.length,
        coverage,
        summary: examSummary(examHashes, states),
        confidence: confidenceVsConfirmed(examHashes, states),
        answers: Array.from(new Set(examHashes)).reduce((sum, hash) => sum + (states.get(hash)?.attempts ?? 0), 0),
        confirmedTickets: tickets.pct,
        perTicket: tickets.perTicket,
      };
    });
  },
};

type SourceKey = keyof typeof loaders;
type SourceData = { [K in SourceKey]: Awaited<ReturnType<(typeof loaders)[K]>> };
type Sources = { [K in SourceKey]: Source<SourceData[K]> };

const SOURCE_KEYS = Object.keys(loaders) as SourceKey[];
const LOADING: Sources = Object.fromEntries(SOURCE_KEYS.map((key) => [key, { status: 'loading' }])) as Sources;

function dayLabel(value: string | null | undefined): string {
  if (!value) return '';
  const key = value.slice(0, 10);
  if (isDateKey(key) && value.length === 10) {
    const [y, m, d] = key.split('-').map(Number);
    return format(new Date(y, m - 1, d), 'd MMM', { locale: ru });
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : format(date, 'd MMM', { locale: ru });
}

function count(n: number, forms: readonly [string, string, string]): string {
  return `${n} ${pluralRu(n, forms)}`;
}

/** ty() plus a number kept with the word after it: «с 3 октября» never breaks after «3». */
function typeset(text: string): string {
  return ty(text).replace(/(\d) (?=[а-яё])/gi, '$1\u00a0');
}

/** Ends a sentence with one period: «… 4 окт.» already has it. */
function sentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`;
}

const CARD_FORMS = ['карточка', 'карточки', 'карточек'] as const;
const ANSWER_FORMS = ['ответ', 'ответа', 'ответов'] as const;
/** After «Повторить»: «1 карточку», «2 карточки», «5 карточек». */
const CARD_ACC = ['карточку', 'карточки', 'карточек'] as const;

/** The date of the check of the list against the lectures: «Сверка с лекциями от 21 января, 9:40.» */
export function mappingDateText(mappedAt: string | null | undefined): string | null {
  if (!mappedAt) return null;
  const date = new Date(mappedAt);
  return Number.isNaN(date.getTime()) ? null : `Сверка с лекциями от ${format(date, 'd MMMM, H:mm', { locale: ru })}.`;
}

/** «экзамен 15 октября, через 12 дней» and «ответы на билеты с 27 сентября»: the two parts of the exam's meta line. */
function examLineParts(exam: ExamBlock): { when: string; answers: string } {
  const day = formatDay(exam.examDate);
  const days = daysUntil(exam.examDate);
  const when = day ? `${KIND_WORDS[exam.kind]} ${day}${days === null ? '' : days < 0 ? ', прошёл' : `, ${relativeDays(days)}`}` : KIND_WORDS[exam.kind];
  const answers = exam.summary.since ? `ответы на билеты с ${formatDay(exam.summary.since)}` : 'ответов на билеты ещё не было';
  return { when, answers };
}

/** A sentence of the ledger foot; `empty` when it says only that there is nothing yet («мало данных»): a phone leaves it out. */
export interface FootPart {
  key: 'answers' | 'tickets' | 'self';
  text: string;
  empty?: boolean;
}

/**
 * The ledger foot of an exam (Jury_Check items 4 and 11): «Названо достаточно, не подтверждено — 2,
 * названо недостаточно — 1.» (no «засчитано» since Ф1), then the share of tickets with every question confirmed as a small line
 * («Билетов, где подтверждены оба вопроса, — 3 %.»), then self-assessment against answers.
 */
export function ledgerFootParts(exam: Pick<ExamBlock, 'summary' | 'confidence' | 'confirmedTickets' | 'perTicket'>): FootPart[] {
  const { summary, confidence } = exam;
  const answered = summary.confirmed + summary.once + summary.notPassed > 0;
  const parts: FootPart[] = [];
  if (answered) {
    const once = READINESS_LABELS.once;
    parts.push({ key: 'answers', text: `${once[0].toUpperCase()}${once.slice(1)} — ${summary.once}, ${READINESS_LABELS.not_passed} — ${summary.notPassed}.` });
  } else {
    parts.push({ key: 'answers', text: 'Ответов по билетам ещё не было.' });
  }
  if (summary.confirmed > 0 && exam.confirmedTickets !== null && exam.perTicket > 1) {
    const word = exam.perTicket === 2 ? 'оба вопроса' : exam.perTicket === 3 ? 'все три вопроса' : 'все четыре вопроса';
    parts.push({ key: 'tickets', text: `В ${exam.confirmedTickets} % билетов выучены ${word}.` });
  }
  parts.push(
    confidence.enoughData
      ? {
          key: 'self',
          text: `Вы отметили «знаю» у ${count(confidence.ratedKnow, ['вопроса', 'вопросов', 'вопросов'])}. Вы ответили на ${confidence.ratedKnowAnswered} из них, и в ${confidence.ratedKnowPassed} ответ был полным.`,
        }
      : { key: 'self', text: 'Пока мало ответов, чтобы сравнить их с вашими отметками «знаю».', empty: true },
  );
  return parts;
}

export function ledgerFoot(exam: Pick<ExamBlock, 'summary' | 'confidence' | 'confirmedTickets' | 'perTicket'>): string {
  return ledgerFootParts(exam)
    .map((part) => part.text)
    .join(' ');
}

/** «Есть в ваших лекциях 24 из 40 · частично 7 · нет 9», or that the list was not checked against the lectures yet. */
function coverageLine(exam: ExamBlock): string {
  if (exam.total === 0) return 'Вопросов в списке пока нет.';
  if (exam.coverage.unmapped >= exam.total) return 'Сверки с лекциями ещё не было.';
  const parts = [`Есть в ваших лекциях ${exam.coverage.full} из ${exam.total}`];
  if (exam.coverage.partial > 0) parts.push(`частично ${exam.coverage.partial}`);
  if (exam.coverage.none > 0) parts.push(`нет ${exam.coverage.none}`);
  if (exam.coverage.unverified > 0) parts.push(`только по словам ${exam.coverage.unverified}`);
  if (exam.coverage.unmapped > 0) parts.push(`не сверено ${exam.coverage.unmapped}`);
  const date = mappingDateText(exam.mappedAt);
  return `${parts.join(' · ')}.${date ? ` ${date}` : ''}`;
}

function ErrorLine({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <p role="alert" className="pg-error">
      {text}{' '}
      <button type="button" onClick={onRetry} className="sf-link" style={{ minHeight: 0, fontSize: 15 }}>
        Попробовать ещё раз
      </button>
    </p>
  );
}

function Section({ title, children, aside, id }: { title: string; children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <section className="pg-sec" aria-labelledby={id}>
      <div className="pg-sec-head">
        <h2 className="sf-h2" id={id}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="pg-quiet">{children}</p>;
}

const hasAnswers = (exam: Pick<ExamBlock, 'summary'>) => exam.summary.confirmed + exam.summary.once + exam.summary.notPassed > 0;

const NO_CONTAINERS: OverviewContainer[] = [];
const NO_EXAMS: ExamBlock[] = [];

type ExamEntry = { kind: 'oral'; exam: ExamBlock } | { kind: 'container'; container: OverviewContainer };

/**
 * The exams of the section in «Экзамены»'s order (pages/Exams.tsx listRows): dates ahead nearest first, then those
 * without a date, then the past, latest first. Without containers the oral exams keep their own order.
 */
function examOrder(oral: ExamBlock[], containers: OverviewContainer[], today: string): ExamEntry[] {
  const rows: ExamEntry[] = oral.map((exam) => ({ kind: 'oral', exam }));
  if (containers.length === 0) return rows;
  const keyed = [...rows, ...containers.map((container): ExamEntry => ({ kind: 'container', container }))].map((row, index) => {
    const date = row.kind === 'oral' ? row.exam.examDate : containerDays(row.container, today).day;
    return { row, date: date ?? '', group: !date ? 1 : date >= today ? 0 : 2, index };
  });
  keyed.sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group;
    if (a.group === 0 && a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.group === 2 && a.date !== b.date) return a.date > b.date ? -1 : 1;
    return a.index - b.index;
  });
  return keyed.map((entry) => entry.row);
}

/** An exam that passed longer ago than this goes under the folded line; last week's result is still looked at. */
const PAST_SHOWN_DAYS = 7;

/**
 * The exams with something to show now, and those that only take room (4.6 screens of a phone, 22.12): passed more than
 * a week ago, or without a date and without a single answer. The second kind folds from two of them: one new exam is
 * what its owner came to see. Whatever happens, one exam stays on the page.
 */
export function splitExams<T>(rows: readonly T[], of: (row: T) => { date: string | null; answered: boolean }, today: string) {
  const longAgo = shiftDateKey(today, -PAST_SHOWN_DAYS);
  const isPast = (row: T) => {
    const { date } = of(row);
    return date !== null && date < longAgo;
  };
  const isUntouched = (row: T) => {
    const { date, answered } = of(row);
    return date === null && !answered;
  };
  const foldUntouched = rows.filter(isUntouched).length > 1;
  let shown = rows.filter((row) => !isPast(row) && !(foldUntouched && isUntouched(row)));
  if (shown.length === 0) shown = rows.slice(0, 1);
  const folded = rows.filter((row) => !shown.includes(row));
  return { shown, folded, past: folded.filter(isPast).length, untouched: folded.filter(isUntouched).length };
}

/** «Ещё 7 экзаменов: 3 прошли, 4 без ответов». */
function foldedExamsLine({ folded, past, untouched }: { folded: readonly unknown[]; past: number; untouched: number }): string {
  const why = [past > 0 ? `${past} ${pluralRu(past, ['прошёл', 'прошли', 'прошли'])}` : '', untouched > 0 ? `${untouched} без ответов` : ''].filter(Boolean);
  return typeset(`Ещё ${count(folded.length, ['экзамен', 'экзамена', 'экзаменов'])}: ${why.join(', ')}`);
}

/**
 * An exam container in «Экзамены» of «Прогресс» (usability check m7): its name leads to its page, its figure as
 * «Экзамены» says it — «N из M», «верно в два разных дня», «видели K» — in the big number of the oral rows. Before any
 * answer, its date and size only (design critique I4: no 0 to start with).
 */
function ContainerLedgerRow({ container, questions, phone }: { container: OverviewContainer; questions: number; phone: boolean }) {
  const figure = containerFigure(container);
  return (
    <li data-container="">
      <div className="sf-ledger-row">
        <span className="min-w-0">
          <Link className="sf-ledger-name sf-stretch" to={`/exams/c/${encodeURIComponent(container.id)}`}>
            {container.title}
          </Link>
          <span className="sf-ledger-meta">{typeset(`${containerDateLine(container)} · ${containerSizeLine(container, questions, !phone)}`)}</span>
        </span>
        {figure ? (
          <span className="sf-ledger-figs">
            <span>
              <span className="sf-ledger-fig">
                {figure.twoDays} <span className="sf-of">из {figure.keyed}</span>
              </span>
              <span className="sf-ledger-cap">выучено</span>
            </span>
          </span>
        ) : null}
        {figure ? <span className="sf-ledger-foot">{typeset(`Видели ${figure.seen}`)}</span> : null}
      </div>
    </li>
  );
}

/**
 * The way into the knowledge map, which lives in «Прогресс» (the exam sheet links to it too): one link row with its name,
 * what it shows in a few words and the arrow. A computer had a card with a picture and a paragraph (260 px); the map
 * itself shows both.
 */
function KnowledgeMapRow({ phone }: { phone: boolean }) {
  return (
    <Link className="pg-maprow" to="/knowledge-map">
      <span className="pg-maprow-t">Карта знаний</span>
      <span className="sr-only">: </span>
      <span className="pg-maprow-d">{phone ? 'лекции и понятия' : 'ваши лекции, общие для них понятия и вопросы экзамена'}</span>
      <span className="pg-maprow-go" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

/** The exam's questions as dots, as on «Сегодня»: confirmed, once, not passed, then the untested ones. */
function ReadinessDots({ exam }: { exam: ExamBlock }) {
  const { confirmed, once, notPassed } = exam.summary;
  const untested = Math.max(0, exam.total - confirmed - once - notPassed);
  const counts = { confirmed, once, not_passed: notPassed, untested };
  const dots: Array<'confirmed' | 'once' | 'not_passed' | 'untested'> = [
    ...Array.from({ length: confirmed }, () => 'confirmed' as const),
    ...Array.from({ length: once }, () => 'once' as const),
    ...Array.from({ length: notPassed }, () => 'not_passed' as const),
    ...Array.from({ length: untested }, () => 'untested' as const),
  ];
  return (
    <span className="pg-ready" aria-hidden="true">
      <span className="pg-dots" data-many={exam.total > 40 ? '' : undefined}>
        {dots.map((kind, index) => (
          <i key={index} data-r={kind} />
        ))}
      </span>
      <span className="pg-legend">
        {/* The key carries the numbers, so the foot does not say them again; a colour that is not there has no key. */}
        {(['confirmed', 'once', 'not_passed', 'untested'] as const)
          .filter((kind) => counts[kind] > 0)
          .map((kind) => (
            <span key={kind}>
              <i data-r={kind} />
              {READINESS_LABELS[kind]} {counts[kind]}
            </span>
          ))}
      </span>
    </span>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const phone = usePhone();
  // «Оценки из зачётки» is gone (owner, 06.11: «разве есть смысл от оценок из зачетки?» — one user, last grade 29.05):
  // an old link with ?tab=gradebook opens «Прогресс».
  useDocumentTitle('Прогресс');
  const [sources, setSources] = useState<Sources>(LOADING);
  const [loadingLine, setLoadingLine] = useState(false);
  // The exam containers of the account (their figures in «Экзамены»), read once for the page.
  const { layer, probe } = useContainerLayer();

  const loadSource = useCallback(
    async (key: SourceKey) => {
      if (!user?.id) return;
      setSources((prev) => ({ ...prev, [key]: { status: 'loading' } }));
      try {
        const data = await loaders[key](user.id);
        setSources((prev) => ({ ...prev, [key]: { status: 'ok', data } }));
      } catch (error) {
        console.error(`Progress: loading ${key} failed`, error);
        setSources((prev) => ({ ...prev, [key]: { status: 'error' } }));
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!user?.id) return;
    setSources(LOADING);
    void Promise.all(SOURCE_KEYS.map((key) => loadSource(key)));
  }, [user?.id, loadSource]);

  // Drawn once everything answered (or SETTLE_WAIT passed): a «Попробовать ещё раз» later never hides the page again.
  const [settled, setSettled] = useState(false);
  const [waitOver, setWaitOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaitOver(true), SETTLE_WAIT.ms);
    return () => clearTimeout(timer);
  }, [user?.id]);
  const answered = SOURCE_KEYS.every((key) => sources[key].status !== 'loading') && layer.mode !== 'loading';
  useEffect(() => {
    if (!settled && (answered || waitOver) && user?.id) setSettled(true);
  }, [settled, answered, waitOver, user?.id]);
  const initialLoading = !settled;
  useEffect(() => {
    if (!initialLoading) {
      setLoadingLine(false);
      return;
    }
    const timer = setTimeout(() => setLoadingLine(true), LOADING_LINE_MS);
    return () => clearTimeout(timer);
  }, [initialLoading]);


  return (
    <div className="sf-page pg">
      {/* The exam containers' read: it draws nothing (containerLayer.tsx). */}
      {probe}
      <header className="sf-head pg-head">
        <div>
          <h1 className="sf-h1">Прогресс</h1>
          <p className="sf-lede">{initialLoading ? (loadingLine ? 'Загружаем страницу…' : ' ') : typeset(ledeOf(sources, layer.mode === 'on' && layer.overview.containers.length > 0))}</p>
        </div>
      </header>
      {initialLoading ? null : <ProgressBody sources={sources} reload={loadSource} userId={user?.id ?? null} layer={layer} />}
    </div>
  );
}

/**
 * «За 7 дней: …» from the sources that loaded, or the day of the last study. Each kind of answer is named with its own
 * number: the answers to the questions of an exam's file are «ответов на вопросы экзаменов», counted per day as
 * «Занятия по дням» counts them.
 */
function ledeOf(sources: Sources, withExams = false): string {
  const { activity, quiz, journal, examDays } = sources;
  if (activity.status !== 'ok' && quiz.status !== 'ok' && journal.status !== 'ok' && examDays.status !== 'ok') return 'Считаем по вашим ответам…';
  const today = localDateKey();
  const weekFrom = shiftDateKey(today, -6);
  let lastDay: string | null = null;
  const consider = (value: string | null | undefined) => {
    const day = value ? value.slice(0, 10) : '';
    if (isDateKey(day) && day <= today && (lastDay === null || day > lastDay)) lastDay = day;
  };
  let cardAnswers = 0;
  if (activity.status === 'ok') {
    for (const row of activity.data) {
      const value = Number(row.cards_reviewed) || 0;
      if (value <= 0) continue;
      consider(row.date);
      const day = row.date.slice(0, 10);
      if (day >= weekFrom && day <= today) cardAnswers += value;
    }
  }
  const tests = new Set<string>();
  if (quiz.status === 'ok') {
    for (const event of quiz.data) {
      consider(event.local_date);
      if (event.local_date >= weekFrom && event.local_date <= today && event.session_id) tests.add(event.session_id);
    }
  }
  let tickets = 0;
  if (journal.status === 'ok') {
    for (const event of journal.data) {
      consider(event.local_date);
      if (event.kind === 'exam_answer' && event.local_date >= weekFrom && event.local_date <= today) tickets += 1;
    }
  }
  let questions = 0;
  if (examDays.status === 'ok') {
    for (const key of studyDayKeys({ sessions: [], events: [], examQuestionDays: examDays.data })) consider(key);
    for (const day of answersByDay({ sessions: [], events: [], examQuestionDays: examDays.data, from: weekFrom, to: today })) questions += day.questions;
  }
  // A student without a single card or answer starts with a lecture: «повторение карточек» needs cards. One who came by
  // a group link has an exam and nothing else yet (UX audit of 06.11): the page speaks of that exam.
  if (lastDay === null && sources.cards.status === 'ok' && sources.cards.data.length === 0) {
    return withExams ? 'Здесь будет видно, сколько вопросов экзамена вы выучили.' : 'Здесь будет видно, как вы запоминаете лекции. Начните с разбора первой лекции.';
  }
  return weekLede({ cardAnswers, tests: tests.size, tickets, questions, lastDay: lastDay ? formatDay(lastDay) : null });
}

function ProgressBody({ sources, reload, userId, layer }: { sources: Sources; reload: (key: SourceKey) => void; userId: string | null; layer: ContainerLayer }) {
  const { materials, cards, quiz, journal, activity, legacyExams, mistakes, exams, examDays } = sources;
  const phone = usePhone();
  // Each exam container's figure, as «Экзамены» says it, with the way to its page (usability check m7). Whenever the
  // containers cannot be read the section is today's.
  const containers = layer.mode === 'on' ? layer.overview.containers : NO_CONTAINERS;
  const hasContainers = containers.length > 0;
  const [howOpen, setHowOpen] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [syncFailed, setSyncFailed] = useState<string | null>(null);

  const now = useMemo(() => new Date(), [cards, journal, materials]);
  const today = localDateKey(now);
  const span = recallWindow(today);
  const windowFrom = span.from;
  const allCards = cards.status === 'ok' ? cards.data : [];
  const journalEvents = journal.status === 'ok' ? journal.data : [];

  const states = useMemo(() => cardStates(allCards, now), [allCards, now]);
  const due = useMemo(() => dueCount(allCards, now), [allCards, now]);
  // Decision 4: what waits now and what comes later today are named apart («24 ждут сейчас · ещё 2 — позже сегодня»).
  const laterToday = useMemo(() => dueToday(allCards, now).later, [allCards, now]);
  const week = useMemo(() => forecast(allCards, now), [allCards, now]);
  // Cards from answers to tickets, in all and per lecture: «18 из лекций, 8 из ответов на билеты».
  const origins = useMemo(() => originSplit(allCards), [allCards]);
  const answersByLecture = useMemo(() => {
    const byLecture = new Map<string, number>();
    for (const card of allCards) {
      if (card.origin === FOLLOW_UP_ORIGIN && card.material_id) byLecture.set(card.material_id, (byLecture.get(card.material_id) ?? 0) + 1);
    }
    return byLecture;
  }, [allCards]);
  const recall = useMemo(() => recallTally(journalEvents, windowFrom, today), [journalEvents, windowFrom, today]);

  const rows = useMemo(
    () =>
      materials.status === 'ok'
        ? lectureRows({
            materials: materials.data,
            cards: allCards,
            quizEvents: quiz.status === 'ok' ? quiz.data : [],
            reviewEvents: journalEvents,
            mistakes: mistakes.status === 'ok' ? mistakes.data : [],
            now,
            windowFrom,
            windowTo: today,
          })
        : [],
    [materials, allCards, quiz, journalEvents, mistakes, now, windowFrom, today],
  );

  const todo = useMemo(
    () =>
      todoItems({
        // A lecture's next step needs its cards and tests: without them the rows say nothing new.
        rows: cards.status === 'ok' && quiz.status === 'ok' ? rows : [],
        mistakes: mistakes.status === 'ok' ? mistakes.data : null,
        exams: exams.status === 'ok' ? exams.data.map((exam) => ({ id: exam.id, title: subjectOf(exam.title), none: exam.coverage.none })) : null,
      }),
    [rows, cards.status, quiz.status, mistakes, exams],
  );
  // «Что подтянуть» reads neither the days of study nor the old exams.
  const everythingRead = SOURCE_KEYS.every((key) => key === 'legacyExams' || key === 'activity' || key === 'examDays' || sources[key].status === 'ok');
  // The answers to the questions of an exam's file are named in «Как считается» once the account has them (or exams
  // that take them): without, the page says what it said before.
  const examQuestions = hasContainers || (examDays.status === 'ok' && studyDayKeys({ sessions: [], events: [], examQuestionDays: examDays.data }).size > 0);

  const materialById = useMemo(() => new Map((materials.status === 'ok' ? materials.data : []).map((m) => [m.id, m])), [materials]);
  const addToReview = async (lecture: LectureRow) => {
    const material = materialById.get(lecture.id);
    if (!userId || !material || syncing) return;
    setSyncing(lecture.id);
    setSyncFailed(null);
    try {
      await syncFlashcards(userId, lecture.id, analysisCards(material.flashcards_json));
      reload('cards');
    } catch (error) {
      console.error('Adding cards to review failed', error);
      setSyncFailed(lecture.id);
    } finally {
      setSyncing(null);
    }
  };

  const active = rows.filter((row) => !row.textOnly);
  const textOnly = rows.filter((row) => row.textOnly);
  // Nothing to look at yet: no lecture with cards or a test. «Пробелов не видно» would be false comfort.
  const nothingYet = materials.status === 'ok' && active.length === 0;
  // «Что подтянуть» then offers «Разобрать лекцию» itself: a phone shows one way there, not two.
  const analyzeInTodo = todo.items.length === 0 && everythingRead && nothingYet;

  // The exams in «Экзамены»'s order: dates ahead nearest first, then without a date, then the past (latest first);
  // without containers the oral exams keep their own order.
  const oralExams = exams.status === 'ok' ? exams.data : NO_EXAMS;
  const examRows = useMemo(() => examOrder(oralExams, containers, today), [oralExams, containers, today]);
  const oralTotals = useMemo(() => new Map(oralExams.map((exam) => [exam.id, exam.total])), [oralExams]);
  const examRow = (exam: ExamBlock) => {
    const line = examLineParts(exam);
    // A phone keeps the date and the figure: the counts of a finished mapping are on the exam sheet, one tap away.
    const mapped = exam.total > 0 && exam.coverage.unmapped === 0;
    const answered = exam.total > 0 && hasAnswers(exam);
    // «Пока мало ответов, чтобы сравнить…» is said once, in «Как считается».
    const foot = ledgerFootParts(exam).filter((part) => !part.empty);
    return (
      <li key={exam.id}>
        <div className="sf-ledger-row">
          <span className="min-w-0">
            {/* The name is the link; the whole row answers to it (::after covers the row). */}
            <Link className="sf-ledger-name sf-stretch" to={`/exams/${exam.id}`}>
              {subjectOf(exam.title)}
            </Link>
            <span className="sf-ledger-meta">
              {/* A phone: «21 октября, через 13 дней», the kind named only when it is not an exam. */}
              {phone ? typeset(phoneExamDay(exam.kind, exam.examDate)) : line.when}
              <span className="pg-exam-since">{` · ${line.answers}`}</span>
            </span>
            <span className="sf-ledger-meta" data-mapped={mapped ? '' : undefined}>
              {coverageLine(exam)}
            </span>
          </span>
          {exam.total > 0 ? (
            <span className="sf-ledger-figs">
              <span>
                <span className="sf-ledger-fig">
                  {exam.summary.confirmed} <span className="sf-of">из {exam.total}</span>
                </span>
                <span className="sf-ledger-cap">вопросов выучено</span>
              </span>
            </span>
          ) : null}
          {/* Without a single answer the dots would be a field of empty circles: the foot says it in words. */}
          {answered ? <ReadinessDots exam={exam} /> : null}
          {/* The share of tickets is a small line of the foot, never a big «0 %» (Jury_Check 4). */}
          {exam.total > 0 ? (
            <span className="sf-ledger-foot">
              {foot.map((part, index) => (
                // Beside the dots their key has these numbers; the words stay for a phone and for a screen reader.
                <span key={part.key} className={part.key === 'answers' && answered ? 'pg-foot-counts' : undefined}>
                  {index > 0 ? ' ' : ''}
                  {part.text}
                </span>
              ))}
            </span>
          ) : null}
        </div>
      </li>
    );
  };

  const examEntry = (row: ExamEntry) =>
    row.kind === 'container' ? (
      <ContainerLedgerRow key={`c:${row.container.id}`} container={row.container} questions={containerQuestions(row.container, oralTotals)} phone={phone} />
    ) : (
      examRow(row.exam)
    );
  const examSplit = splitExams(
    examRows,
    (row) =>
      row.kind === 'container'
        ? { date: containerDays(row.container, today).day ?? null, answered: containerFigure(row.container) !== null }
        : { date: row.exam.examDate ?? null, answered: hasAnswers(row.exam) },
    today,
  );

  // An account without lectures and cards — a group student who studies only an exam (UX audit of 06.11): no lecture
  // tiles and no «Что подтянуть» that only offers «Разобрать лекцию»; its exams and «Занятия по дням» come first. An
  // account with lectures or cards sees the page as before. Unknown (a read failed or still loading): as before.
  const noLectures = materials.status === 'ok' && materials.data.length === 0;
  const lean = noLectures && cards.status === 'ok' && cards.data.length === 0;
  // «Что подтянуть» with nothing in it but «Разобрать лекцию» says nothing to such an account.
  const todoShown = !(lean && todo.items.length === 0 && everythingRead);

  const summarySection = phone ? (
    <PhoneSummary
      cards={cards}
      journal={journal}
      states={states}
      origins={origins}
      recall={recall}
      span={span}
      due={due}
      laterToday={laterToday}
      week={week}
      offerAnalyze={!analyzeInTodo}
      onRetryCards={() => reload('cards')}
      onRetryJournal={() => reload('journal')}
    />
  ) : (
    <section className="pg-tiles" aria-label="Сводка">
      <KnowledgeTile cards={cards} states={states} origins={origins} onRetry={() => reload('cards')} />
      {/* Unknown cards (still loading or failed) read as «there are cards»: the neutral sentence. */}
      <MemoryTile journal={journal} recall={recall} span={span} hasCards={cards.status !== 'ok' || states.total > 0} onRetry={() => reload('journal')} />
      <AheadTile cards={cards} due={due} laterToday={laterToday} hasCards={states.total > 0} week={week} onRetry={() => reload('cards')} />
    </section>
  );
  const todoSection = todoShown ? (
    <Section title="Что подтянуть" id="pg-todo">
      <div className="pg-card pg-todo">
        {todo.items.length > 0 ? (
          <ul className="pg-todo-list">
            {todo.items.map((item) => (
              <TodoLine
                key={todoKey(item)}
                item={item}
                span={span}
                syncing={syncing}
                failed={syncFailed}
                onAdd={(lecture) => void addToReview(lecture)}
              />
            ))}
          </ul>
        ) : everythingRead && nothingYet ? (
          <div className="pg-todo-empty">
            <Quiet>
              {materials.status === 'ok' && materials.data.length > 0
                ? 'Пока нечего подтягивать. У лекций, загруженных только текстом, нет карточек и самопроверки. Разберите лекцию, и здесь появятся её пробелы.'
                : 'Пока нечего подтягивать. Разберите первую лекцию, и здесь появятся её пробелы.'}
            </Quiet>
            <Link className="sf-secondary" to="/analyze">
              Разобрать лекцию
            </Link>
          </div>
        ) : everythingRead ? (
          <Quiet>Пробелов нет. Карточки в повторении, самопроверки пройдены, открытых ошибок нет.</Quiet>
        ) : (
          <Quiet>Часть данных не загрузилась, поэтому список может быть неполным.</Quiet>
        )}
        {todo.more > 0 ? <Quiet>Ещё {todo.more} — в списке лекций ниже.</Quiet> : null}
      </div>
    </Section>
  ) : null;
  // The heads' links lead somewhere: ink on a phone, as every such link there (the muted link explains).
  const examsSection = (
    <Section title="Экзамены" id="pg-exams" aside={<Link to="/exams" className="sf-link" data-muted={phone ? undefined : ''}>Все экзамены</Link>}>
      {examRows.length > 0 ? (
        <>
          <ul className="sf-ledger">{examSplit.shown.map(examEntry)}</ul>
          {examSplit.folded.length > 0 ? (
            <details className="pg-fold">
              <summary>{foldedExamsLine(examSplit)}</summary>
              <ul className="sf-ledger">{examSplit.folded.map(examEntry)}</ul>
            </details>
          ) : null}
        </>
      ) : null}
      {exams.status === 'error' ? (
        <ErrorLine text={hasContainers ? 'Остальные экзамены не загрузились.' : 'Экзамены не загрузились.'} onRetry={() => reload('exams')} />
      ) : exams.status === 'loading' ? (
        hasContainers ? null : <Quiet>Загружаем…</Quiet>
      ) : examRows.length === 0 ? (
        <div className="pg-card pg-exam-empty">
          <p>Добавьте список вопросов к экзамену, и здесь будет видно, какие из них вы уже выучили.</p>
          <Link className="sf-secondary" to="/exams/new">
            Новый экзамен
          </Link>
        </div>
      ) : null}
    </Section>
  );
  // The map lays out the lectures: without one it has nothing to show.
  const mapSection = noLectures ? null : <KnowledgeMapRow phone={phone} />;
  // The lectures with something to do come first (lectureRows): the first of them stand open, the rest are one tap away.
  const openLectures = phone ? 3 : 5;
  const lecturesShown = active.length > openLectures + 1 ? active.slice(0, openLectures) : active;
  const lecturesFolded = active.slice(lecturesShown.length);
  const lectureLine = (row: LectureRow) => (
    <LectureLine
      key={row.id}
      row={row}
      span={span}
      now={now}
      cardsKnown={cards.status === 'ok'}
      quizKnown={quiz.status === 'ok'}
      fromAnswers={answersByLecture.get(row.id) ?? 0}
      syncing={syncing}
      failed={syncFailed}
      onAdd={(lecture) => void addToReview(lecture)}
    />
  );
  const lecturesSection = (
    <Section title="Лекции" id="pg-lectures" aside={<Link to="/library" className="sf-link" data-muted={phone ? undefined : ''}>Все лекции</Link>}>
      {materials.status === 'error' ? (
        <ErrorLine text="Лекции не загрузились." onRetry={() => reload('materials')} />
      ) : materials.status === 'loading' ? (
        <Quiet>Загружаем…</Quiet>
      ) : materials.data.length === 0 ? (
        <Quiet>
          Лекций пока нет.{' '}
          <Link to="/analyze" className="sf-link" style={{ minHeight: 0, fontSize: 15 }}>
            Разобрать лекцию
          </Link>
        </Quiet>
      ) : (
        <>
          {cards.status === 'error' && <ErrorLine text="Карточки не загрузились, их счётчики не показаны." onRetry={() => reload('cards')} />}
          {quiz.status === 'error' && <ErrorLine text="Результаты самопроверок не загрузились." onRetry={() => reload('quiz')} />}
          {active.length > 0 ? (
            <ul className="pg-card pg-lectures">{lecturesShown.map(lectureLine)}</ul>
          ) : null}
          {lecturesFolded.length > 0 ? (
            <details className="pg-fold">
              <summary>Ещё {count(lecturesFolded.length, ['лекция', 'лекции', 'лекций'])}</summary>
              <ul className="pg-card pg-lectures">{lecturesFolded.map(lectureLine)}</ul>
            </details>
          ) : null}
          {textOnly.length > 0 ? (
            <details className="pg-fold pg-textonly">
              <summary>
                Только текст — {count(textOnly.length, ['лекция', 'лекции', 'лекций'])}
              </summary>
              <p className="pg-quiet">Конспекта и карточек у них пока нет. Их можно сделать на странице лекции.</p>
              <ul>
                {textOnly.map((row) => (
                  <li key={row.id}>
                    <Link to={`/library/${row.id}`} className="sf-link" data-muted="">
                      {displayMaterialTitle(row.title)}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </Section>
  );
  const activitySection = (
    <ActivitySection
      activity={activity}
      quiz={quiz}
      journal={journal}
      examDays={examDays}
      examsOn={hasContainers}
      onRetry={() => reload('activity')}
      onRetryJournal={() => reload('journal')}
      onRetryExamDays={() => reload('examDays')}
    />
  );

  return (
    <>
      {lean ? (
        <>
          {examsSection}
          {activitySection}
          {todoSection}
          {lecturesSection}
        </>
      ) : (
        <>
          {summarySection}
          {todoSection}
          {examsSection}
          {mapSection}
          {lecturesSection}
          {activitySection}
        </>
      )}

      {(legacyExams.status === 'error' || (legacyExams.status === 'ok' && legacyExams.data.length > 0)) && (
        <Section title="Устные экзамены (прежний формат)" id="pg-legacy">
          {legacyExams.status === 'error' ? (
            <ErrorLine text="Прежние устные экзамены не загрузились." onRetry={() => reload('legacyExams')} />
          ) : legacyExams.status === 'ok' ? (
            <LegacyExams rows={legacyExams.data} />
          ) : null}
        </Section>
      )}

      <p className="pg-how">
        <button
          type="button"
          className="sf-link"
          data-muted=""
          aria-expanded={howOpen}
          aria-controls={howOpen ? 'progress-how' : undefined}
          onClick={() => setHowOpen((open) => !open)}
        >
          Как считается
        </button>
      </p>
      {howOpen ? (
        <div id="progress-how" className="pg-how-text">
          <p>
            «Закреплены» — карточки, которые вы вспомнили два раза подряд в разные дни: после этого следующий показ — через неделю и
            позже; ответ «Не помню» возвращает карточку в «учатся». «Учатся» — карточки, которые уже повторялись, но ещё не закреплены.
            «Новые» — ещё ни разу не повторялись.
          </p>
          <p>
            «Вспомнили» — доля ответов «Помню» и «С трудом» среди ответов на карточки за {RECALL_WINDOW_DAYS} дней. Ответы записываются с{' '}
            {formatDay(JOURNAL_START)}: пока с этого дня не прошло {RECALL_WINDOW_DAYS} дней, доля считается с него, а повторения раньше
            видны только в «Занятиях по дням». Долю показываем от {RECALL_MIN_ANSWERS} ответов, у лекции — от {LECTURE_RECALL_MIN}; лекция,
            где вспомнили меньше 70 %, попадает в «Что подтянуть».
          </p>
          <p>
            «Повторения на неделю» — сколько карточек придёт на повторение в каждый из ближайших дней по их расписанию; в «сегодня»
            входят и пропущенные, и те, что придут позже сегодня. Карточки из ответов на билеты — вопросы экзаменатора, на которые вы
            не ответили; они считаются вместе с карточками лекций. «Самопроверка» — первая попытка самопроверки лекции, повторные
            показаны отдельно. Вопрос экзамена выучен, когда вы дважды, в разные дни, ответили на него полно.
          </p>
          {examQuestions ? (
            <p>
              «Занятия по дням» — ответы на карточки, на билеты и на вопросы экзаменов (в занятиях и в «Как на экзамене») за
              каждый день; день, когда вы проходили самопроверку, тоже считается днём занятий. День с ответами разных видов считается
              один раз.
            </p>
          ) : (
            <p>
              «Занятия по дням» — ответы на карточки и на билеты за каждый день; день, когда вы проходили самопроверку, тоже считается днём
              занятий.
            </p>
          )}
          {oralExams.length > 0 ? (
            <p>
              Под экзаменом билетов сравниваются ваши отметки «знаю» и ответы. Пока ответов мало, этой строки нет.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * A thin bar of the cards by state: закреплены (green), учатся (blue), новые (grey). `data-fresh`: every card is
 * new, so the bar is all grey and says nothing its line does not; a phone leaves it out.
 */
function StateBar({ states }: { states: CardStates }) {
  if (states.total === 0) return null;
  const width = (n: number) => `${(n / states.total) * 100}%`;
  return (
    <span className="pg-state" aria-hidden="true" data-fresh={states.solid + states.learning === 0 ? '' : undefined}>
      {states.solid > 0 ? <i data-s="solid" style={{ width: width(states.solid) }} /> : null}
      {states.learning > 0 ? <i data-s="learning" style={{ width: width(states.learning) }} /> : null}
      {states.fresh > 0 ? <i data-s="fresh" style={{ width: width(states.fresh) }} /> : null}
    </span>
  );
}

function KnowledgeTile({ cards, states, origins, onRetry }: { cards: Source<CardRow[]>; states: CardStates; origins: ReturnType<typeof originSplit>; onRetry: () => void }) {
  const fromWhere = originPhrase(origins, 'many');
  return (
    <article className="pg-tile" data-tile="cards" aria-labelledby="pg-k-cards">
      <h2 className="pg-k" id="pg-k-cards">
        Карточки
      </h2>
      {cards.status === 'error' ? (
        <ErrorLine text="Карточки не загрузились." onRetry={onRetry} />
      ) : cards.status === 'loading' ? (
        <Quiet>Загружаем…</Quiet>
      ) : states.total === 0 ? (
        <>
          <p className="pg-note">{ty('Карточек в повторении пока нет. Они появятся после разбора лекции и после ответов на билеты.')}</p>
          <Link className="sf-link pg-tile-link" to="/analyze">
            Разобрать лекцию
          </Link>
        </>
      ) : (
        <>
          <p className="pg-big">
            {states.solid}
            <span className="pg-of"> из {states.total}</span>
          </p>
          <p className="pg-cap">{pluralRu(states.solid, ['закреплена', 'закреплены', 'закреплены'])}</p>
          <StateBar states={states} />
          {/* The number above says how many are закреплены; the key names the rest, and no state with 0. */}
          <ul className="pg-keys">
            {states.solid > 0 ? (
              <li>
                <i data-s="solid" />
                закреплены {states.solid}
              </li>
            ) : null}
            {states.learning > 0 ? (
              <li>
                <i data-s="learning" />
                учатся {states.learning}
              </li>
            ) : null}
            {states.fresh > 0 ? (
              <li>
                <i data-s="fresh" />
                новые {states.fresh}
              </li>
            ) : null}
          </ul>
          {/* «Лекции» counts a lecture's own cards; here the cards from ticket answers are in the total too. */}
          {fromWhere ? <p className="pg-note pg-note--small">{`Всего ${states.total}: ${fromWhere}.`}</p> : null}
        </>
      )}
    </article>
  );
}

/** «за 30 дней», or «с 3 октября» while the journal is younger than the window. */
function periodText(span: RecallWindow, short = false): string {
  if (!span.sinceJournal) return `за ${RECALL_WINDOW_DAYS} дней`;
  return `с ${short ? dayLabel(span.from) : formatDay(span.from)}`;
}

/** «Завтра — 2, всего на неделю — 6.» or that the next six days have none (the week's tile and the phone's card). */
function weekSentence(week: ForecastDay[]): string {
  const later = week.slice(1).reduce((sum, day) => sum + day.count, 0);
  const total = later + (week[0]?.count ?? 0);
  const tomorrow = week[1]?.count ?? 0;
  return later > 0 ? `${tomorrow > 0 ? `Завтра ${count(tomorrow, CARD_FORMS)}` : 'Завтра повторений нет'}, всего на неделю ${total}.` : 'На следующие 6 дней повторений нет.';
}

/** «Закреплено 3 из 8 · учатся 2 · новых 3»: the cards by state in one line, only the states that have cards. */
function statesLine(states: CardStates): string {
  const parts = [`Закреплено ${states.solid} из ${states.total}`];
  if (states.learning > 0) parts.push(`учатся ${states.learning}`);
  if (states.fresh > 0) parts.push(`новых ${states.fresh}`);
  return parts.join(' · ');
}

/**
 * The phone's summary (10_Project/Phone_Declutter_2026-10-08): the three tiles in one card. On top, what comes next —
 * the cards that wait now with the page's one blue «К карточкам», and the week in a line; under a hairline, what is
 * known — the cards by state, where they came from, and the share recalled once there is one. A part without data
 * is not drawn: no empty week of bars, no «пока нет» tile.
 */
function PhoneSummary({
  cards,
  journal,
  states,
  origins,
  recall,
  span,
  due,
  laterToday,
  week,
  offerAnalyze,
  onRetryCards,
  onRetryJournal,
}: {
  cards: Source<CardRow[]>;
  journal: Source<LearningEvent[]>;
  states: CardStates;
  origins: ReturnType<typeof originSplit>;
  recall: { answers: number; recalled: number };
  span: RecallWindow;
  due: number;
  laterToday: number;
  week: ForecastDay[];
  /** «Разобрать лекцию» under «Карточек пока нет», unless «Что подтянуть» already offers it. */
  offerAnalyze: boolean;
  onRetryCards: () => void;
  onRetryJournal: () => void;
}) {
  if (cards.status !== 'ok' || states.total === 0) {
    return (
      <section className="pg-sum" aria-label="Сводка">
        {cards.status === 'error' ? (
          <ErrorLine text="Карточки не загрузились." onRetry={onRetryCards} />
        ) : cards.status === 'loading' ? (
          <Quiet>Загружаем…</Quiet>
        ) : (
          <>
            <p className="pg-note">{ty('Карточек в повторении пока нет. Они появятся после разбора лекции и после ответов на билеты.')}</p>
            {offerAnalyze ? (
              <Link className="sf-link pg-tile-link" to="/analyze">
                Разобрать лекцию
              </Link>
            ) : null}
          </>
        )}
      </section>
    );
  }
  const share = recallShare(recall, RECALL_MIN_ANSWERS);
  const rest = laterTodayWords(laterToday, due > 0);
  const fromWhere = originPhrase(origins, 'many');
  return (
    <section className="pg-sum" aria-label="Сводка">
      {due > 0 ? (
        // «26 карточек ждут сейчас», then «К карточкам»: the reading order; the grid sets the button beside the number.
        // «Повторить» is for practising mistakes (copy audit of 06.11, #4): this one opens the cards.
        <div className="pg-sum-top">
          <p className="pg-big">{due}</p>
          <p className="pg-cap">{waitingNowWords(due)}</p>
          <Link className="sf-primary pg-sum-go" to="/review">
            К карточкам
          </Link>
        </div>
      ) : (
        <p className="pg-sum-none">Сейчас повторять нечего</p>
      )}
      {rest ? <p className="pg-sum-line">{`${rest[0].toUpperCase()}${rest.slice(1)}.`}</p> : null}
      <p className="pg-sum-line">{weekSentence(week)}</p>
      <div className="pg-sum-known">
        {states.solid + states.learning > 0 ? <StateBar states={states} /> : null}
        <p>{statesLine(states)}</p>
        {/* «Карточки: 18 из лекций, …»: the numbers name what they count (a newcomer read «18 из лекций» as lectures). */}
        {fromWhere ? <p className="pg-sum-muted">{`Карточки: ${fromWhere}.`}</p> : null}
        {journal.status === 'error' ? (
          <ErrorLine text="Журнал ответов не загрузился." onRetry={onRetryJournal} />
        ) : share !== null ? (
          <p>{typeset(`Вспомнили ${Math.round(share * 100)} % ${periodText(span)}: ${recall.recalled} из ${count(recall.answers, ANSWER_FORMS)}`)}</p>
        ) : null}
      </div>
    </section>
  );
}

function MemoryTile({
  journal,
  recall,
  span,
  hasCards,
  onRetry,
}: {
  journal: Source<LearningEvent[]>;
  recall: { answers: number; recalled: number };
  span: RecallWindow;
  hasCards: boolean;
  onRetry: () => void;
}) {
  const share = recallShare(recall, RECALL_MIN_ANSWERS);
  const forgot = recall.answers - recall.recalled;
  return (
    <article className="pg-tile pg-tile--blue" data-tile="memory" data-empty={share === null ? '' : undefined} aria-labelledby="pg-k-memory">
      <h2 className="pg-k" id="pg-k-memory">
        Вспомнили {periodText(span)}
      </h2>
      {journal.status === 'error' ? (
        <ErrorLine text="Журнал ответов не загрузился." onRetry={onRetry} />
      ) : journal.status === 'loading' ? (
        <Quiet>Загружаем…</Quiet>
      ) : share !== null ? (
        <>
          <p className="pg-big">{Math.round(share * 100)}&nbsp;%</p>
          <p className="pg-cap">
            {recall.recalled} из {count(recall.answers, ANSWER_FORMS)} на карточки
          </p>
          <span className="pg-state" aria-hidden="true">
            {recall.recalled > 0 ? <i data-s="hit" style={{ width: `${(recall.recalled / recall.answers) * 100}%` }} /> : null}
            {forgot > 0 ? <i data-s="miss" style={{ width: `${(forgot / recall.answers) * 100}%` }} /> : null}
          </span>
          <ul className="pg-keys">
            <li>
              <i data-s="hit" />
              вспомнили {recall.recalled}
            </li>
            <li>
              <i data-s="miss" />
              не вспомнили {forgot}
            </li>
          </ul>
        </>
      ) : (
        // Nothing to show yet: one sentence. What the share counts is in «Как считается».
        <p className="pg-note">
          {typeset(
            recall.answers > 0
              ? `Пока ${count(recall.answers, ANSWER_FORMS)} на карточки. Долю покажем после ${RECALL_MIN_ANSWERS}, осталось ${RECALL_MIN_ANSWERS - recall.answers}.`
              : hasCards
                ? `Ответов на карточки ${periodText(span)} пока нет.`
                : 'Карточки появятся после разбора лекции. Здесь будет видно, сколько из них вы вспомнили.',
          )}
        </p>
      )}
    </article>
  );
}

function AheadTile({
  cards,
  due,
  laterToday,
  hasCards,
  week,
  onRetry,
}: {
  cards: Source<CardRow[]>;
  due: number;
  laterToday: number;
  hasCards: boolean;
  week: ForecastDay[];
  onRetry: () => void;
}) {
  const rest = laterTodayWords(laterToday, due > 0);
  return (
    // With cards to repeat now, this tile leads on a phone: «К карточкам» is the page's next step.
    <article className="pg-tile" data-tile="ahead" data-lead={cards.status === 'ok' && due > 0 ? '' : undefined} aria-labelledby="pg-k-ahead">
      <h2 className="pg-k" id="pg-k-ahead">
        Повторения на неделю
      </h2>
      {cards.status === 'error' ? (
        <ErrorLine text="Расписание карточек не загрузилось." onRetry={onRetry} />
      ) : cards.status === 'loading' ? (
        <Quiet>Загружаем…</Quiet>
      ) : !hasCards ? (
        // No cards at all: no big «0» and no empty week.
        <p className="pg-note">{ty('Повторять пока нечего. Расписание на неделю появится вместе с карточками.')}</p>
      ) : (
        <>
          {/* The number and the one action side by side: on a phone «К карточкам» is on the first screen. */}
          <div className="pg-ahead-head">
            <p className="pg-big">{due}</p>
            {due > 0 ? (
              <Link className="sf-primary pg-tile-cta" to="/review">
                К карточкам
              </Link>
            ) : null}
          </div>
          {/* Decision 4: what waits now, then what comes later today («ещё 2 — позже сегодня»). */}
          <p className="pg-cap">{waitingNowWords(due)}</p>
          {rest ? <p className="pg-cap pg-cap-later">{rest}</p> : null}
          {/* One column of today beside six empty days is the number above drawn again. */}
          {week.slice(1).some((day) => day.count > 0) ? <ForecastBars days={week} /> : null}
          <p className="pg-note pg-note--small">{weekSentence(week)}</p>
        </>
      )}
    </article>
  );
}

function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return format(new Date(y, m - 1, d), 'd MMM', { locale: ru });
}

function weekdayOf(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return format(new Date(y, m - 1, d), 'EEEEEE', { locale: ru });
}

/** The reviews of the coming 7 days by the cards' schedule: today first (with what was missed). */
function ForecastBars({ days }: { days: ForecastDay[] }) {
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <figure className="pg-mini">
      <div className="pg-mini-plot" aria-hidden="true">
        {days.map((day, index) => (
          <div key={day.key} className="pg-mini-col">
            {day.count > 0 ? <span className="pg-mini-val">{day.count}</span> : null}
            <span
              className="pg-mini-bar"
              data-today={index === 0 ? '' : undefined}
              data-zero={day.count === 0 ? '' : undefined}
              style={{ height: day.count > 0 ? `${Math.max(6, (day.count / max) * 72)}px` : '3px' }}
            />
          </div>
        ))}
      </div>
      <div className="pg-mini-axis" aria-hidden="true">
        {days.map((day, index) => (
          <span key={day.key}>{index === 0 ? 'сег.' : index === 1 ? 'завт.' : weekdayOf(day.key)}</span>
        ))}
      </div>
      <figcaption className="sr-only">
        {days
          .map((day, index) => `${index === 0 ? 'Сегодня' : index === 1 ? 'Завтра' : shortDay(day.key)}: ${day.count > 0 ? count(day.count, CARD_FORMS) : 'повторений нет'}.`)
          .join(' ')}
      </figcaption>
    </figure>
  );
}

function todoKey(item: TodoItem): string {
  if (item.kind === 'mistakes' || item.kind === 'quiz') return item.kind;
  if (item.kind === 'exam') return `exam:${item.examId}`;
  return `${item.kind}:${item.lecture.id}`;
}

function title(row: LectureRow): string {
  return `«${displayMaterialTitle(row.title)}»`;
}

function TodoLine({
  item,
  span,
  syncing,
  failed,
  onAdd,
}: {
  item: TodoItem;
  span: RecallWindow;
  syncing: string | null;
  failed: string | null;
  onAdd: (lecture: LectureRow) => void;
}) {
  // A phone names the diary itself: «Разобрать» there also reads as «Разобрать лекцию» of this page.
  const phone = usePhone();
  let tone: 'pink' | 'yellow' | 'blue';
  let text: ReactNode;
  let action: ReactNode;
  switch (item.kind) {
    case 'weak':
      tone = 'pink';
      text = (
        <>
          {title(item.lecture)}: вспомнили {item.lecture.recall.recalled} из {count(item.lecture.recall.answers, ANSWER_FORMS)} {periodText(span)}
        </>
      );
      action =
        item.lecture.due > 0 ? (
          <Link className="pg-act" data-blue="" to={`/review?material=${item.lecture.id}`}>
            К карточкам
          </Link>
        ) : (
          <Link className="pg-act" to={`/library/${item.lecture.id}`}>
            Перечитать конспект
          </Link>
        );
      break;
    case 'mistakes': {
      tone = 'pink';
      const shown = item.topics.slice(0, 3);
      const rest = item.topics.length - shown.length;
      text = (
        <>
          {count(item.count, ['открытая ошибка', 'открытые ошибки', 'открытых ошибок'])}
          {shown.length > 0 ? `: ${shown.join(', ')}${rest > 0 ? ` и ещё ${rest}` : ''}` : ''}
        </>
      );
      action = (
        <Link className="pg-act" to="/mistakes">
          {phone ? 'Дневник ошибок' : 'Разобрать'}
        </Link>
      );
      break;
    }
    case 'add':
      tone = 'yellow';
      text = (
        <>
          {title(item.lecture)}: {count(item.lecture.notInReview, CARD_FORMS)} не{' '}
          {pluralRu(item.lecture.notInReview, ['добавлена', 'добавлены', 'добавлены'])} в повторение
          {failed === item.lecture.id ? <span className="pg-todo-err"> Не получилось добавить, попробуйте ещё раз.</span> : null}
        </>
      );
      action = (
        <button type="button" className="pg-act" disabled={syncing !== null} onClick={() => onAdd(item.lecture)}>
          {syncing === item.lecture.id ? 'Добавляем…' : 'Добавить'}
        </button>
      );
      break;
    case 'exam':
      tone = 'blue';
      // «ни в одной» stays whole at the end of a line.
      text = typeset(`«${item.title}»: ${count(item.none, ['вопрос', 'вопроса', 'вопросов'])} нет ни в одной лекции`);
      // The questions themselves, filtered: «Лист экзамена» named a place, not what to do there.
      action = (
        <Link className="pg-act" to={`/exams/${item.examId}?filter=cov:none`}>
          Показать вопросы
        </Link>
      );
      break;
    case 'quiz':
    default: {
      tone = 'yellow';
      const [first] = item.lectures;
      text =
        item.lectures.length === 1 ? (
          <>{title(first)}: самопроверка ещё не пройдена</>
        ) : (
          <>
            Самопроверка не пройдена в {item.lectures.length} {pluralRu(item.lectures.length, ['лекции', 'лекциях', 'лекциях'])}. Начните с {title(first)}
          </>
        );
      action = (
        <Link className="pg-act" to={`/library/${first.id}?section=quiz`} aria-label={`Пройти самопроверку: ${displayMaterialTitle(first.title)}`}>
          Пройти самопроверку
        </Link>
      );
      break;
    }
  }
  return (
    <li className="pg-todo-row">
      <i className="pg-todo-dot" data-tone={tone} aria-hidden="true" />
      <span className="pg-todo-t">{text}</span>
      {action}
    </li>
  );
}

/** «повторение завтра», «повторение 9 окт.»: when the lecture's next card comes back. */
function nextReviewText(iso: string, now: Date): string {
  const date = new Date(iso);
  const key = localDateKey(date);
  if (key === localDateKey(now)) return 'повторение сегодня';
  if (key === shiftDateKey(localDateKey(now), 1)) return 'повторение завтра';
  return `повторение ${format(date, 'd MMM', { locale: ru })}`;
}

/** «самопроверка 4 из 5, 2 окт. · повторно 5 из 5 · 1 ошибка» — only what exists. */
function lectureMeta(row: LectureRow, quizKnown: boolean): string {
  const parts: string[] = [];
  if (quizKnown) {
    if (row.metrics.quiz) {
      parts.push(`самопроверка ${row.metrics.quiz.correct} из ${row.metrics.quiz.total}, ${dayLabel(row.metrics.quiz.date)}`);
      if (row.metrics.quizRepeat) parts.push(`повторно ${row.metrics.quizRepeat.correct} из ${row.metrics.quizRepeat.total}`);
    } else if (row.hasQuiz) parts.push('самопроверка не пройдена');
  }
  if (row.mistakes > 0) parts.push(count(row.mistakes, ['открытая ошибка', 'открытые ошибки', 'открытых ошибок']));
  return parts.join(' · ');
}

function LectureLine({
  row,
  span,
  now,
  cardsKnown,
  quizKnown,
  fromAnswers,
  syncing,
  failed,
  onAdd,
}: {
  row: LectureRow;
  span: RecallWindow;
  now: Date;
  cardsKnown: boolean;
  quizKnown: boolean;
  /** The lecture's cards that came from answers to tickets (decision 4). */
  fromAnswers: number;
  syncing: string | null;
  failed: string | null;
  onAdd: (lecture: LectureRow) => void;
}) {
  const share = recallShare(row.recall, LECTURE_RECALL_MIN);
  const meta = lectureMeta(row, quizKnown);
  const name = displayMaterialTitle(row.title);
  const answers = Math.min(fromAnswers, row.states.total);
  const fromWhere = originPhrase({ total: row.states.total, lecture: row.states.total - answers, answers }, 'one');
  let action: ReactNode = null;
  if (cardsKnown && row.action?.kind === 'review') {
    action = (
      <Link className="pg-act" data-blue="" to={`/review?material=${row.id}`} aria-label={`Повторить ${count(row.action.count, CARD_ACC)}: ${name}`}>
        Повторить {row.action.count}
      </Link>
    );
  } else if (cardsKnown && row.action?.kind === 'add') {
    action = (
      <button type="button" className="pg-act" disabled={syncing !== null} onClick={() => onAdd(row)} aria-label={`Добавить карточки в повторение: ${name}`}>
        {syncing === row.id ? 'Добавляем…' : 'В повторение'}
      </button>
    );
  } else if (quizKnown && row.action?.kind === 'quiz') {
    action = (
      <Link className="pg-act" to={`/library/${row.id}?section=quiz`} aria-label={`Пройти самопроверку: ${name}`}>
        Пройти самопроверку
      </Link>
    );
  } else if (cardsKnown && row.states.total > 0 && row.states.solid === row.states.total) {
    action = <span className="pg-done">Всё закреплено</span>;
  } else if (cardsKnown && row.nextReview) {
    action = <span className="pg-lec-next">{nextReviewText(row.nextReview, now)}</span>;
  }
  return (
    <li className="pg-lec" data-material={row.id}>
      <div className="pg-lec-main">
        <Link className="pg-lec-t" to={`/library/${row.id}`}>
          {name}
        </Link>
        {meta ? <span className="pg-lec-meta">{meta}</span> : null}
        {failed === row.id ? <span className="pg-todo-err">Не получилось добавить карточки, попробуйте ещё раз.</span> : null}
      </div>
      <div className="pg-lec-cards">
        {!cardsKnown ? null : row.states.total > 0 ? (
          <>
            <StateBar states={row.states} />
            <span className="pg-lec-cap">
              {row.states.fresh === row.states.total
                ? count(row.states.total, ['новая карточка', 'новые карточки', 'новых карточек'])
                : `закреплено ${row.states.solid} из ${row.states.total}${row.states.fresh > 0 ? ` · новых ${row.states.fresh}` : ''}`}
            </span>
            {/* «Лекции» shows the lecture's own cards; the rest came from answers to its tickets. */}
            {fromWhere ? <span className="pg-lec-cap pg-lec-origin">{fromWhere}</span> : null}
          </>
        ) : (
          <span className="pg-lec-cap">{row.notInReview > 0 ? `${count(row.notInReview, CARD_FORMS)} не в повторении` : 'карточек нет'}</span>
        )}
      </div>
      <div className="pg-lec-recall">
        {share !== null ? (
          <>
            <span className="pg-lec-share">вспомнили {Math.round(share * 100)}&nbsp;%</span>
            <span className="pg-lec-cap">
              {row.recall.recalled} из {row.recall.answers} {periodText(span, true)}
            </span>
          </>
        ) : row.recall.answers > 0 ? (
          <span className="pg-lec-cap">
            {count(row.recall.answers, ANSWER_FORMS)} {periodText(span, true)}
          </span>
        ) : null}
      </div>
      <div className="pg-lec-act">{action}</div>
    </li>
  );
}

const NO_EXAM_DAYS: ExamQuestionDay[] = [];

/**
 * «Занятия по дням» (LIB-12): the answers of the last 30 days — to cards (the daily counters), to
 * exam tickets (the journal) and to the questions of an exam's file (exam containers: the same read
 * as «Профиль») — as columns, and one sentence. A day with a test counts as a day of study too; a
 * day with answers of several kinds is one day, in «занятия в N из 30 дней» and in the days in a row.
 * The header of the page counts all these answers, so this section does as well.
 */
function ActivitySection({
  activity,
  quiz,
  journal,
  examDays,
  examsOn,
  onRetry,
  onRetryJournal,
  onRetryExamDays,
}: {
  activity: Source<SessionRow[]>;
  quiz: Source<LearningEvent[]>;
  journal: Source<LearningEvent[]>;
  examDays: Source<ExamQuestionDay[]>;
  /** The account has exam containers: when their answers cannot be read, the section says so. */
  examsOn: boolean;
  onRetry: () => void;
  onRetryJournal: () => void;
  onRetryExamDays: () => void;
}) {
  const phone = usePhone();
  const today = localDateKey();
  const firstDay = shiftDateKey(today, -(ACTIVITY_DAYS - 1));
  // Ticket answers from the journal (its card answers are the same as the daily counters) and the tests.
  const events = useMemo(
    () => [...(journal.status === 'ok' ? journal.data.filter((event) => event.kind === 'exam_answer') : []), ...(quiz.status === 'ok' ? quiz.data : [])],
    [journal, quiz],
  );
  const sessions = useMemo(() => (activity.status === 'ok' ? activity.data : []), [activity]);
  const examQuestionDays = useMemo(() => (examDays.status === 'ok' ? examDays.data : NO_EXAM_DAYS), [examDays]);
  const days = useMemo(
    () => answersByDay({ sessions, events, examQuestionDays, from: firstDay, to: today }),
    [sessions, events, examQuestionDays, firstDay, today],
  );

  // One sentence about the last 30 days. Only what happened is named: no «0 ответов», no «0 дней подряд».
  const cardAnswers = days.reduce((sum, day) => sum + day.cards, 0);
  const ticketAnswers = days.reduce((sum, day) => sum + day.tickets, 0);
  const questionAnswers = days.reduce((sum, day) => sum + day.questions, 0);
  // The days that have a column. The columns are drawn from BAR_DAYS of them: one or two columns at the
  // right edge of an empty month say no more than the sentence above them.
  const barDays = days.filter((day) => day.cards + day.tickets + day.questions > 0).length;
  const drawBars = cardAnswers + ticketAnswers + questionAnswers > 0 && barDays >= (phone ? PHONE_BAR_DAYS : BAR_DAYS);
  const summaryParts: string[] = [];
  if (activity.status === 'ok') {
    const recentQuiz = quiz.status === 'ok' ? quiz.data.filter((e) => e.local_date >= firstDay && e.local_date <= today) : [];
    // One entry per day: a day with cards and questions of an exam is one day of study.
    const studyDays = days.filter((day) => day.cards + day.tickets + day.tests + day.questions > 0).length;
    const tests = new Set(recentQuiz.filter((e) => e.session_id).map((e) => e.session_id)).size;
    if (cardAnswers > 0) summaryParts.push(`${count(cardAnswers, ANSWER_FORMS)} на карточки`);
    if (ticketAnswers > 0) summaryParts.push(`${count(ticketAnswers, ANSWER_FORMS)} на билеты`);
    if (questionAnswers > 0) summaryParts.push(`${count(questionAnswers, ANSWER_FORMS)} на вопросы экзаменов`);
    if (tests > 0) summaryParts.push(count(tests, ['самопроверка', 'самопроверки', 'самопроверок']));
    if (studyDays > 0) summaryParts.push(`занятия в ${studyDays} из ${ACTIVITY_DAYS} дней`);
    const streak = studyStreak({ sessions: activity.data, events, examQuestionDays });
    if (streak > 0) summaryParts.push(`сейчас ${count(streak, ['день', 'дня', 'дней'])} подряд`);
  }

  return (
    <Section title="Занятия по дням" id="pg-days">
      {activity.status === 'error' ? (
        <ErrorLine text="Активность по дням не загрузилась." onRetry={onRetry} />
      ) : activity.status === 'loading' ? (
        <Quiet>Загружаем…</Quiet>
      ) : (
        <div className="pg-card pg-activity">
          <Quiet>{typeset(summaryParts.length > 0 ? `За ${ACTIVITY_DAYS} дней: ${summaryParts.join(', ')}.` : `За ${ACTIVITY_DAYS} дней занятий не было.`)}</Quiet>
          {journal.status === 'error' ? (
            <ErrorLine text="Ответы на билеты не загрузились, их дни здесь не учтены." onRetry={onRetryJournal} />
          ) : null}
          {examDays.status === 'error' && examsOn ? (
            <ErrorLine text="Ответы на вопросы экзаменов не загрузились, их дни здесь не учтены." onRetry={onRetryExamDays} />
          ) : null}
          {/* Bars only when there is something to draw: no empty axis. */}
          {drawBars ? <DayBars data={days} /> : null}
        </div>
      )}
    </Section>
  );
}

function LegacyExams({ rows }: { rows: LegacyExamRow[] }) {
  const last = rows[0];
  return (
    <div className="pg-card pg-list-card">
      <p className="pg-list-lead">
        Пройдено: {rows.length}. Последний {dayLabel(last.completed_at)}: {count(Number(last.score) || 0, ['балл', 'балла', 'баллов'])} из 100.
      </p>
      <ul className="pg-rows">
        {rows.slice(0, 5).map((row) => (
          <li key={row.id} className="pg-row">
            <span className="pg-row-t">
              {dayLabel(row.completed_at)}
              {row.subject ? ` · ${row.subject}` : ''}
            </span>
            <span className="pg-row-n">{Number(row.score) || 0} из 100</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** «карточки», «карточки и билеты», «карточки, билеты и вопросы экзаменов». */
function andList(parts: readonly string[]): string {
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} и ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/**
 * Answers per day as plain columns: card answers in the blue, the exams' answers — to tickets and to
 * the questions of an exam's file — in the ink on top of them (a hairline between), the total over a
 * non-zero day, a stub on a zero day, an axis from the first day to «сегодня». No hover; a key when
 * both parts are there, the ink's naming what it counts; a table for screen readers, every kind apart.
 */
function DayBars({ data }: { data: DayAnswers[] }) {
  const examsOf = (day: DayAnswers) => day.tickets + day.questions;
  const totalOf = (day: DayAnswers) => day.cards + examsOf(day);
  const max = Math.max(1, ...data.map(totalOf));
  const peak = data.reduce((best, day) => (totalOf(day) > totalOf(best) ? day : best), data[0]);
  const hasCards = data.some((day) => day.cards > 0);
  const hasTickets = data.some((day) => day.tickets > 0);
  const hasQuestions = data.some((day) => day.questions > 0);
  // What the ink counts: «билеты», «вопросы экзаменов» or both, named as they are.
  const examWords = [...(hasTickets ? ['билеты'] : []), ...(hasQuestions ? ['вопросы экзаменов'] : [])];
  const what = `Ответы на ${andList([...(hasCards ? ['карточки'] : []), ...examWords])}`;
  return (
    <figure className="sf-bars pg-bars">
      <div className="sf-bars-plot" aria-hidden="true">
        {data.map((day) => {
          const total = totalOf(day);
          return (
            <div key={day.key} className="sf-bars-day">
              {total > 0 ? (
                <>
                  <span className="sf-bars-val">{total}</span>
                  <span className="pg-bar-stack" style={{ height: `${Math.max(3, (total / max) * 100)}px` }}>
                    {examsOf(day) > 0 ? <span className="pg-bar-part" data-kind="exams" style={{ flexGrow: examsOf(day) }} /> : null}
                    {day.cards > 0 ? <span className="pg-bar-part" data-kind="cards" style={{ flexGrow: day.cards }} /> : null}
                  </span>
                </>
              ) : (
                <span className="sf-bars-bar" data-zero="" />
              )}
            </div>
          );
        })}
      </div>
      <div className="sf-bars-axis" aria-hidden="true">
        <span>{shortDay(data[0].key)}</span>
        <span>сегодня</span>
      </div>
      {hasCards && examWords.length > 0 ? (
        <ul className="pg-bar-keys" aria-hidden="true">
          <li>
            <i data-kind="cards" />
            на карточки
          </li>
          <li>
            <i data-kind="exams" />
            {`на ${andList(examWords)}`}
          </li>
        </ul>
      ) : null}
      <figcaption className="pg-figcap">{typeset(sentence(`${what} по дням; больше всего ${totalOf(peak)} — ${shortDay(peak.key)}`))}</figcaption>
      {/* The box that hides it is a div: a table keeps the height of its 30 rows under .sr-only, and that
          stretched the page by some 600 px of empty canvas below «Как считается». */}
      <div className="sr-only">
        <table>
          <caption>Ответов по дням</caption>
          <thead>
            <tr>
              <th scope="col">День</th>
              <th scope="col">На карточки</th>
              <th scope="col">На билеты</th>
              {hasQuestions ? <th scope="col">На вопросы экзаменов</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.map((day) => (
              <tr key={day.key}>
                <td>{shortDay(day.key)}</td>
                <td>{day.cards}</td>
                <td>{day.tickets}</td>
                {hasQuestions ? <td>{day.questions}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
