import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ changeItem: vi.fn() }));
vi.mock('../../api/itemRule', () => ({ changeItem: api.changeItem }));

import type { TestItem } from '../../types/container';
import { KeyFix } from './RoomParts';
import * as copy from './copy';
import { item } from './testkit/fixtures';

const NONE = { shown: 0, answered: 0, writing: 0, members: 0, chosen: 0 };
const SAVED = { status: 'saved', id: 'q-1', rev: 2, content_rev: 7, rev_changed: true, doubts_resolved: 0, ai_key: false, points: 1 };
const ONE = item({ id: 'q-1', file_no: '7', options: ['Гродно', 'Минск'], correct: [1] });
const said = () => (document.querySelector('.kr-box [role="status"]')?.textContent ?? '').replace(/\u00a0/g, ' ');

function fix(question: TestItem, more: { typed?: string; exam?: boolean } = {}) {
  const onFixed = vi.fn();
  render(<KeyFix item={question} typed={more.typed ?? null} group={false} exam={more.exam} onFixed={onFixed} onCancel={vi.fn()} />);
  return onFixed;
}

beforeEach(() => api.changeItem.mockReset().mockResolvedValue(SAVED));
afterEach(() => cleanup());

describe('«Ключ неверный?» of a question pupils have met in a test', () => {
  it('asks in the panel with the option pressed; after the yes it says the points were counted anew too', async () => {
    const onFixed = fix(ONE, { exam: false });
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 3 });
    fireEvent.click(screen.getByRole('button', { name: /Гродно/ }));
    await waitFor(() => expect(said()).toBe('На вопрос уже ответили 3 ученика. С новым верным ответом их баллы изменятся.'));
    expect(screen.getByRole('button', { name: /Гродно/ })).toHaveAttribute('aria-pressed', 'true');
    // seen by eye too: the waiting one is outlined, the green one is still the right answer
    expect(screen.getByRole('button', { name: /Гродно/ })).toHaveAttribute('data-state', 'picked');
    expect(screen.getByRole('button', { name: /Минск/ })).toHaveAttribute('data-state', 'file');
    expect(screen.queryByRole('button', { name: copy.CANCEL })).toBeNull();
    expect(onFixed).not.toHaveBeenCalled();
    api.changeItem.mockReset().mockResolvedValueOnce({ ...NONE, status: 'ask', what: 'key', answered: 3 }).mockResolvedValueOnce(SAVED);
    fireEvent.click(screen.getByRole('button', { name: 'Поменять и пересчитать' }));
    expect(await screen.findByText('Ключ изменён. Этот вопрос нужно выучить заново. Баллы пересчитаны.')).toBeInTheDocument();
    expect(onFixed).toHaveBeenCalledWith(expect.objectContaining({ correct: [0], rev: 2 }));
    expect(api.changeItem).toHaveBeenLastCalledWith('q-1', { correct: [0] }, { yes: true, seen: null });
  });

  it('«Вернуть прежний ответ», or a tap on the answer it has, leaves the panel open and the answer as it was', async () => {
    const onFixed = fix(ONE);
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', writing: 2 });
    for (const back of ['Вернуть прежний ответ', /Минск/]) {
      fireEvent.click(screen.getByRole('button', { name: /Гродно/ }));
      await waitFor(() => expect(said()).toBe('Сейчас экзамен пишут 2 участника. Их проверим по новому ответу.'));
      fireEvent.click(screen.getByRole('button', { name: back }));
      expect(document.querySelector('.kr-box')).toBeNull();
      expect(screen.getByRole('button', { name: /Минск/ })).toHaveAttribute('aria-pressed', 'true');
    }
    expect(screen.getByRole('button', { name: copy.CANCEL })).toBeInTheDocument();
    expect(onFixed).not.toHaveBeenCalled();
    expect(api.changeItem.mock.calls.every(([, , how]) => how.yes === false)).toBe(true);
  });

  it('several answers and a short one ask the same way', async () => {
    fix({ ...ONE, kind: 'multiple', options: ['Гродно', 'Минск', 'Брест'], correct: [1] });
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 1 });
    expect(document.querySelectorAll('.ct-opt[data-multi] .ct-box')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /Брест/ }));
    fireEvent.click(screen.getByRole('button', { name: copy.SAVE_KEY }));
    await waitFor(() => expect(said()).toBe('На вопрос уже ответил 1 участник. С новым верным ответом его баллы изменятся.'));
    expect(screen.queryByRole('button', { name: copy.SAVE_KEY })).toBeNull();
    cleanup();
    fix({ ...ONE, kind: 'short', options: [], correct: [], answers: ['Минск'] }, { typed: 'г. Минск' });
    fireEvent.click(screen.getByRole('button', { name: copy.ADD_YOUR_ANSWER }));
    await waitFor(() => expect(said()).toContain('На вопрос уже ответил 1 участник.'));
    expect(api.changeItem).toHaveBeenLastCalledWith('q-1', { answers: ['Минск', 'г. Минск'] }, { yes: false, seen: null });
  });

  it('another tab changed the options: theirs come with everything they have', async () => {
    const onFixed = fix({ ...ONE, content_rev: 3 } as TestItem);
    const theirs = { ...ONE, options: ['Минск', 'Гродно', 'Брест'], correct: [0], content_rev: 5 };
    api.changeItem.mockResolvedValue({ status: 'changed', row: theirs });
    fireEvent.click(screen.getByRole('button', { name: /Гродно/ }));
    await waitFor(() => expect(said()).toBe('Этот вопрос поменяли в другой вкладке.'));
    api.changeItem.mockResolvedValueOnce({ ...NONE, status: 'ask', what: 'key', answered: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Оставить моё' }));
    await waitFor(() => expect(said()).toContain('На вопрос уже ответил 1 участник.'));
    expect(api.changeItem).toHaveBeenLastCalledWith('q-1', { correct: [1] }, { yes: false, seen: 5 });
    api.changeItem.mockResolvedValueOnce({ status: 'changed', row: { ...theirs, options: ['Минск', 'Брест'], content_rev: 6 } });
    fireEvent.click(screen.getByRole('button', { name: 'Поменять и пересчитать' }));
    // their question has no such option now: only theirs can be taken
    await waitFor(() => expect(said()).toBe('Этот вопрос поменяли в другой вкладке.'));
    expect(screen.queryByRole('button', { name: 'Оставить моё' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Взять оттуда' }));
    expect(onFixed).toHaveBeenCalledWith(expect.objectContaining({ options: ['Минск', 'Брест'], content_rev: 6 }));
    expect(screen.getByRole('button', { name: /Брест/ })).toBeInTheDocument();
  });
});
