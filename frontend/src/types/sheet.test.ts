import { describe, expect, it } from 'vitest';
import { indexOfNumber, NOBODY, pictureKey, sheetSize, waitsFor } from './sheet';
import { blankDraft, numbersIn } from '../lib/studio/sheetModel';
import { emptyDoc, newBlock } from '../lib/studio/doc';

describe('the small helpers of the sheet', () => {
  it('knows a phone, a laptop and a wide window by their edges', () => {
    expect(sheetSize(390)).toEqual({ phone: true, view: false, wide: false });
    expect(sheetSize(959).phone).toBe(true);
    expect(sheetSize(960)).toEqual({ phone: false, view: false, wide: false });
    expect(sheetSize(1100)).toEqual({ phone: false, view: true, wide: false });
    expect(sheetSize(1200)).toEqual({ phone: false, view: true, wide: true });
  });

  it('says what a question waits for: a deletion and a refusal hold nothing back', () => {
    expect(waitsFor(null)).toBeNull();
    expect(waitsFor({ status: 'ask', what: 'key', ...NOBODY })).toBe('key');
    expect(waitsFor({ status: 'ask', what: 'delete', ...NOBODY })).toBeNull();
    expect(waitsFor({ status: 'closed', what: 'kind', chosen: 0, ...NOBODY })).toBeNull();
    expect(waitsFor({ status: 'changed', theirs: blankDraft('single') })).toBe('changed');
  });

  it('finds the place of a question by its number, over the parts between', () => {
    const [a, b] = [newBlock('question', 'q:a'), newBlock('question', 'q:b')];
    const doc = { ...emptyDoc('Т'), blocks: [newBlock('heading'), a, newBlock('text'), b] };
    const state = { doc, numbers: numbersIn(doc) };
    expect([indexOfNumber(state, 1), indexOfNumber(state, 2)]).toEqual([1, 3]);
    expect([indexOfNumber(state, 0), indexOfNumber(state, 99), indexOfNumber(state, Number.NaN)]).toEqual([1, 3, 1]);
  });

  it('names every place of a picture apart', () => {
    const keys = [{ kind: 'background' as const }, { kind: 'cover' as const, blockId: 'a' }, { kind: 'stem' as const, blockId: 'a' }, { kind: 'option' as const, blockId: 'a', index: 0 }, { kind: 'option' as const, blockId: 'a', index: 1 }].map(pictureKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
