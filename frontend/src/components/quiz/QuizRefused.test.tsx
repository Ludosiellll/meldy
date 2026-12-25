import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizAnswerInput, QuizAttempt, QuizAttemptItem, QuizResult } from '../../types/quiz';
import type { DocDesign } from '../../types/testDoc';

/**
 * The author changes or deletes a question while the test is being taken. quiz_answer takes a call whole or not at all,
 * so before release 61.5 that one answer held back every other answer of the pupil, in silence, and «Завершить» threw
 * them all away. The server here keeps quiz_answer's rules: one bad answer refuses the call it is in.
 */

const api = vi.hoisted(() => ({ sendAnswers: vi.fn(), finishQuiz: vi.fn(), quizResult: vi.fn() }));
vi.mock('../../api/quizzes', () => ({ sendAnswers: api.sendAnswers, finishQuiz: api.finishQuiz, quizResult: api.quizResult }));
vi.mock('../../lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn(), storage: { from: vi.fn() } } }));

import QuizRun, { RETRY_MS, SEND_DELAY_MS, storeKey } from './QuizRun';
import { RUN } from './copyTake';
import { ANSWERS_PER_SEND } from './useAttempt';
import { ContainerApiError } from '../../api/containers';
import { ensureGuestToken } from '../../lib/quizzes/guestToken';

const NB = String.fromCharCode(0xa0);
const plain = (text: string | null | undefined) => (text ?? '').split(NB).join(' ');
const SERVER_NOW = '2026-12-23T10:00:00.000Z';

const choice = (n: number): QuizAttemptItem => ({ id: `i${n}`, kind: 'single', stem: `Вопрос номер ${n}`, options: ['Да', 'Нет', 'Не знаю'], code: false, keep_order: true, images: null });
const ITEMS = [1, 2, 3, 4, 5].map(choice);

function attempt(over: Partial<QuizAttempt> = {}): QuizAttempt {
  return { attempt_id: 'att-r', n: 1, quiz_title: 'Контрольная', server_now: SERVER_NOW, started_at: SERVER_NOW, deadline_at: null, allow_back: true, shuffle_options: false, items: ITEMS, answers: [], ...over };
}
const RESULT = { attempt_id: 'att-r', finish_reason: 'sent', correct: 1, total: 5, items: [] } as unknown as QuizResult;

/** What the server keeps: by question; and what it finds wrong with an answer to a question. */
let kept: Map<string, QuizAnswerInput>;
let bad: Map<string, 'item' | 'chosen' | 'text' | 'texts'>;
let deadline: string | null;

const onResult = vi.fn();
const stored = () => JSON.parse(window.localStorage.getItem(storeKey('att-r')) ?? '{}') as Record<string, unknown>;
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const note = () => screen.queryByRole('alert');
const saved = () => plain(document.querySelector('.qt-saved')?.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pick = (option: number) => fireEvent.click(document.querySelectorAll('.ct-opts .ct-opt')[option]);
const renderRun = (value = attempt(), token: string | null = null) => render(<QuizRun attempt={value} token={token} onResult={onResult} onLost={vi.fn()} />);
type Send = (id: string, answers: QuizAnswerInput[]) => Promise<unknown>;
/** The answers of an attempt that waited on this device (a phone without a network), as they go after a reload. */
const waiting = (ids: string[]) => window.localStorage.setItem(storeKey('att-r'), JSON.stringify(Object.fromEntries(ids.map((id) => [id, [0]]))));

const finish = async () => {
  press(RUN.finish);
  fireEvent.click(within(screen.getByRole('dialog', { name: RUN.finishTitle })).getByRole('button', { name: RUN.finish }));
  await advance(0);
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(SERVER_NOW) });
  window.localStorage.clear();
  window.sessionStorage.clear();
  kept = new Map();
  bad = new Map();
  deadline = null;
  onResult.mockReset();
  api.sendAnswers.mockReset().mockImplementation(async (_id: string, answers: QuizAnswerInput[]) => {
    if (answers.length < 1 || answers.length > 200) throw new ContainerApiError('22023', 'invalid answers', { status: 400, detail: 'answers' });
    const wrong = answers.find((answer) => bad.has(answer.item_id));
    if (wrong) throw new ContainerApiError('22023', 'invalid answers', { status: 400, detail: bad.get(wrong.item_id) });
    for (const answer of answers) kept.set(answer.item_id, answer);
    return { saved: answers.length, server_now: new Date().toISOString(), deadline_at: deadline };
  });
  api.finishQuiz.mockReset().mockResolvedValue(RESULT);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('one answer the server does not take', () => {
  it('the other answers are saved, and the pupil reads which one was not and what to do', async () => {
    bad.set('i3', 'chosen');
    waiting(['i1', 'i2', 'i3', 'i4', 'i5']);
    renderRun();
    await advance(0);
    expect([...kept.keys()].sort()).toEqual(['i1', 'i2', 'i4', 'i5']);
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 3 не принят: учитель поправил этот вопрос. Обновите страницу и ответьте на него ещё раз.');
    expect(stored()).toEqual({});
    expect(saved()).toBe(RUN.saved);
    // It is not sent again and again.
    const calls = api.sendAnswers.mock.calls.length;
    await advance(RETRY_MS[4] * 2);
    expect(api.sendAnswers).toHaveBeenCalledTimes(calls);
  });

  it('two of them, one deleted: each is named; «Понятно» puts the words away', async () => {
    bad.set('i2', 'item');
    bad.set('i5', 'chosen');
    waiting(['i1', 'i2', 'i3', 'i4', 'i5']);
    renderRun();
    await advance(0);
    expect([...kept.keys()].sort()).toEqual(['i1', 'i3', 'i4']);
    expect(plain(note()?.textContent)).toContain('Вопрос 2 учитель удалил. На результат он не влияет.');
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 5 не принят');
    press(RUN.refusedSeen);
    expect(note()).toBeNull();
  });

  it('alone in its call: never «Сохранено»; a new answer the server takes clears the words', async () => {
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await advance(SEND_DELAY_MS);
    expect(kept.size).toBe(0);
    expect(saved()).toBe('');
    expect(note()).not.toBeNull();
    bad.clear();
    pick(1);
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual({ item_id: 'i1', chosen: [1] });
    expect(note()).toBeNull();
    expect(saved()).toBe(RUN.saved);
  });

  it('changed while it was being refused: the new answer goes, not lost with the old one', async () => {
    let refuse: () => void = () => undefined;
    api.sendAnswers.mockImplementationOnce(() => new Promise((_, reject) => (refuse = () => reject(new ContainerApiError('22023', 'invalid answers', { status: 400, detail: 'chosen' })))));
    renderRun();
    pick(2);
    await advance(SEND_DELAY_MS);
    pick(0);
    await act(async () => {
      refuse();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(stored()).toEqual({ i1: [0] });
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual({ item_id: 'i1', chosen: [0] });
    expect(note()).toBeNull();
  });

  it('the network gone half-way: what was not sent still waits, and goes later', async () => {
    bad.set('i1', 'chosen');
    waiting(['i1', 'i2', 'i3', 'i4', 'i5']);
    const server = api.sendAnswers.getMockImplementation() as Send;
    let calls = 0;
    api.sendAnswers.mockImplementation(async (id: string, answers: QuizAnswerInput[]) => {
      calls += 1;
      if (calls > 1 && calls < 4) throw new ContainerApiError('network', 'Нет сети', { status: 0 });
      return server(id, answers);
    });
    renderRun();
    await advance(0);
    expect(Object.keys(stored())).toHaveLength(5);
    expect(saved()).toBe(RUN.offline);
    await advance(RETRY_MS[0]);
    await advance(RETRY_MS[1]);
    await advance(RETRY_MS[2]);
    expect([...kept.keys()].sort()).toEqual(['i2', 'i3', 'i4', 'i5']);
    expect(stored()).toEqual({});
  });

  it('a refusal of the call itself is tried again as before: nothing is dropped', async () => {
    api.sendAnswers.mockRejectedValueOnce(new ContainerApiError('22023', 'invalid answers', { status: 400, detail: 'answers' }));
    renderRun();
    pick(0);
    await advance(SEND_DELAY_MS);
    expect(saved()).toBe(RUN.failing);
    expect(stored()).toEqual({ i1: [0] });
    await advance(RETRY_MS[0]);
    expect(kept.has('i1')).toBe(true);
  });

  it('more answers waiting than a call takes: they go in several', async () => {
    const many = Array.from({ length: ANSWERS_PER_SEND + 30 }, (_, at) => choice(at + 1));
    bad.set('i70', 'item');
    waiting(many.map((item) => item.id));
    renderRun(attempt({ items: many }));
    await advance(0);
    expect(kept.size).toBe(many.length - 1);
    // One bad answer among two hundred is found in a few calls, not one by one.
    expect(api.sendAnswers.mock.calls.length).toBeLessThan(24);
  });
});

describe('«Завершить» with an answer the server does not take', () => {
  it('the pupil is given the questions back once, with the words; the second «Завершить» finishes', async () => {
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await finish();
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 1 не принят');
    press(RUN.finish);
    // …and it is counted among the questions without an answer.
    expect(plain(screen.getByRole('dialog', { name: RUN.finishTitle }).textContent)).toContain('Нет ответа на вопросы 1, 2, 3, 4, 5.');
    fireEvent.click(within(screen.getByRole('dialog', { name: RUN.finishTitle })).getByRole('button', { name: RUN.finish }));
    await advance(0);
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });

  it('the refusal on its way while «Завершить» is pressed: the pupil is told before the end', async () => {
    const server = api.sendAnswers.getMockImplementation() as Send;
    api.sendAnswers.mockImplementation(async (id: string, answers: QuizAnswerInput[]) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return server(id, answers);
    });
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await advance(SEND_DELAY_MS);
    await finish();
    await advance(5000);
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 1 не принят');
  });

  it('the refusal, then no network for the other half: the try after it tells the pupil, and ends nothing', async () => {
    const server = api.sendAnswers.getMockImplementation() as Send;
    let calls = 0;
    api.sendAnswers.mockImplementation(async (id: string, answers: QuizAnswerInput[]) => {
      calls += 1;
      if (calls === 3) throw new ContainerApiError('network', 'Нет сети', { status: 0 });
      return server(id, answers);
    });
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    press(RUN.next);
    pick(1);
    await finish();
    expect(screen.getByText(RUN.endOffline)).toBeInTheDocument();
    await advance(RETRY_MS[0]);
    expect([...kept.keys()]).toEqual(['i2']);
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 1 не принят');
  });

  it('answered again and refused again: told again, not ended in silence', async () => {
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await finish();
    press(RUN.refusedSeen);
    pick(0);
    await finish();
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 1 не принят');
    await finish();
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });

  it('a deleted question holds nothing up: there is nothing to answer again', async () => {
    bad.set('i1', 'item');
    renderRun();
    pick(2);
    await finish();
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });

  it('the time is up: the answers that can be taken are, and the attempt ends', async () => {
    bad.set('i1', 'chosen');
    waiting(['i1', 'i2', 'i3']);
    api.sendAnswers.mockRejectedValueOnce(new ContainerApiError('network', 'Нет сети', { status: 0 }));
    deadline = '2026-12-23T10:00:01.000Z';
    renderRun(attempt({ deadline_at: deadline }));
    await advance(1000);
    await advance(0);
    expect([...kept.keys()].sort()).toEqual(['i2', 'i3']);
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });
});

describe('the server that names the answers it left out (20261223120000: skipped)', () => {
  const why = { item: 'gone', chosen: 'changed', text: 'changed', texts: 'changed' } as const;
  beforeEach(() => {
    api.sendAnswers.mockImplementation(async (_id: string, answers: QuizAnswerInput[]) => {
      const skipped = answers.filter((answer) => bad.has(answer.item_id));
      const taken = answers.filter((answer) => !bad.has(answer.item_id));
      for (const answer of taken) kept.set(answer.item_id, answer);
      return {
        saved: taken.length,
        server_now: new Date().toISOString(),
        deadline_at: null,
        ...(skipped.length > 0 ? { skipped: skipped.map(({ item_id }) => ({ item_id, why: why[bad.get(item_id) as keyof typeof why] })) } : {}),
      };
    });
  });

  it('one call: they wait no more, the others are saved, the pupil reads the same words', async () => {
    bad.set('i2', 'item');
    bad.set('i5', 'chosen');
    waiting(['i1', 'i2', 'i3', 'i4', 'i5']);
    renderRun();
    await advance(0);
    expect([...kept.keys()].sort()).toEqual(['i1', 'i3', 'i4']);
    expect(plain(note()?.textContent)).toContain('Вопрос 2 учитель удалил. На результат он не влияет.');
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 5 не принят: учитель поправил этот вопрос. Обновите страницу и ответьте на него ещё раз.');
    expect(stored()).toEqual({});
    expect(saved()).toBe(RUN.saved);
    await advance(RETRY_MS[4] * 2);
    expect(api.sendAnswers).toHaveBeenCalledTimes(1);
  });

  it('alone in its call: never «Сохранено»; a new answer the server takes clears the words', async () => {
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await advance(SEND_DELAY_MS);
    expect(saved()).toBe('');
    expect(note()).not.toBeNull();
    bad.clear();
    pick(1);
    await advance(SEND_DELAY_MS);
    expect(kept.get('i1')).toEqual({ item_id: 'i1', chosen: [1] });
    expect(note()).toBeNull();
    expect(saved()).toBe(RUN.saved);
  });

  it('«Завершить»: the pupil is told once, then it ends', async () => {
    bad.set('i1', 'chosen');
    renderRun();
    pick(2);
    await finish();
    expect(api.finishQuiz).not.toHaveBeenCalled();
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 1 не принят');
    await finish();
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });
});

describe('a character the database does not take', () => {
  it('half of an emoji at the end of a long answer: the answer goes without it, and «Завершить» ends the attempt', async () => {
    api.sendAnswers.mockImplementation(async (_id: string, answers: QuizAnswerInput[]) => {
      // PostgreSQL reads the call as jsonb: '"а\\ud83d"' and '"\\u0000"' are refused whole (22P02, 22P05), and api/containers.ts says 22023.
      const text = JSON.stringify(answers);
      if (/\\ud[89a-f]|\\u0000/.test(text)) throw new ContainerApiError('22023', 'invalid input syntax for type json', { status: 400, detail: 'Unicode low surrogate must follow a high surrogate.' });
      for (const answer of answers) kept.set(answer.item_id, answer);
      return { saved: answers.length, server_now: new Date().toISOString(), deadline_at: null };
    });
    const items: QuizAttemptItem[] = [{ ...choice(1), kind: 'short', options: [] }, choice(2), { ...choice(3), kind: 'essay', options: [] }, { ...choice(4), kind: 'cloze', stem: 'Медь — это ___', options: [] }];
    // Answers kept on this device by the page of before the fix, and texts pasted from a file.
    window.localStorage.setItem(storeKey('att-r'), JSON.stringify({ i3: 'Реформы\u0000 начались', i4: ['металл\ud83d'] }));
    renderRun(attempt({ items }));
    await advance(0);
    expect(kept.get('i3')).toEqual({ item_id: 'i3', text: 'Реформы начались' });
    expect(kept.get('i4')).toEqual({ item_id: 'i4', texts: ['металл'] });
    const field = () => document.querySelector<HTMLInputElement>('.ct-study input[type="text"]') as HTMLInputElement;
    fireEvent.change(field(), { target: { value: `${'а'.repeat(199)}😀 и ещё` } });
    expect(field().value).toBe(`${'а'.repeat(199)}😀`);
    await finish();
    expect(kept.get('i1')).toEqual({ item_id: 'i1', text: `${'а'.repeat(199)}😀` });
    expect(onResult).toHaveBeenCalledWith(RESULT);
  });
});

describe('the words where the question is', () => {
  it('a guest whose browser keeps nothing: a new page would lose the attempt, so none is offered', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const token = ensureGuestToken('abcdefghjkmn');
    bad.set('i1', 'chosen');
    renderRun(attempt(), token);
    pick(2);
    await advance(SEND_DELAY_MS);
    vi.restoreAllMocks();
    expect(plain(note()?.querySelector('p')?.textContent)).toBe('Ответ на вопрос 1 не принят: учитель поправил этот вопрос.');
    expect(screen.queryByRole('button', { name: RUN.refresh })).toBeNull();
    expect(screen.getByRole('button', { name: RUN.refusedSeen })).toBeInTheDocument();
  });

  it('only forward, the question already left: no «ответьте ещё раз», there is no way back to it', async () => {
    bad.set('i1', 'chosen');
    renderRun(attempt({ allow_back: false }));
    pick(2);
    press(RUN.next);
    await advance(SEND_DELAY_MS);
    expect(plain(note()?.querySelector('p')?.textContent)).toBe('Ответ на вопрос 1 не принят: учитель поправил этот вопрос.');
    expect(screen.queryByRole('button', { name: RUN.refresh })).toBeNull();
  });

  it('a quiz «как в студии» says it too, with the page’s own numbers', async () => {
    bad.set('i2', 'chosen');
    waiting(['i1', 'i2']);
    const design: DocDesign = {
      title: 'Тест',
      theme: { accent: 'blue', background: { kind: 'plain' }, font: 'onest', radius: 'soft', density: 'airy', answers: 'list', buttons: 'pill' },
      layout: 'one_page',
      blocks: ['i3', 'i2', 'i1'].map((itemId, at) => ({ type: 'question', id: `quest000000${at + 1}`, item_id: itemId, points: 1, required: false })),
      results: { bands: [], cta: null },
    };
    renderRun(attempt({ design, items: ITEMS.slice(0, 3) }));
    await advance(0);
    expect([...kept.keys()]).toEqual(['i1']);
    expect(plain(note()?.textContent)).toContain('Ответ на вопрос 2 не принят');
    expect(plain(document.querySelector('.ct-rb-long')?.textContent)).toBe('Отвечено 1 из 3');
  });
});
