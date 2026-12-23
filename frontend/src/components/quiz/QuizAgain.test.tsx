import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizAnswerInput, QuizAttempt, QuizAttemptItem, QuizResult } from '../../types/quiz';

/**
 * A pupil who comes back to a test after an hour. The server holds the options in their places only while the
 * test is being written; by now the author may have moved them, and the page would send the place of another one. The
 * server here keeps what quiz_start and quiz_answer keep: the questions as they are now, and the saved answers.
 */
const api = vi.hoisted(() => ({ sendAnswers: vi.fn(), finishQuiz: vi.fn(), quizResult: vi.fn() }));
vi.mock('../../api/quizzes', () => ({ sendAnswers: api.sendAnswers, finishQuiz: api.finishQuiz, quizResult: api.quizResult }));
vi.mock('../../lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn(), storage: { from: vi.fn() } } }));

import QuizRun, { RETRY_MS, SEND_DELAY_MS, storeKey } from './QuizRun';
import { RUN } from './copyTake';
import { SILENCE_MS } from './useAttempt';
import { ContainerApiError } from '../../api/containers';

const START = Date.parse('2026-12-23T10:00:00.000Z');
const MINUTE = 60_000;
const question = (n: number, options: string[]): QuizAttemptItem => ({ id: `i${n}`, kind: 'single', stem: `Вопрос номер ${n}`, options, code: false, keep_order: true, images: null });
const CITY = question(1, ['Гродно', 'Минск', 'Брест']);

let items: QuizAttemptItem[];
let kept: Map<string, number[]>;
let network: boolean;
let deadline: string | null;
const again = vi.fn<() => Promise<QuizAttempt>>();
const onResult = vi.fn();
const onLost = vi.fn();
const RESULT = { attempt_id: 'att-a', finish_reason: 'sent', correct: 1, total: 3, items: [] } as unknown as QuizResult;

const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const note = () => plain(screen.queryByRole('alert')?.querySelector('p')?.textContent);
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const options = () => [...document.querySelectorAll('.ct-opts .ct-opt .ct-opt-t')].map((option) => option.textContent);
const chosen = () => [...document.querySelectorAll('.ct-opts .ct-opt')].flatMap((option) => (option.getAttribute('data-state') === 'picked' ? [option.querySelector('.ct-opt-t')?.textContent] : []));
const pick = (words: string) => fireEvent.click(screen.getByText(words));
const comeBack = async () => {
  fireEvent.focus(window);
  await advance(0);
};
const now = (): QuizAttempt => ({
  attempt_id: 'att-a', n: 1, quiz_title: 'Контрольная', server_now: new Date().toISOString(), started_at: new Date(START).toISOString(), deadline_at: deadline,
  allow_back: true, shuffle_options: false, items, answers: [...kept].filter(([id]) => items.some((item) => item.id === id)).map(([item_id, at]) => ({ item_id, chosen: at, text: null })),
});
const open = (over: Partial<QuizAttempt> = {}, more: { again?: typeof again | undefined } = { again }) =>
  render(<QuizRun attempt={{ ...now(), ...over }} token={null} onResult={onResult} onLost={onLost} {...more} />);
const offline = () => new ContainerApiError('network', 'Нет сети', { status: 0 });

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  window.localStorage.clear();
  window.sessionStorage.clear();
  items = [CITY, question(2, ['Да', 'Нет']), question(3, ['Да', 'Нет'])];
  kept = new Map();
  network = true;
  deadline = null;
  onResult.mockReset();
  onLost.mockReset();
  again.mockReset().mockImplementation(async () => {
    if (!network) throw offline();
    return now();
  });
  api.quizResult.mockReset().mockImplementation(async () => {
    if (!network) throw offline();
    throw new ContainerApiError('22023', 'attempt not finished', { status: 400, detail: 'unfinished' });
  });
  api.finishQuiz.mockReset().mockResolvedValue(RESULT);
  api.sendAnswers.mockReset().mockImplementation(async (_: string, answers: QuizAnswerInput[]) => {
    if (!network) throw offline();
    const fits = (answer: QuizAnswerInput) => (answer.chosen ?? []).every((at) => at < (items.find((item) => item.id === answer.item_id)?.options.length ?? 0));
    const skipped = answers.filter((answer) => !fits(answer)).map(({ item_id }) => ({ item_id, why: items.some((item) => item.id === item_id) ? 'changed' : 'gone' }));
    for (const answer of answers.filter(fits)) kept.set(answer.item_id, answer.chosen ?? []);
    return { saved: answers.length - skipped.length, server_now: new Date().toISOString(), deadline_at: deadline, ...(skipped.length ? { skipped } : {}) };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('an hour without an answer', () => {
  it('back at the page: the questions are taken again before anything is pressed', async () => {
    open();
    pick('Брест');
    await advance(SEND_DELAY_MS);
    await advance(SILENCE_MS);
    // the author has moved the options, and the saved answer went with its words on the server
    items = [{ ...CITY, options: ['Брест', 'Гродно', 'Минск'] }, ...items.slice(1)];
    kept.set('i1', [0]);
    await comeBack();
    expect(options()).toEqual(['Брест', 'Гродно', 'Минск']);
    expect(chosen()).toEqual(['Брест']);
    expect(screen.queryByRole('alert')).toBeNull();
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([2]);
  });

  it('pressed on the page that stood open all along: the words that were pressed are saved, not their old place', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    items = [{ ...CITY, options: ['Минск', 'Гродно', 'Брест'] }, ...items.slice(1)];
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([0]);
    expect(options()).toEqual(['Минск', 'Гродно', 'Брест']);
    expect(chosen()).toEqual(['Минск']);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('the option pressed is gone: nothing else is saved for it, and the pupil is asked', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    items = [{ ...CITY, options: ['Гродно', 'Брест'] }, ...items.slice(1)];
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(kept.size).toBe(0);
    expect(note()).toBe('Учитель поправил этот вопрос. Ответьте на него ещё раз.');
    expect(screen.queryByRole('button', { name: RUN.refresh })).toBeNull();
    expect(options()).toEqual(['Гродно', 'Брест']);
    expect(chosen()).toEqual([]);
    pick('Брест');
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([1]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('no network: the answer waits on the device and is not sent into questions nobody has read', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    network = false;
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(plain(document.querySelector('.qt-saved')?.textContent)).toBe(RUN.offline);
    expect(chosen()).toEqual(['Минск']);
    expect(api.sendAnswers).not.toHaveBeenCalled();
    items = [{ ...CITY, options: ['Минск', 'Гродно', 'Брест'] }, ...items.slice(1)];
    network = true;
    await advance(RETRY_MS[0]);
    expect(kept.get('i1')).toEqual([0]);
  });

  it('a question deleted meanwhile stays in its place, so the numbers and the page do', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: RUN.next }));
    await advance(SILENCE_MS + MINUTE);
    items = [CITY, items[2]];
    await comeBack();
    expect(plain(document.querySelector('.ct-rb-where')?.textContent)).toContain('2 из 3');
    expect(note()).toBe('Вопрос 2 учитель удалил. На результат он не влияет.');
    pick('Нет');
    await advance(SEND_DELAY_MS);
    expect(note()).toBe('Вопрос 2 учитель удалил. На результат он не влияет.');
  });

  it('a deadline does not mean a time limit: a link that closes tomorrow is read again too', async () => {
    deadline = new Date(START + 24 * SILENCE_MS).toISOString();
    open();
    await advance(SILENCE_MS + MINUTE);
    items = [{ ...CITY, options: ['Минск', 'Гродно', 'Брест'] }, ...items.slice(1)];
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([0]);
  });

  it('the attempt is over (closed by the author): its result, and no new attempt is begun', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    api.quizResult.mockReset().mockResolvedValue(RESULT);
    await comeBack();
    expect(again).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });

  it('the attempt was reset: back to the start with the words', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    api.quizResult.mockReset().mockRejectedValue(new ContainerApiError('P0002', 'attempt not found', { status: 404 }));
    await comeBack();
    expect(onLost).toHaveBeenCalledWith(RUN.lost);
  });

  it('the server gives the questions to guests no more: the pupil goes on with those on the screen', async () => {
    open();
    await advance(SILENCE_MS + MINUTE);
    again.mockReset().mockRejectedValue(new ContainerApiError('MC017', 'sign in', { status: 400, detail: 'guests' }));
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([1]);
  });
});

describe('when the questions are not taken again', () => {
  it('while answers go, however long the test is', async () => {
    open();
    for (let round = 0; round < 4; round += 1) {
      await advance(SILENCE_MS - MINUTE);
      await comeBack();
      pick(round % 2 ? 'Минск' : 'Брест');
      await advance(SEND_DELAY_MS);
    }
    expect(again).not.toHaveBeenCalled();
    expect(kept.get('i1')).toEqual([1]);
  });

  it('in the last seconds: quiz_start could come after the deadline and begin a new attempt', async () => {
    deadline = new Date(START + SILENCE_MS + 2 * MINUTE).toISOString();
    open();
    await advance(SILENCE_MS + 2 * MINUTE - 10_000);
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(again).not.toHaveBeenCalled();
    expect(kept.get('i1')).toEqual([1]);
  });

  it('just after they were read: an attempt gone on with after a day', async () => {
    open({ started_at: new Date(START - 24 * SILENCE_MS).toISOString() });
    pick('Минск');
    await advance(SEND_DELAY_MS);
    expect(again).not.toHaveBeenCalled();
    expect(kept.get('i1')).toEqual([1]);
  });
});

describe('an answer the server did not take', () => {
  it('its question is read at once and named by its number; no reload is asked for', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: RUN.next }));
    items = [items[0], question(2, ['Да']), items[2]];
    pick('Нет');
    fireEvent.click(screen.getByRole('button', { name: RUN.next }));
    await advance(SEND_DELAY_MS);
    expect(note()).toBe('Учитель поправил вопрос 2. Ответьте на него ещё раз.');
    expect(screen.queryByRole('button', { name: RUN.refresh })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: RUN.back }));
    expect(note()).toBe('Учитель поправил этот вопрос. Ответьте на него ещё раз.');
    expect(options()).toEqual(['Да']);
    expect(chosen()).toEqual([]);
  });

  it('on the studio’s page too: the words are about the question on the screen', async () => {
    const theme = { accent: 'blue', background: { kind: 'plain' }, font: 'onest', radius: 'soft', density: 'airy', answers: 'list', buttons: 'pill' };
    const blocks = items.map((item, at) => ({ type: 'question', id: `quest000000${at}`, item_id: item.id, points: 1, required: false }));
    open({ design: { title: 'Контрольная', theme, layout: 'one_by_one', blocks, results: { bands: [], cta: null } } as unknown as QuizAttempt['design'] });
    items = [{ ...CITY, options: ['Гродно', 'Брест'] }, ...items.slice(1)];
    fireEvent.click(screen.getByRole('radio', { name: /Брест/ }));
    await advance(SEND_DELAY_MS);
    expect(note()).toBe('Учитель поправил этот вопрос. Ответьте на него ещё раз.');
    expect(screen.getAllByRole('radio').map((option) => option.querySelector('.dv-opt-t')?.textContent)).toEqual(['Гродно', 'Брест']);
    fireEvent.click(screen.getByRole('radio', { name: /Брест/ }));
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual([1]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('«Завершить» gives the questions back with the words, once', async () => {
    open();
    items = [{ ...CITY, options: ['Гродно'] }, ...items.slice(1)];
    pick('Минск');
    const finish = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Все вопросы' }));
      fireEvent.click(screen.getByRole('button', { name: /^Вопрос 3/ }));
      fireEvent.click(screen.getAllByRole('button', { name: RUN.finish })[0]);
      fireEvent.click(within(screen.getByRole('dialog', { name: RUN.finishTitle })).getByRole('button', { name: RUN.finish }));
      await advance(0);
    };
    await finish();
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(note()).toBe('Учитель поправил вопрос 1. Ответьте на него ещё раз.');
    await finish();
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });

  it('only forward and already behind: it is said, and nothing is asked', async () => {
    open({ allow_back: false });
    items = [{ ...CITY, options: ['Гродно'] }, ...items.slice(1)];
    pick('Минск');
    fireEvent.click(screen.getByRole('button', { name: RUN.next }));
    await advance(SEND_DELAY_MS);
    expect(note()).toBe('Ответ на вопрос 1 не принят: учитель поправил этот вопрос.');
  });
});

describe('answers that waited on the device through a reload', () => {
  it('go with their words into the questions as they are now, or are asked for again', async () => {
    const first = open();
    network = false;
    pick('Брест');
    fireEvent.click(screen.getByRole('button', { name: RUN.next }));
    pick('Нет');
    await advance(SEND_DELAY_MS);
    first.unmount();
    await advance(2 * SILENCE_MS);
    network = true;
    items = [{ ...CITY, options: ['Брест', 'Гродно', 'Минск'] }, question(2, ['Да', 'Не знаю', 'Возможно']), items[2]];
    open();
    await advance(0);
    expect(kept.get('i1')).toEqual([0]);
    expect(kept.has('i2')).toBe(false);
    expect(note()).toBe('Учитель поправил этот вопрос. Ответьте на него ещё раз.');
    expect(window.localStorage.getItem(storeKey('att-a'))).toBeNull();
    expect(Object.keys({ ...window.localStorage }).filter((key) => key.startsWith('quiz-asked'))).toEqual([]);
  });
});
