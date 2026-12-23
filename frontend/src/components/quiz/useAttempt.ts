import { useEffect, useRef, useState } from 'react';
import type { QuizAnswerInput, QuizAttempt, QuizAttemptItem, QuizResult } from '../../types/quiz';
import { finishQuiz, quizResult, sendAnswers } from '../../api/quizzes';
import { survivesReload } from '../../lib/quizzes/guestToken';
import { clockOffset, clockText, secondsLeft, timeStage } from '../../lib/quizzes/quizModel';
import { track } from '../../lib/telemetry';
import { isAnswered, type AnyAnswer } from '../containers/mockModel';
import { fromSaved, isKindAnswer, quizInput } from '../../lib/kinds/answer';
import { RUN } from './copyTake';

/**
 * The machinery of an attempt of «Контрольная», whatever draws it (QuizRun: one question at a time; QuizDocRun: the
 * studio's page, release 47.2). Each change goes to quiz_answer after half a second of quiet (the changes of that half
 * second in one call), a copy waits on the device under `quiz:<attempt_id>` until the server says it is saved, and a
 * failed send is tried again (sooner and sooner apart, at once when the network comes back). The server takes a call
 * whole or not at all, so one answer it cannot take (the author changed or deleted the question meanwhile) would hold
 * back all the others: the call is halved until that answer is alone, the rest are saved, and `refused` names it. A
 * server with 20261223120000_constructor_drafts saves the rest itself and names the answers it left out (`skipped`):
 * they go the same way, without the halving. The clock counts to the server's deadline_at, corrected by the difference
 * of the clocks; at 0:00 the waiting answers go and the attempt is finished. MC012 (the server closed the attempt) shows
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

function writePending(attemptId: string, pending: Record<string, QuizAnswer>): void {
  try {
    if (Object.keys(pending).length === 0) window.localStorage.removeItem(storeKey(attemptId));
    else window.localStorage.setItem(storeKey(attemptId), JSON.stringify(pending));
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
}

export function useAttempt(attempt: QuizAttempt, token: string | null, { onResult, onLost }: AttemptHandlers): AttemptRun {
  const id = attempt.attempt_id;
  const items = attempt.items;

  // The start: the server's answers, the unsent ones of this device over them.
  const [start] = useState(() => {
    const ids = new Set(items.map((item) => item.id));
    const answers: Record<string, QuizAnswer> = {};
    const kindOf = new Map(items.map((item) => [item.id, item.kind]));
    for (const answer of attempt.answers ?? []) if (ids.has(answer.item_id)) answers[answer.item_id] = fromServer(answer, kindOf.get(answer.item_id));
    const pending: Record<string, QuizAnswer> = {};
    for (const [itemId, value] of Object.entries(readPending(id))) {
      if (!ids.has(itemId)) continue;
      pending[itemId] = value;
      answers[itemId] = value;
    }
    const resumed = Date.parse(attempt.server_now) - Date.parse(attempt.started_at) > 15_000;
    return { answers, pending, offset: clockOffset(attempt.server_now, Date.now()), resumed };
  });
  const [canReload] = useState(() => token === null || survivesReload(token));
  const kinds = useRef(new Map(items.map((item) => [item.id, item.kind])));

  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>(start.answers);
  const [deadline, setDeadline] = useState<string | null>(attempt.deadline_at);
  const [offset, setOffset] = useState(start.offset);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [ending, setEnding] = useState<Ending | null>(null);
  const [resumed, setResumed] = useState(start.resumed);
  const [refused, setRefused] = useState<Readonly<Record<string, Refusal>>>({});

  // The sending machine: refs only, so the listeners registered once always see the current state.
  const pending = useRef<Record<string, QuizAnswer>>({ ...start.pending });
  const versions = useRef<Record<string, number>>({});
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const sendTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);
  const failures = useRef(0);
  const refusals = useRef<Readonly<Record<string, Refusal>>>({});
  const endingRef = useRef<Ending | null>(null);
  /** The refusals already told when the end was asked for: only those that came after it give the questions back. */
  const toldAtEnd = useRef<Readonly<Record<string, Refusal>>>({});
  const done = useRef(false);
  const live = useRef(true);
  const handlers = useRef({ onResult, onLost });
  handlers.current = { onResult, onLost };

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
  const markRefused = (next: Readonly<Record<string, Refusal>>) => {
    refusals.current = next;
    if (live.current) setRefused(next);
  };

  /** One call; one answer the server cannot take is found by halves, and the others are saved without it. */
  const sendPart = async (part: Waiting[]): Promise<SendOutcome> => {
    try {
      const saved = await sendAnswers(
        id,
        part.map(({ itemId, value }) => toInput(itemId, value, kinds.current.get(itemId) ?? 'single')),
        token,
      );
      part.forEach(settle);
      writePending(id, pending.current);
      failures.current = 0;
      const sent = new Set(part.map(({ itemId }) => itemId));
      const skipped = (saved.skipped ?? []).filter((answer) => sent.has(answer.item_id));
      const still = Object.entries(refusals.current).filter(([itemId]) => !sent.has(itemId));
      if (skipped.length > 0 || still.length < Object.keys(refusals.current).length) {
        markRefused(Object.fromEntries([...still, ...skipped.map(({ item_id, why }) => [item_id, why === 'gone' ? 'gone' : 'changed'] as const)]));
      }
      // Each answer brings the server's deadline now (the author may have moved the closing) and its clock.
      if (live.current) {
        if (saved.deadline_at === null || (typeof saved.deadline_at === 'string' && saved.deadline_at)) setDeadline(saved.deadline_at);
        if (typeof saved.server_now === 'string' && saved.server_now) {
          const at = Date.now();
          setOffset(clockOffset(saved.server_now, at));
          setNow(at);
        }
      }
      return skipped.length < part.length ? 'ok' : 'none';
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
        writePending(id, pending.current);
        markRefused({ ...refusals.current, [part[0].itemId]: detail === 'item' ? 'gone' : 'changed' });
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
    const waiting = Object.entries(pending.current).map(([itemId, value]) => ({ itemId, value, version: versions.current[itemId] ?? 0 }));
    if (waiting.length === 0) return 'ok';
    const parts: Waiting[][] = [];
    for (let from = 0; from < waiting.length; from += ANSWERS_PER_SEND) parts.push(waiting.slice(from, from + ANSWERS_PER_SEND));
    const outcome = await sendParts(parts);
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

  const backToQuestions = () => {
    clearTimer(retryTimer);
    endingRef.current = null;
    setEnding(null);
    if (Object.keys(pending.current).length > 0) schedule(0);
  };

  // Unsent answers of this device go at once; the network coming back or the tab being hidden sends what waits.
  useEffect(() => {
    live.current = true;
    if (Object.keys(pending.current).length > 0) flush();
    const onOnline = () => {
      failures.current = 0;
      if (endingRef.current) void tryEnd();
      else flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      live.current = false;
      window.removeEventListener('online', onOnline);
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
    writePending(id, pending.current);
    if (resumed) setResumed(false);
    schedule(SEND_DELAY_MS);
  };

  const timeText = left !== null ? clockText(left) : null;
  // The strip: the share of the attempt's time still left.
  const share = left !== null && Number.isFinite(span) && span > 0 ? Math.min(1, Math.max(0, left / span)) : null;
  const statusText = status === 'saved' ? RUN.saved : status === 'offline' ? RUN.offline : status === 'failing' ? RUN.failing : '';

  return {
    id,
    answers,
    startAnswers: start.answers,
    update,
    status,
    statusText,
    refused,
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
