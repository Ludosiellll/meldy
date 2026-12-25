import { act, cleanup, render } from '@testing-library/react';
import { memo, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { typed } from '../../../lib/studio/sheetModel';
import type { SheetData, SheetQuestion } from '../../../types/sheet';
import { DOC_MAX_BLOCKS, DOC_PAGE_BLOCKS, type DocBlock } from '../../../types/testDoc';
import type { SheetExample } from '../testkit/fakeSheet';
import { example, question } from '../testkit/examples';
import { openSheet } from './openSheet';
import { long, onServer } from './testkit/onServer';

/** The largest test and an ordinary one: what a letter and a save cost, counted in what is made and drawn anew. */
const rest = (ms = 3000) => act(() => vi.advanceTimersByTimeAsync(ms));
const of = (count: number) => {
  const { doc, drafts } = example('Большой тест', Array.from({ length: count }, (_, at) => question('single', `Вопрос ${at + 1}: сколько будет ${at} + 1?`, { options: [String(at), String(at + 1), String(at + 2), 'Другое'], correct: [1] })));
  return { doc, drafts } as SheetExample;
};
/** Pages of the largest test: 2000 questions, a hundred headings, no page of the canvas over its limit. */
function largest(): SheetExample {
  const test = of(2000);
  const blocks = [...test.doc.blocks];
  for (let n = 0; n < DOC_MAX_BLOCKS - 2000; n += 1) {
    const heading: DocBlock = n % (DOC_PAGE_BLOCKS / 20) === 0 ? { type: 'page', id: `page${n}`, title: '' } : { type: 'heading', id: `head${n}`, text: `Часть ${n}`, size: 'm' };
    blocks.splice(n * 21, 0, heading);
  }
  return { ...test, doc: { ...test.doc, blocks } };
}
async function open(test: SheetExample) {
  const { server, meta } = onServer(test);
  const { data } = await openSheet({ server, meta });
  await vi.advanceTimersByTimeAsync(0);
  return { server, data };
}
const write = (data: SheetData, id: string, text: string) => data.edit(id, (draft) => typed(draft, 'stem', text), 'stem');

// The real clock of the machine stays: it measures.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('a save draws one question', () => {
  it.each([30, 400])('of %i', async (count) => {
    const { data } = await open(of(count));
    const drawn: string[] = [];
    const One = memo(function One({ one }: { one: SheetQuestion }) { drawn.push(one.id); return <p>{one.draft.stem}</p>; });
    function Page() {
      const { questions } = useSyncExternalStore(data.subscribe, data.get);
      return <>{[...questions.values()].map((one) => <One key={one.id} one={one} />)}</>;
    }
    render(<Page />);
    expect(drawn).toHaveLength(count);
    drawn.length = 0;
    const id = long('q7');
    act(() => write(data, id, 'Другой вопрос'));
    expect(drawn).toEqual([id]);
    await rest();
    expect(data.get().save.kind).toBe('saved');
    expect(new Set(drawn)).toEqual(new Set([id]));
    expect(drawn.length).toBeLessThanOrEqual(3);
  });
});

describe('a test of 2100 blocks', () => {
  it('takes every letter without touching the rest, and saves only the question', async () => {
    const { data, server } = await open(largest());
    const before = data.get();
    expect([before.doc.blocks.length, before.questions.size, before.save.kind]).toEqual([DOC_MAX_BLOCKS, 2000, 'saved']);
    const calls = server.calls.length;
    const id = long('q1500');
    const spent: number[] = [];
    for (let letter = 1; letter <= 40; letter += 1) {
      const from = performance.now();
      write(data, id, 'Вопрос '.repeat(letter));
      spent.push(performance.now() - from);
    }
    const after = data.get();
    expect(after.doc).toBe(before.doc);
    expect([...after.questions].filter(([key, one]) => one !== before.questions.get(key)).map(([key]) => key)).toEqual([id]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(server.calls.slice(calls).map((call) => call.name)).toEqual(['change']);
    // A frame is 16 ms; the limits are for a machine that is busy with something else.
    expect(spent.sort((a, b) => a - b)[20]).toBeLessThan(16);
    const from = performance.now();
    data.move(id, 0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(data.get().save.kind).toBe('saved');
    expect(performance.now() - from).toBeLessThan(1000);
  });
});
