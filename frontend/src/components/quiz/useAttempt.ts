import { useEffect, useRef, useState } from 'react';
import type { QuizAnswerInput, QuizAttempt, QuizAttemptItem, QuizResult } from '../../types/quiz';
import { finishQuiz, quizResult, sendAnswers } from '../../api/quizzes';
import { survivesReload } from '../../lib/quizzes/guestToken';
import { clockOffset, clockText, secondsLeft, timeStage } from '../../lib/quizzes/quizModel';
import { track } from '../../lib/telemetry';
import { isAnswered, type AnyAnswer } from '../containers/mockModel';
import { fromSaved, isKindAnswer, quizInput } from '../../lib/kinds/answer';
import { askedOf, carryAnswer, type AskedItem } from './carryAnswer';
import { RUN } from './copyTake';

/**
 * The machinery of an attempt of «Контрольная», whatever draws it (QuizRun: one question at a time; QuizDocRun: the
 * studio's page, release 47.2). Each change goes to quiz_answer after half a second of quiet (the changes of that half
 * second in one call), a copy waits on the device under `quiz:<attempt_id>` until the server says it is saved, and a
 * failed send is tried again (sooner and sooner apart, at once when the network comes back). The server takes a call
 * whole or not at all, so one answer it cannot take (the author changed or deleted the question meanwhile) would hold
 * back all the others: the call is halved until that answer is alone, the rest are saved, and `refused` names it. A
 * server with 20261223120000_constructor_drafts saves the rest itself and names the answers it left out (`skipped`):
 * they go the same way, without the halving. After a refusal, and before an answer of an attempt the server has not
 * heard of for an hour, the questions are taken again (`again`: quiz_start gives the same attempt): by then the author
 * may have moved the options, and a press would go to another one. An answer goes with the words it was given to
 * (carryAnswer.ts); where they are gone the pupil is asked again. The clock counts to the server's deadline_at,
 * corrected by the difference of the clocks; at 0:00 the waiting answers go and the attempt is finished. MC012 (the server closed the attempt) shows
 * its result. A reload starts again from quiz_start, which gives the same attempt with the server's answers; the unsent
 * ones of this device are put back over them and sent.
 *
 * A taker without an account passes the device's token, and every call of the attempt goes with it (quiz_guest_answer
 * / _finish / _result). With five minutes left and again with one the attempt says so once each (`lowNote`), only when
 * it crosses that mark, and only for an attempt longer than the mark (timeStage).
 */

export type QuizAnswer = AnyAnswer;

/** Quiet time before a change is sent. */
export const SEND_DELAY_MS = 500;
/** Waits between tries after a failed send (the last one repeats). */
export const RETRY_MS = [1000, 2000, 5000, 10000, 30000] as const;

/** quiz_answer takes 1..200 answers a call (a long test filled in without a network waits with more). */
export const ANSWERS_PER_SEND = 200;
/**
 * The server keeps the options of an open attempt in their places for an hour after its start or its last answer; a
 * little less here, for the way there and back. With a time limit it keeps them till the time is up, but `deadline_at`
 * may as well be the closing of the link, which keeps nothing: the hour counts for every attempt.
 */
export const SILENCE_MS = 55 * 60_000;
/** This near the deadline quiz_start could come after it, and begin a new attempt. */
const LAST_MS = 15_000;
/** Questions read this recently are what the server has. */
const JUST_READ_MS = 60_000;
/** The details of 22023 that are about one answer; any other refusal is about the whole call. */
const ABOUT_ONE_ANSWER: ReadonlySet<string> = new Set(['item', 'chosen', 'text', 'texts']);

/** Where the unsent answers of an attempt wait on this device. */
export const storeKey = (attemptId: string) => `quiz:${attemptId}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAnswerValue(value: unknown): value is QuizAnswer {
  return value === null || typeof value === 'string' || (Array.isArray(value) && value.every((n) => Number.isInteger(n) && n >= 0))
    || isKindAnswer(value);
}

/** The unsent answers kept on this device (nothing when storage is closed or the copy is unreadable). */
export function readPending(attemptId: string): Record<string, QuizAnswer> {
  try {
    const raw = window.localStorage.getItem(storeKey(attemptId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const out: Record<string, QuizAnswer> = {};
    for (const [itemId, value] of Object.entries(parsed)) if (isAnswerValue(value)) out[itemId] = value;
    return out;
  } catch {
    return {};
  }
}

/** The questions those answers were given to, beside them: after a reload they may be others. */
const askedKey = (attemptId: string) => `quiz-asked:${attemptId}`;

function readAsked(attemptId: string): Record<string, AskedItem> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(askedKey(attemptId)) ?? '{}');
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, item]) => isRecord(item) && Array.isArray(item.options))) as Record<string, AskedItem>;
  } catch {
    return {};
  }
}

function writePending(attemptId: string, pending: Record<string, QuizAnswer>, items: readonly QuizAttemptItem[] = []): void {
  try {
    if (Object.keys(pending).length === 0) {
      window.localStorage.removeItem(storeKey(attemptId));
      window.localStorage.removeItem(askedKey(attemptId));
      return;
    }
    window.localStorage.setItem(storeKey(attemptId), JSON.stringify(pending));
    window.localStorage.setItem(askedKey(attemptId), JSON.stringify(Object.fromEntries(items.filter((item) => item.id in pending).map((item) => [item.id, askedOf(item)]))));
  } catch {
    // Without storage the answers still go to the server; they just cannot outlive a closed tab unsent.
  }
}

function fromServer(answer: { chosen: number[] | null; text: string | null; texts?: string[] | null }, kind?: QuizAttemptItem['kind']): QuizAnswer {
  if (kind && !['single', 'multiple', 'short'].includes(kind)) return fromSaved(kind, answer);
  if (Array.isArray(answer.chosen) && answer.chosen.length > 0) return [...answer.chosen];
  if (typeof answer.text === 'string' && answer.text !== '') return answer.text;
  return null;
}

/** A moment of the server's by the device's clock; no moment at all is never. */
const onDevice = (iso: string | null, offset: number) => (iso === null ? Infinity : Date.parse(iso) - offset);

/** The answers an attempt came with. */
function serverAnswers(attempt: QuizAttempt): Record<string, QuizAnswer> {
  const kindOf = new Map(attempt.items.map((item) => [item.id, item.kind]));
  const answers: Record<string, QuizAnswer> = {};
  for (const answer of attempt.answers ?? []) if (kindOf.has(answer.item_id)) answers[answer.item_id] = fromServer(answer, kindOf.get(answer.item_id));
  return answers;
}

/**
 * Half of an emoji (a text cut in its middle) and the zero character are not text to PostgreSQL: one of them refuses the
 * whole call, every time it is sent. They stay out of it.
 */
const sendable = (text: string) =>
  Array.from(text)
    .filter((char) => char !== '\0' && !/^[\ud800-\udfff]$/.test(char))
    .join('');

/** One answer as quiz_answer takes it; an empty choice or text takes the answer back. */
function toInput(itemId: string, answer: QuizAnswer, kind: QuizAttemptItem['kind']): QuizAnswerInput {
  const input = inputOf(itemId, answer, kind);
  if (typeof input.text === 'string') return { ...input, text: sendable(input.text) };
  if (Array.isArray(input.texts)) return { ...input, texts: input.texts.map(sendable) };
  return input;
}

function inputOf(itemId: string, answer: QuizAnswer, kind: QuizAttemptItem['kind']): QuizAnswerInput {
  if (!['single', 'multiple', 'short'].includes(kind)) return quizInput(itemId, kind, answer);
  if (kind === 'short') return { item_id: itemId, text: typeof answer === 'string' ? answer.trim() : '' };
  return { item_id: itemId, chosen: Array.isArray(answer) ? [...(answer as number[])].sort((a, b) => a - b) : [] };
}

function codeOf(error: unknown): string {
  return isRecord(error) && typeof error.code === 'string' ? error.code : '';
}

const detailOf = (error: unknown) => (isRecord(error) && typeof error.detail === 'string' ? error.detail : '');

/** 'none': nothing waits any more, and none of what was sent was taken. */
type SendOutcome = 'ok' | 'none' | 'over' | 'lost' | 'offline' | 'failing';

/** The result of an attempt the server closed; one it has not closed yet (22023 unfinished) is finished (idempotent). */
async function resultOf(attemptId: string, token: string | null): Promise<QuizResult> {
  try {
    return await quizResult(attemptId, token);
  } catch (error) {
    if (codeOf(error) === '22023') return finishQuiz(attemptId, token);
    throw error;
  }
}

function failureOf(error: unknown): 'offline' | 'failing' {
  const code = codeOf(error);
  const offline = code === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false);
  return offline ? 'offline' : 'failing';
}

const retryDelay = (failures: number) => RETRY_MS[Math.min(Math.max(failures, 1), RETRY_MS.length) - 1];

/**
 * Where an attempt goes on from, by the questions in the order they are met: with going back allowed, the first
 * without an answer (all answered — the last); only forward, the one after the last answered. An index of `ids`.
 */
export function resumeIndex(ids: readonly string[], answers: Readonly<Record<string, unknown>>, allowBack: boolean): number {
  if (ids.length === 0) return 0;
  const has = (id: string) => isAnswered(answers[id] as QuizAnswer | undefined);
  if (allowBack) {
    const first = ids.findIndex((id) => !has(id));
    return first >= 0 ? first : ids.length - 1;
  }
  let lastAnswered = -1;
  ids.forEach((id, index) => {
    if (has(id)) lastAnswered = index;
  });
  return Math.min(ids.length - 1, lastAnswered + 1);
}

/** Why the server did not take an answer: the question is not what it was, or it is gone from the test. */
export type Refusal = 'changed' | 'gone';

export type SaveStatus = 'idle' | 'saved' | 'offline' | 'failing';
/** 'guard': «Защита от списывания» of the strict level ended it at its limit (`count` — the times away, for its words). */
export type Ending = { reason: 'sent' | 'time' | 'guard'; state: 'sending' | 'offline' | 'failed'; count?: number };

export interface AttemptRun {
  id: string;
  /** The questions as the server gave them last. One deleted since stays in its place, so the numbers do. */
  items: QuizAttemptItem[];
  /** The answers of the attempt now (the server's, this device's unsent ones over them, then each change). */
  answers: Record<string, QuizAnswer>;
  /** The answers the attempt started with on this screen: where to go on from. */
  startAnswers: Record<string, QuizAnswer>;
  /** A change: kept on the device, sent after half a second of quiet. */
  update: (itemId: string, value: QuizAnswer) => void;
  status: SaveStatus;
  /** «Сохранено», «Нет связи — …», «Ответы пока не сохранились — …», or ''. */
  statusText: string;
  /** The questions whose last answer the server did not take, until it takes a new one. */
  refused: Readonly<Record<string, Refusal>>;
  /** The questions on screen are as the author left them: a refused one can be answered again here, without a reload. */
  upToDate: boolean;
  /** A new page goes on with this attempt (not for a guest whose browser keeps no token: it would start anew). */
  canReload: boolean;
  /** The end on its way (or waiting for the network); null while the attempt goes on. */
  ending: Ending | null;
  /** «Завершить» (sent), the clock at 0:00 (time), or the strict level's limit (guard, with the count). */
  end: (reason: Ending['reason'], count?: number) => void;
  /** «Сдать ещё раз». */
  retryEnd: () => void;
  /** «Вернуться к вопросам» from a failed end (only one the person asked for, with time left). */
  backToQuestions: () => void;
  canGoBack: boolean;
  /** Seconds left (null without a timer), the clock's words, how near the end (0 / 1 / 2), the strip's share. */
  left: number | null;
  timeText: string | null;
  stage: 0 | 1 | 2;
  share: number | null;
  /** «Осталось 5 минут» / «Осталась 1 минута», said once each (role status). */
  lowNote: string;
  /** The attempt was opened again after a while: a line says it goes on (until the first change). */
  resumed: boolean;
}

/** Nothing more to do on this question: it has an answer the server has not refused, or it is gone from the test. */
export function isSettled(run: Pick<AttemptRun, 'answers' | 'refused'>, itemId: string): boolean {
  const refusal = run.refused[itemId];
  return refusal === 'gone' || (refusal === undefined && isAnswered(run.answers[itemId]));
}

export interface AttemptHandlers {
  onResult: (result: QuizResult) => void;
  onLost: (message: string) => void;
  /** The same attempt from quiz_start, with its questions as they are now. */
  again?: () => Promise<QuizAttempt>;
}

export function useAttempt(attempt: QuizAttempt, token: string | null, { onResult, onLost, again }: AttemptHandlers): AttemptRun {
  const id = attempt.attempt_id;

  // The start: the server's answers, the unsent ones of this device over them.
  const [start] = useState(() => {
    const answers = serverAnswers(attempt);
    const pending: Record<string, QuizAnswer> = {};
    const refused: Record<string, Refusal> = {};
    const kept = readPending(id);
    const asked = readAsked(id);
    for (const item of attempt.items) {
      if (!(item.id in kept)) continue;
      const value = asked[item.id] ? carryAnswer(asked[item.id], item, kept[item.id]) : kept[item.id];
      if (value === undefined) refused[item.id] = 'changed';
      else {
        pending[item.id] = value;
        answers[item.id] = value;
      }
    }
    const resumed = Date.parse(attempt.server_now) - Date.parse(attempt.started_at) > 15_000;
    return { answers, pending, refused, offset: clockOffset(attempt.server_now, Date.now()), resumed };
  });
  const [canReload] = useState(() => token === null || survivesReload(token));
  const [items, setItems] = useState(attempt.items);
  /** The same for the sending machine, which lives in refs. */
  const itemsNow = useRef(attempt.items);

  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>(start.answers);
  const [deadline, setDeadline] = useState<string | null>(attempt.deadline_at);
  const [offset, setOffset] = useState(start.offset);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [ending, setEnding] = useState<Ending | null>(null);
  const [resumed, setResumed] = useState(start.resumed);
  const [refused, setRefused] = useState<Readonly<Record<string, Refusal>>>(start.refused);
  const [upToDate, setUpToDate] = useState(true);

  // The sending machine: refs only, so the listeners registered once always see the current state.
  const pending = useRef<Record<string, QuizAnswer>>({ ...start.pending });
  const versions = useRef<Record<string, number>>({});
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const sendTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);
  const failures = useRef(0);
  const refusals = useRef<Readonly<Record<string, Refusal>>>(start.refused);
  /** When the server last counted this attempt as being written, when its questions were read, and whether an answer to
   *  them has been refused since: outOfDate(). By the device's clock. */
  const heardAt = useRef(Date.now() - Math.max(0, Date.parse(attempt.server_now) - Date.parse(attempt.started_at) || 0));
  const readAt = useRef(Date.now());
  const refusedSince = useRef(false);
  /** The deadline by the device's clock. */
  const endsAt = useRef(onDevice(attempt.deadline_at, start.offset));
  const endingRef = useRef<Ending | null>(null);
  /** The refusals already told when the end was asked for: only those that came after it give the questions back. */
  const toldAtEnd = useRef<Readonly<Record<string, Refusal>>>({});
  const done = useRef(false);
  const live = useRef(true);
  const handlers = useRef({ onResult, onLost, again });
  handlers.current = { onResult, onLost, again };

  const clearTimer = (ref: { current: number | null }) => {
    if (ref.current !== null) window.clearTimeout(ref.current);
    ref.current = null;
  };

  /** Server calls one after another: a send never overtakes the one before it, the finish waits for both. */
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(task, task);
    chain.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  type Waiting = { itemId: string; value: QuizAnswer; version: number };
  /** The server has answered about this answer: it waits no more, unless it changed while the call was on its way. */
  const settle = ({ itemId, version }: Waiting) => {
    if ((versions.current[itemId] ?? 0) === version) delete pending.current[itemId];
  };
  const keep = () => writePending(id, pending.current, itemsNow.current);
  /** What was refused goes to the screen once its question is there as it is now. */
  const showRefused = () => {
    if (!live.current) return;
    setRefused(refusals.current);
    setUpToDate(!refusedSince.current);
  };
  /** The server's deadline (the author may have moved the closing) and its clock. */
  const setClock = ({ deadline_at, server_now }: { deadline_at: string | null; server_now: string }) => {
    if (deadline_at === null || (typeof deadline_at === 'string' && deadline_at)) {
      endsAt.current = onDevice(deadline_at, clockOffset(server_now, Date.now()));
      if (live.current) setDeadline(deadline_at);
    }
    if (live.current && typeof server_now === 'string' && server_now) {
      const at = Date.now();
      setOffset(clockOffset(server_now, at));
      setNow(at);
    }
  };

  /**
   * Whether the questions on screen may not be the author's any more: an answer they do not take, or an hour without
   * one, after which a press could go to another option.
   */
  const outOfDate = (): boolean => {
    if (!handlers.current.again || Date.now() - readAt.current < JUST_READ_MS) return false;
    return refusedSince.current || Date.now() - heardAt.current >= SILENCE_MS;
  };
  /** The questions as they are now, with the answers that go with them. */
  const take = (next: QuizAttempt) => {
    const there = new Map(next.items.map((item) => [item.id, item]));
    const shown = serverAnswers(next);
    const lost: Record<string, Refusal> = {};
    const now = itemsNow.current.map((was) => {
      const item = there.get(was.id);
      if (!item) {
        lost[was.id] = 'gone';
        delete pending.current[was.id];
        return was;
      }
      if (was.id in pending.current) {
        const value = carryAnswer(was, item, pending.current[was.id]);
        if (value === undefined) {
          lost[was.id] = 'changed';
          delete pending.current[was.id];
        } else {
          pending.current[was.id] = value;
          shown[was.id] = value;
        }
      }
      return JSON.stringify(was) === JSON.stringify(item) ? was : item;
    });
    readAt.current = Date.now();
    refusedSince.current = false;
    if (Object.entries(lost).some(([itemId, refusal]) => refusals.current[itemId] !== refusal)) refusals.current = { ...refusals.current, ...lost };
    if (now.some((item, at) => item !== itemsNow.current[at])) itemsNow.current = now;
    keep();
    setClock(next);
    if (!live.current) return;
    setItems(itemsNow.current);
    setAnswers((before) => ({ ...Object.fromEntries(Object.entries(before).filter(([itemId]) => lost[itemId] === 'gone')), ...shown }));
  };
  const takeAgain = async (): Promise<SendOutcome> => {
    const { again: ask } = handlers.current;
    if (!ask || endsAt.current - Date.now() < LAST_MS) return 'ok';
    try {
      // quiz_start begins a new attempt when this one is over, so that is asked first.
      const over = await quizResult(id, token).then(
        () => true,
        (error: unknown) => {
          if (codeOf(error) === '22023') return false;
          throw error;
        },
      );
      if (over) return 'over';
      const next = await ask();
      if (next.attempt_id !== id) return 'over';
      failures.current = 0;
      take(next);
      return 'ok';
    } catch (error) {
      const code = codeOf(error);
      if (code === 'P0002') return 'lost';
      if (code.startsWith('MC') || code.startsWith('22')) {
        // It gives the questions to nobody now (guests turned off): the attempt goes on with those on the screen.
        readAt.current = Date.now();
        return 'ok';
      }
      failures.current += 1;
      return failureOf(error);
    }
  };

  /** One call; one answer the server cannot take is found by halves, and the others are saved without it. */
  const sendPart = async (part: Waiting[]): Promise<SendOutcome> => {
    try {
      const saved = await sendAnswers(
        id,
        part.map(({ itemId, value }) => toInput(itemId, value, itemsNow.current.find((item) => item.id === itemId)?.kind ?? 'single')),
        token,
      );
      part.forEach(settle);
      keep();
      failures.current = 0;
      const sent = new Set(part.map(({ itemId }) => itemId));
      const skipped = new Map((saved.skipped ?? []).filter((answer) => sent.has(answer.item_id)).map(({ item_id, why }) => [item_id, why === 'gone' ? 'gone' : 'changed'] as const));
      const still = Object.entries(refusals.current).filter(([itemId]) => !sent.has(itemId));
      if (skipped.size > 0 || still.length < Object.keys(refusals.current).length) refusals.current = Object.fromEntries([...still, ...skipped]);
      if ([...skipped.values()].includes('changed')) refusedSince.current = true;
      if (part.some(({ itemId, value }) => !skipped.has(itemId) && isAnswered(value))) heardAt.current = Date.now();
      setClock(saved);
      return skipped.size < part.length ? 'ok' : 'none';
    } catch (error) {
      const code = codeOf(error);
      if (code === 'MC012') return 'over';
      if (code === 'P0002') return 'lost';
      const detail = detailOf(error);
      if (code === '22023' && ABOUT_ONE_ANSWER.has(detail)) {
        if (part.length > 1) {
          const middle = Math.ceil(part.length / 2);
          return sendParts([part.slice(0, middle), part.slice(middle)]);
        }
        // Sending it again would be refused again: it leaves the device's copy, and the pupil is told.
        settle(part[0]);
        keep();
        refusals.current = { ...refusals.current, [part[0].itemId]: detail === 'item' ? 'gone' : 'changed' };
        if (detail !== 'item') refusedSince.current = true;
        return 'none';
      }
      failures.current += 1;
      return failureOf(error);
    }
  };

  /** Several calls in turn, up to the first that did not get through. */
  const sendParts = async (parts: Waiting[][]): Promise<SendOutcome> => {
    let taken = false;
    for (const part of parts) {
      const outcome = await sendPart(part);
      if (outcome !== 'ok' && outcome !== 'none') return outcome;
      if (outcome === 'ok') taken = true;
    }
    return taken ? 'ok' : 'none';
  };

  const sendPending = async (): Promise<SendOutcome> => {
    if (Object.keys(pending.current).length === 0) return 'ok';
    if (outOfDate()) {
      const taken = await takeAgain();
      if (taken !== 'ok') return taken;
    }
    const waiting = Object.entries(pending.current).map(([itemId, value]) => ({ itemId, value, version: versions.current[itemId] ?? 0 }));
    const parts: Waiting[][] = [];
    for (let from = 0; from < waiting.length; from += ANSWERS_PER_SEND) parts.push(waiting.slice(from, from + ANSWERS_PER_SEND));
    const outcome = await sendParts(parts);
    if (refusedSince.current && (outcome === 'ok' || outcome === 'none')) {
      const taken = await takeAgain();
      if (taken === 'over' || taken === 'lost') return taken;
    }
    showRefused();
    if (live.current && Object.keys(pending.current).length === 0) {
      if (outcome === 'ok') setStatus('saved');
      else if (outcome === 'none') setStatus('idle');
    }
    return outcome;
  };

  const finishWith = (result: QuizResult) => {
    if (done.current) return;
    done.current = true;
    clearTimer(sendTimer);
    clearTimer(retryTimer);
    pending.current = {};
    writePending(id, {});
    track('quiz.finished', { reason: result.finish_reason, correct: result.correct, total: result.total });
    handlers.current.onResult(result);
  };

  const lose = () => {
    if (done.current) return;
    done.current = true;
    clearTimer(sendTimer);
    clearTimer(retryTimer);
    pending.current = {};
    writePending(id, {});
    handlers.current.onLost(RUN.lost);
  };

  /** The end: the waiting answers, then quiz_finish (MC012 — the server already closed it: its result). */
  const tryEnd = async () => {
    clearTimer(retryTimer);
    const current = endingRef.current;
    if (!current || done.current) return;
    if (live.current) setEnding({ ...current, state: 'sending' });
    type Outcome = { kind: 'result'; result: QuizResult } | { kind: 'lost' } | { kind: 'offline' | 'failing' } | { kind: 'skip' } | { kind: 'back' };
    const outcome = await enqueue(async (): Promise<Outcome> => {
      // A try that waited behind another one: the attempt may be over already, or the person went back to it.
      if (done.current || endingRef.current !== current) return { kind: 'skip' };
      const before = toldAtEnd.current;
      const sent = await sendPending();
      if (sent === 'lost') return { kind: 'lost' };
      if (sent === 'offline' || sent === 'failing') return { kind: sent };
      // «Завершить» with an answer refused just now, unseen: the pupil may still answer that question again.
      const news = Object.entries(refusals.current).some(([itemId, refusal]) => refusal === 'changed' && before[itemId] !== 'changed');
      if (current.reason === 'sent' && sent !== 'over' && news) return { kind: 'back' };
      try {
        return { kind: 'result', result: sent === 'over' ? await resultOf(id, token) : await finishQuiz(id, token) };
      } catch (error) {
        const code = codeOf(error);
        if (code === 'P0002') return { kind: 'lost' };
        if (code === 'MC012') {
          try {
            return { kind: 'result', result: await resultOf(id, token) };
          } catch (again) {
            failures.current += 1;
            return { kind: failureOf(again) };
          }
        }
        failures.current += 1;
        return { kind: failureOf(error) };
      }
    });
    if (outcome.kind === 'skip' || done.current || endingRef.current !== current) return;
    if (outcome.kind === 'result') finishWith(outcome.result);
    else if (outcome.kind === 'lost') lose();
    else if (outcome.kind === 'back') backToQuestions();
    else {
      if (live.current) setEnding({ ...current, state: outcome.kind === 'offline' ? 'offline' : 'failed' });
      clearTimer(retryTimer);
      retryTimer.current = window.setTimeout(() => void tryEnd(), retryDelay(failures.current));
    }
  };

  const end = (reason: Ending['reason'], count?: number) => {
    if (done.current || endingRef.current) return;
    clearTimer(sendTimer);
    const next: Ending = count === undefined ? { reason, state: 'sending' } : { reason, state: 'sending', count };
    endingRef.current = next;
    // An answer still waiting is told of anew if it is refused, the second answer to the same question too. Kept through
    // the tries after a lost network: what the first of them learnt is news until the pupil has seen it.
    toldAtEnd.current = Object.fromEntries(Object.entries(refusals.current).filter(([itemId]) => !(itemId in pending.current)));
    failures.current = 0;
    setEnding(next);
    void tryEnd();
  };

  const schedule = (ms: number) => {
    clearTimer(sendTimer);
    sendTimer.current = window.setTimeout(() => flush(), ms);
  };

  /** Sends what waits; on failure tries again later, MC012 ends the attempt. */
  const flush = () => {
    clearTimer(sendTimer);
    if (done.current || endingRef.current || Object.keys(pending.current).length === 0) return;
    void enqueue(async () => {
      if (done.current || endingRef.current || Object.keys(pending.current).length === 0) return;
      const outcome = await sendPending();
      if (done.current || endingRef.current || !live.current) return;
      if (outcome === 'ok' || outcome === 'none') {
        if (Object.keys(pending.current).length > 0) schedule(SEND_DELAY_MS);
      } else if (outcome === 'over') end('time');
      else if (outcome === 'lost') lose();
      else {
        setStatus(outcome === 'offline' ? 'offline' : 'failing');
        schedule(retryDelay(failures.current));
      }
    });
  };

  /** The pupil is back at the page: the questions first, if the author may have changed them. */
  const look = () => {
    if (done.current || endingRef.current || !outOfDate()) return;
    void enqueue(async () => {
      if (done.current || endingRef.current || !outOfDate()) return;
      const outcome = await takeAgain();
      if (done.current || endingRef.current || !live.current) return;
      showRefused();
      if (outcome === 'over') end('time');
      else if (outcome === 'lost') lose();
      else if (Object.keys(pending.current).length > 0) schedule(0);
    });
  };

  const backToQuestions = () => {
    clearTimer(retryTimer);
    endingRef.current = null;
    setEnding(null);
    if (Object.keys(pending.current).length > 0) schedule(0);
  };

  // Unsent answers of this device go at once; the network coming back or the tab being hidden sends what waits.
  useEffect(() => {
    live.current = true;
    if (Object.keys(start.refused).length > 0) keep();
    if (Object.keys(pending.current).length > 0) flush();
    const onOnline = () => {
      failures.current = 0;
      if (endingRef.current) void tryEnd();
      else {
        look();
        flush();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else look();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      live.current = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimer(sendTimer);
      clearTimer(retryTimer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The clock (the server's deadline, the device's time corrected by the difference); at 0:00 the attempt ends.
  useEffect(() => {
    if (!deadline) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  const left = secondsLeft(deadline, offset, now);
  // `ending` too: «Завершить» may give the questions back (an answer refused) when the time is already up.
  useEffect(() => {
    if (left === 0 && !ending) end('time');
  }, [left, ending]); // eslint-disable-line react-hooks/exhaustive-deps

  // The attempt's whole time (from its start to the deadline as the server has it now): the strip's length, and the
  // marks it is longer than.
  const span = deadline ? (Date.parse(deadline) - Date.parse(attempt.started_at)) / 1000 : Number.NaN;
  // Five minutes left, then one: said once each when the attempt crosses the mark (not for one already past it). An
  // attempt of five minutes or less has only the last minute: it does not start red (release 47.1).
  const stage = timeStage(left, Number.isFinite(span) ? Math.round(span) : null);
  const told = useRef(stage);
  const [lowNote, setLowNote] = useState('');
  useEffect(() => {
    if (stage <= told.current) return;
    told.current = stage;
    setLowNote(stage === 2 ? RUN.lowOne : RUN.lowFive);
  }, [stage]);

  const update = (itemId: string, value: QuizAnswer) => {
    if (done.current || endingRef.current) return;
    setAnswers((previous) => ({ ...previous, [itemId]: value }));
    pending.current = { ...pending.current, [itemId]: value };
    versions.current[itemId] = (versions.current[itemId] ?? 0) + 1;
    keep();
    if (resumed) setResumed(false);
    schedule(SEND_DELAY_MS);
  };

  const timeText = left !== null ? clockText(left) : null;
  // The strip: the share of the attempt's time still left.
  const share = left !== null && Number.isFinite(span) && span > 0 ? Math.min(1, Math.max(0, left / span)) : null;
  const statusText = status === 'saved' ? RUN.saved : status === 'offline' ? RUN.offline : status === 'failing' ? RUN.failing : '';

  return {
    id,
    items,
    answers,
    startAnswers: start.answers,
    update,
    status,
    statusText,
    refused,
    upToDate,
    canReload,
    ending,
    end,
    retryEnd: () => {
      failures.current = 0;
      void tryEnd();
    },
    backToQuestions,
    canGoBack: Boolean(ending) && ending?.state !== 'sending' && ending?.reason === 'sent' && (left === null || left > 0),
    left,
    timeText,
    stage,
    share,
    lowNote,
    resumed,
  };
}
