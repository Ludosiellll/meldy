import { describe, expect, it } from 'vitest';
import type { BankItem, BankParseResult } from '../../../types/container';
import { EXAMPLES } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { createPlace } from './place';
import { putPasted, readPaste } from './readPaste';

const item = (some: Partial<BankItem>) => ({ text: '', options: [], correct: [], kind: 'single', answer: null, ...some }) as BankItem;
const answers = (items: BankItem[], skipped: string[] = []) => async () => ({ items, skipped, stats: {} }) as unknown as BankParseResult;

describe('a pasted test', () => {
  it('keeps a question without options and without an answer: it is finished on the sheet', async () => {
    const read = await readPaste('…', answers([item({ text: 'Столица Франции?', answer: 'Париж' }), item({ text: 'Столица Италии?' })], ['Удачи!']));
    expect(read).toMatchObject({ bare: 1, skipped: ['Удачи!'], made: [{ kind: 'short', answers: ['Париж'] }, { kind: 'short', answers: [], stem: 'Столица Италии?' }] });
    expect(new Set(read.made.map((input) => input.ref)).size).toBe(2);
  });

  it('is put on the sheet, and the person at the first question without an answer', async () => {
    const data = createFakeSheet(EXAMPLES.empty());
    const place = createPlace(data);
    const read = await readPaste('…', answers([item({ text: 'Столица Франции?', answer: 'Париж' }), item({ text: 'Столица Италии?' })], ['Удачи!']));
    expect(putPasted(data, place, read)).toBe(true);
    const [, second] = [...data.get().questions.keys()];
    expect(place.get().open).toBe(second);
    expect(data.get().toast).toMatchObject({ back: true });
    expect(data.get().toast?.words.replace(/\u00a0/g, ' ')).toBe('Добавлено: 2 вопроса, без верного ответа 1, не добавили «Удачи!»');
  });

  it('leaves the text alone when there is no network', async () => {
    await expect(readPaste('…', () => Promise.reject(new Error('offline')))).rejects.toThrow();
  });
});
