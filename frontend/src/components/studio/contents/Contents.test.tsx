import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sheetSize, type SheetData } from '../../../types/sheet';
import { createPlace } from '../frame/place';
import { typed } from '../../../lib/studio/sheetModel';
import { example, EXAMPLES, question } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import Contents from './Contents';
import { ROWS_DRAWN } from './rows';

const WIDE = sheetSize(1366);
const NARROW = sheetSize(1024);
const PHONE = sheetSize(390);
const ready = (count: number) => example('Зачёт', Array.from({ length: count }, (_, at) => question('single', `Вопрос про ${at + 1}`, { options: ['а', 'б'], correct: [0] })));

// Without a browser nothing has a height; the list is as high as in a small laptop.
let height: PropertyDescriptor | undefined;
beforeEach(() => {
  height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 500 });
});
afterEach(() => {
  cleanup();
  if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height);
});

function show(made: Parameters<typeof createFakeSheet>[0], size = WIDE) {
  const data: SheetData = createFakeSheet(made, { pause: 0 });
  const place = createPlace(data);
  const view = render(<Contents data={data} place={place} size={size} />);
  return { data, place, ...view, again: (next = size) => view.rerender(<Contents data={data} place={place} size={next} />) };
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-toc]')];
const row = (n: number) => rows().find((one) => one.querySelector('.kc-n')?.textContent === String(n))!;
const order = () => rows().map((one) => one.textContent);
const search = () => screen.getByRole('searchbox');
const list = () => document.querySelector<HTMLElement>('.kc-list')!;

describe('the column and its button', () => {
  it('is not there for a short test, and comes with the tenth question', () => {
    const { data, container } = show(ready(9));
    expect(container).toBeEmptyDOMElement();
    act(() => { data.addQuestion('single', 9); });
    expect(screen.getByRole('complementary', { name: 'Содержание теста' })).toBeInTheDocument();
  });

  it('is closed to its button and opened by it, with the focus on the way', () => {
    show(ready(12));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть содержание' }));
    const button = screen.getByRole('button', { name: 'Показать содержание' });
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(search()).toHaveFocus();
  });

  it('is away in a narrow window, lies over the sheet when asked for, and goes with Escape or a chosen row', () => {
    const { place } = show(ready(12), NARROW);
    expect(screen.queryByRole('searchbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Показать содержание' }));
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(screen.queryByRole('searchbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Показать содержание' }));
    fireEvent.click(row(4));
    expect(place.get().open).toBe('q4');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('is a dialog over a phone, the keyboard stays down and the focus stays in', () => {
    show(ready(12), PHONE);
    fireEvent.click(screen.getByRole('button', { name: 'Показать содержание' }));
    const dialog = screen.getByRole('dialog', { name: 'Содержание теста' });
    expect(within(dialog).getByRole('heading', { name: 'Содержание' })).toHaveFocus();
    const close = screen.getByRole('button', { name: 'Закрыть содержание' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(close);
  });

  it('speaks of an exam where it is one', () => {
    const made = ready(10);
    show({ ...made, exam: true });
    expect(document.body.innerHTML).toContain('Содержание экзамена');
    expect(document.body.innerHTML).not.toMatch(/тест|ученик/i);
  });
});

describe('the search', () => {
  it('opens question 412 of 960 by its number and Enter; cleared, the list stands at it', () => {
    const { place } = show(EXAMPLES.big());
    fireEvent.change(search(), { target: { value: '412' } });
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(place.get()).toMatchObject({ open: 'q412', page: 1 });
    fireEvent.change(search(), { target: { value: '' } });
    expect(row(412)).toHaveAttribute('aria-current', 'true');
    expect(list().scrollTop).toBeGreaterThan(400 * 38);
  });

  it('says so when nothing is found; Escape clears it', () => {
    show(ready(12));
    fireEvent.change(search(), { target: { value: 'синус' } });
    expect(screen.getByRole('status')).toHaveTextContent('Ничего не нашли');
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(rows()).toHaveLength(12);
  });

  it('leaves only the unfinished, each with its mark, and lets go of them once they are finished', async () => {
    const { data } = show(EXAMPLES.big());
    fireEvent.click(screen.getByRole('button', { name: 'Дописать: 8' }));
    expect(rows()).toHaveLength(8);
    expect(within(row(18)).getByRole('img', { name: 'Нет верного ответа' })).toBeInTheDocument();
    act(() => data.edit('q18', (draft) => ({ ...draft, correct: [0] })));
    await waitFor(() => expect(rows()).toHaveLength(7));
    fireEvent.click(screen.getByRole('button', { name: 'Показать все' }));
    expect(rows().length).toBeGreaterThan(10);
  });
});

describe('a long test', () => {
  it('draws no more than forty rows of two thousand, at the end too', () => {
    show(ready(2000));
    expect(rows().length).toBeLessThanOrEqual(ROWS_DRAWN);
    act(() => {
      list().scrollTop = 1990 * 38;
      fireEvent.scroll(list());
    });
    expect(row(2000)).toBeInTheDocument();
    expect(rows().length).toBeLessThanOrEqual(ROWS_DRAWN);
  });

  it('turns the page by its name, folds one by the arrow, and unfolds it for a question opened from elsewhere', () => {
    const { place, unmount, data } = show(EXAMPLES.big());
    fireEvent.click(screen.getAllByRole('button', { name: 'Свернуть' })[0]);
    expect(row(1)).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: /^Вычитание/ }));
    expect(place.get().page).toBe(1);
    // Back from «Оформление» it is still folded.
    unmount();
    render(<Contents data={data} place={place} size={WIDE} />);
    expect(row(1)).toBeUndefined();
    act(() => place.goTo('q7'));
    expect(row(7)).toHaveAttribute('aria-current', 'true');
  });

  it('follows typing a moment later and draws only the row that has changed', async () => {
    const { data } = show(ready(12));
    const other = row(3);
    act(() => data.edit('q2', (draft) => typed(draft, 'stem', 'Вопрос про воду'), 'stem'));
    expect(row(2)).toHaveTextContent('Вопрос про 2');
    await waitFor(() => expect(row(2)).toHaveTextContent('Вопрос про воду'));
    expect(row(3)).toBe(other);
  });
});

describe('moving', () => {
  const down = (target: HTMLElement, y: number, pointerType = 'mouse') => fireEvent.pointerDown(target, { button: 0, isPrimary: true, pointerType, clientX: 50, clientY: y });

  it('by the mouse: a row put after another; the press that ends it opens nothing', () => {
    const { data, place } = show(ready(12));
    down(row(1), 10);
    act(() => { fireEvent.pointerMove(window, { clientX: 50, clientY: 3 * 38 }); });
    expect(document.querySelector('.kc-gap')).not.toBeNull();
    act(() => { fireEvent.pointerUp(window, { clientX: 50, clientY: 3 * 38 }); });
    fireEvent.click(row(1));
    expect(place.get().open).toBeNull();
    expect(data.get().doc.blocks.slice(0, 4).map((block) => block.id)).toEqual(['q2', 'q3', 'q1', 'q4']);
    expect(order().slice(0, 3)).toEqual(['1Вопрос про 2', '2Вопрос про 3', '3Вопрос про 1']);
  });

  it('a short press only opens; Escape lets the row go where it was', () => {
    const { data, place } = show(ready(12));
    down(row(2), 50);
    act(() => { fireEvent.pointerMove(window, { clientX: 52, clientY: 52 }); fireEvent.pointerUp(window, { clientX: 52, clientY: 52 }); });
    fireEvent.click(row(2));
    expect(place.get().open).toBe('q2');
    down(row(2), 50);
    act(() => { fireEvent.pointerMove(window, { clientX: 50, clientY: 300 }); });
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }); fireEvent.pointerUp(window, { clientX: 50, clientY: 300 }); });
    expect(data.get().canUndo).toBe(false);
  });

  it('by a finger that rests on the row; one that moves at once only scrolls', () => {
    vi.useFakeTimers();
    try {
      const { data } = show(ready(12), PHONE);
      fireEvent.click(screen.getByRole('button', { name: 'Показать содержание' }));
      list().getBoundingClientRect = () => new DOMRect(0, 0, 390, 500);
      down(row(1), 20, 'touch');
      act(() => { fireEvent.pointerMove(window, { clientX: 50, clientY: 90 }); vi.advanceTimersByTime(600); fireEvent.pointerUp(window, { clientX: 50, clientY: 90 }); });
      expect(data.get().canUndo).toBe(false);
      down(row(1), 20, 'touch');
      act(() => { vi.advanceTimersByTime(400); });
      act(() => { fireEvent.pointerMove(window, { clientX: 50, clientY: 2 * 44 }); fireEvent.pointerUp(window, { clientX: 50, clientY: 2 * 44 }); });
      expect(data.get().doc.blocks[1].id).toBe('q1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('by Alt and an arrow, the focus stays on the row; the arrows alone go over the rows', () => {
    const { data } = show(ready(12));
    row(2).focus();
    fireEvent.keyDown(row(2), { key: 'ArrowDown', altKey: true });
    expect(data.get().doc.blocks[2].id).toBe('q2');
    expect(document.activeElement).toHaveAttribute('data-toc', 'q2');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toHaveAttribute('data-toc', 'q3');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toHaveAttribute('data-toc', 'q12');
  });
});
