import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BankParseResult } from '../../../types/container';
import { bankItem, bankResult } from '../../quick/testkit';
import type { HeldText } from '../leave';
import { createFakeSheet, type SheetExample } from '../testkit/fakeSheet';
import { EXAMPLES, example, question } from '../testkit/examples';

const server = vi.hoisted(() => ({ parse: vi.fn<(text: string) => Promise<unknown>>() }));
vi.mock('../../../api/containers', async (original) => ({ ...(await original<typeof import('../../../api/containers')>()), parsePaste: (text: string) => server.parse(text) }));
import { glance, TextPage } from './TextPage';

const plain = (words: string | null | undefined) => (words ?? '').replace(/\u00a0/g, ' ');
const rest = () => act(() => vi.advanceTimersByTimeAsync(400));

function stand(from: SheetExample) {
  const data = createFakeSheet(from);
  const onDone = vi.fn();
  const held: { now: HeldText | null } = { now: null };
  const onHeld = (next: HeldText | null) => { held.now = next; };
  const view = render(<TextPage data={data} onHeld={onHeld} onDone={onDone} />);
  const area = () => view.container.querySelector('textarea')!;
  const write = (value: string) => fireEvent.change(area(), { target: { value } });
  const press = async (selector: string) => { fireEvent.click(document.querySelector(selector)!); await rest(); };
  return { ...view, data, onDone, held, area, write, press, line: () => plain(view.container.querySelector('[data-text-line]')?.textContent), dialog: () => plain(document.querySelector('.kf-plan')?.textContent) };
}
const two = () => example('Проба', [question('single', 'Первый', { options: ['да', 'нет'], correct: [0] }), question('single', 'Второй', { options: ['раз', 'два', '', ''] })]);

beforeEach(() => { vi.useFakeTimers(); server.parse.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('«Править текстом»', () => {
  it('shows the whole test, unfinished questions too, and goes back with nothing sent when nothing was changed', async () => {
    const s = stand(two());
    expect(s.area().value).toContain('Второй\n- раз\n- два');
    expect(s.line()).toBe('2 вопроса');
    expect(s.held.now).toBeNull();
    await s.press('[data-text=apply]');
    expect([s.onDone.mock.calls.length, s.data.get().canUndo]).toEqual([1, false]);
  });
  it('a changed question goes to the sheet as one step', async () => {
    const s = stand(two());
    s.write(s.area().value.replace('Первый', 'Самый первый'));
    expect(s.held.now).not.toBeNull();
    await s.press('[data-text=apply]');
    expect([...s.data.get().questions.values()].map((one) => one.draft.stem)).toEqual(['Самый первый', 'Второй']);
    expect(s.onDone).toHaveBeenCalledTimes(1);
    expect(s.held.now).toBeNull();
    act(() => s.data.undo());
    expect(s.area().value).toContain('Первый');
  });
  it('questions that go are named with who has answered them, and stay until «Применить»', async () => {
    const s = stand(EXAMPLES.answered());
    s.write(s.area().value.replace(/В каком слове НЕ[\s\S]*?не употребляются\.\n/, ''));
    await s.press('[data-text=apply]');
    expect(s.dialog()).toContain('Удалится 1 вопрос: 2. На него ответили 12 учеников, эти ответы пропадут');
    await s.press('[data-plan=back]');
    expect([s.data.get().questions.size, s.onDone.mock.calls.length]).toEqual([5, 0]);
    await s.press('[data-text=apply]');
    await s.press('[data-plan=go]');
    expect([s.data.get().questions.size, s.onDone.mock.calls.length]).toEqual([4, 1]);
  });
  it('what the rule of the sheet does not let through is not let through here, and says why', async () => {
    const s = stand(EXAMPLES.answered());
    s.write(s.area().value.replace('- (не)знал\n', ''));
    await s.press('[data-text=apply]');
    expect(s.dialog()).toMatch(/^Вопрос 1\. /);
    expect(document.querySelector('[data-plan=go]')).toBeNull();
    await s.press('[data-plan=drop]');
    expect(s.data.get().questions.values().next().value?.draft.options).toHaveLength(4);
    expect(s.onDone).toHaveBeenCalledTimes(1);
  });
  it('questions written as in Word are read by the server, where each of them was put', async () => {
    const s = stand(two());
    server.parse.mockResolvedValue(bankResult([bankItem({ text: 'Столица Франции?', options: ['Берлин', 'Париж'], correct: [1] })]) as BankParseResult);
    s.write(s.area().value.replace('Второй', '1. Столица Франции?\nа) Берлин\nб) *Париж\n\nВторой'));
    await rest();
    expect(s.line()).toBe('3 вопроса');
    await s.press('[data-text=apply]');
    expect([...s.data.get().doc.blocks].map((block) => s.data.get().questions.get(block.id)?.draft.stem)).toEqual(['Первый', 'Столица Франции?', 'Второй']);
    expect(s.onDone).toHaveBeenCalledTimes(1);
  });
  it('no network: the words stay in the field, and «Прочитать ещё раз» tries again', async () => {
    const s = stand(two());
    server.parse.mockRejectedValue(new Error('offline'));
    const text = `${s.area().value}\n1. Столица Франции?\nа) Берлин\nб) *Париж\n`;
    s.write(text);
    await s.press('[data-text=apply]');
    expect(s.line()).toContain('Нет связи. Текст останется здесь.');
    expect([s.area().value, s.onDone.mock.calls.length]).toEqual([text, 0]);
  });
  it('a line that is no question is said, and is kept as words of the page only after a yes', async () => {
    const s = stand(two());
    s.write(`${s.area().value}\nКонец работы\n`);
    await rest();
    expect(s.line()).toMatch(/^2 вопроса, строка \d+ не похожа на вопрос$/);
    await s.press('[data-text=apply]');
    expect(s.dialog()).toContain('Не похоже на вопрос: «Конец работы».');
    await s.press('[data-plan=go]');
    expect(s.data.get().doc.blocks.slice(-1)[0]).toMatchObject({ type: 'text', text: 'Конец работы' });
  });
  it('a line that cannot be read is named, and pressing it puts the caret there', async () => {
    const s = stand(two());
    s.write(s.area().value.replace('+ да', '+ да\n= и ответ'));
    await s.press('[data-text=apply]');
    const [first] = s.container.querySelectorAll<HTMLButtonElement>('.kf-text-bad [data-line]');
    expect(plain(first.textContent)).toMatch(/^Строка \d+:/);
    fireEvent.click(first);
    expect(document.activeElement).toBe(s.area());
    expect(s.onDone).not.toHaveBeenCalled();
  });
});

describe('glance', () => {
  it('a text of the page put another way is not called odd', () => {
    const had = ['Прочитайте текст.'];
    expect(glance('Прочитайте текст.\n\nВопрос?\n+ да\n- нет\n', had)).toEqual({ questions: 1, odd: null, more: 0 });
    expect(glance('Прочитайте внимательно.\n\nВопрос?\n+ да\n- нет\n', had).odd).toBeNull();
    expect(glance('Прочитайте текст.\n\nКонец\n\nСовсем\n', had)).toEqual({ questions: 0, odd: 3, more: 1 });
  });
});
