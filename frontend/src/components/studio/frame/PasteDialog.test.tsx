import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bankItem, bankResult, CHEMISTRY } from '../../quick/testkit';
import { createFakeSheet } from '../testkit/fakeSheet';
import { EXAMPLES } from '../testkit/examples';

const server = vi.hoisted(() => ({ text: vi.fn(), file: vi.fn() }));
vi.mock('../../../api/containers', async (original) => ({ ...(await original<typeof import('../../../api/containers')>()), parsePaste: server.text, parseBank: server.file }));
import { PasteDialog } from './PasteDialog';

const rest = () => act(() => vi.advanceTimersByTimeAsync(600));
const line = () => (document.querySelector('[data-paste-line]')?.textContent ?? '').replace(/\u00a0/g, ' ');
const add = () => document.querySelector<HTMLButtonElement>('[data-paste-add]')!;
const area = () => document.querySelector('textarea')!;

function open(start = '') {
  const onAdd = vi.fn();
  render(<PasteDialog data={createFakeSheet(EXAMPLES.empty())} start={start} onAdd={onAdd} onClose={() => undefined} />);
  return { onAdd };
}
beforeEach(() => { vi.useFakeTimers(); server.text.mockReset(); server.file.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('«Вставить готовые вопросы»', () => {
  it('says how to mark the answer, then what it has read, and one press adds that', async () => {
    const { onAdd } = open();
    expect([line(), add().disabled]).toEqual(['Верный вариант отметьте звёздочкой или строкой «Ответ: б».', true]);
    server.text.mockResolvedValue(CHEMISTRY);
    fireEvent.change(area(), { target: { value: '1. Вопрос' } });
    expect(line()).toBe('Читаем вопросы…');
    await rest();
    expect(line()).toBe('Нашли 4 вопроса. Без верного ответа: 1. Отметите на листе.');
    fireEvent.click(add());
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0][0].made).toHaveLength(4);
  });
  it('opens with the words brought to it (a paste on the sheet that could not be read)', async () => {
    server.text.mockRejectedValue(new Error('offline'));
    open('1. Вопрос');
    await rest();
    expect(area().value).toBe('1. Вопрос');
    expect(line()).toContain('Нет связи. Текст останется здесь.');
    expect(add().disabled).toBe(true);
  });
  it('nothing found: how a question begins', async () => {
    server.text.mockResolvedValue(bankResult([], ['Просто слова']));
    open('Просто слова');
    await rest();
    expect(line()).toBe('Вопросов не видно. Начните вопрос с номера «1.», вариант с буквы «а)».');
  });
  it('a file is read the same way, and its pictures are said to be left behind', async () => {
    open();
    server.file.mockResolvedValue({ ...bankResult([bankItem({ text: 'Вопрос?', options: ['да', 'нет'], correct: [0] })]), pictures: { a: {} } });
    const file = new File(['1'], 'Химия.docx');
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
    await rest();
    expect(server.file.mock.calls[0][0]).toMatchObject({ file });
    expect(line()).toBe('Химия.docx Нашли 1 вопрос. Картинки из файла добавьте на листе сами.');
    expect(add().disabled).toBe(false);
  });
});
