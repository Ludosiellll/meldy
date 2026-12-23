import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetTools } from '../../../types/sheet';
import { sheetSize } from '../../../types/sheet';
import { createPlace } from '../frame/place';
import { createFakePictures } from '../testkit/fakePictures';
import { createFakeSheet, type SheetExample } from '../testkit/fakeSheet';
import { EXAMPLES, example, question } from '../testkit/examples';
import Page from './Page';

/**
 * What the sheet costs React, counted and not timed (the pattern of pages/test/StudioBudget.test.tsx): commits, and the
 * components that rendered in them, as React itself reports them.
 *
 * - a letter typed in a question: one commit, at most 15 components, whether the test has 30 questions or 400;
 * - a save that came back: only the question it was about;
 * - of a page of 240 questions only what is near the window is drawn.
 */
const budget = vi.hoisted(() => {
  type Fiber = { tag: number; elementType: unknown; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null };
  type Named = { displayName?: string; name?: string; type?: { name?: string }; render?: { name?: string } };
  const state = { on: false, commits: [] as string[][] };
  /** Function, class, forwardRef, memo and simple-memo components. */
  const COMPONENTS = new Set([0, 1, 11, 14, 15]);
  const nameOf = (type: unknown) => {
    const named = type as Named | null;
    return (named?.displayName ?? named?.name ?? named?.type?.name ?? named?.render?.name ?? 'Anonymous').replace(/\d+$/, '');
  };
  const walk = (root: Fiber): string[] => {
    const out: string[] = [];
    const stack = [root];
    while (stack.length > 0) {
      const fiber = stack.pop()!;
      const before = fiber.alternate;
      if (COMPONENTS.has(fiber.tag) && (!before || (fiber.flags & 1) === 1)) out.push(nameOf(fiber.elementType));
      if (before && fiber.child === before.child) continue; // not cloned: nothing below rendered
      for (let child = fiber.child; child; child = child.sibling) stack.push(child);
    }
    return out;
  };
  (globalThis as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, setStrictMode() {},
    onCommitFiberRoot(_id: number, root: { current: Fiber }) { if (state.on) state.commits.push(walk(root.current)); },
  };
  return state;
});

/** The window: 800 px, every block 200 px high from the top of the sheet. */
class FakeObserver {
  static all: FakeObserver[] = [];
  nodes = new Set<Element>();
  constructor(readonly hear: IntersectionObserverCallback) { FakeObserver.all.push(this); }
  observe(node: Element) { this.nodes.add(node); }
  unobserve(node: Element) { this.nodes.delete(node); }
  disconnect() { this.nodes.clear(); }
  tell(node: Element, near: boolean) { this.hear([{ target: node, isIntersecting: near, boundingClientRect: { height: 200 } } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
}

const many = (n: number): SheetExample => example('Длинный тест', Array.from({ length: n }, (_, at) => question('single', `Вопрос ${at + 1}`, { options: ['а', 'б', 'в', 'г'], correct: [at % 4] })));
function stand(from: SheetExample) {
  const data = createFakeSheet(from, { pause: 0 });
  const place = createPlace(data);
  const tools: SheetTools = { openPaste: vi.fn(), openExamples: vi.fn(), openLecture: vi.fn() };
  const view = render(<Page data={data} place={place} tools={tools} pictures={createFakePictures(data)} size={sheetSize(1366)} />);
  const field = (name: string) => view.container.querySelector<HTMLTextAreaElement>(`[data-open] [data-f="${name}"]`)!;
  return { ...view, data, place, field };
}
const counted = async (what: () => void | Promise<void>) => {
  budget.commits = [];
  budget.on = true;
  await act(async () => { await what(); });
  budget.on = false;
  return budget.commits;
};

beforeEach(() => { FakeObserver.all = []; vi.stubGlobal('IntersectionObserver', FakeObserver); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([30, 400])('a test of %i questions', (n) => {
  it('a letter: one commit, at most 15 components, no other question', async () => {
    const s = stand(many(n));
    act(() => s.place.goTo('q2', 'stem'));
    fireEvent.change(s.field('stem'), { target: { value: 'Вопрос 2 а' } });
    const commits = await counted(() => { fireEvent.change(s.field('stem'), { target: { value: 'Вопрос 2 аб' } }); });
    expect(commits).toHaveLength(1);
    expect(commits[0].length, commits[0].join(', ')).toBeLessThanOrEqual(15);
    expect(commits[0].filter((name) => name === 'PageQuestion')).toHaveLength(1);
    expect(commits[0]).not.toContain('Slot');
  });
  it('a save redraws nothing but its question', async () => {
    const s = stand(many(n));
    act(() => s.place.goTo('q2', 'stem'));
    fireEvent.change(s.field('stem'), { target: { value: 'Другой вопрос' } });
    const commits = await counted(async () => { await s.data.save(); });
    expect(commits.flat().filter((name) => name === 'PageQuestion' || name === 'Printed').length).toBeLessThanOrEqual(1);
    expect(commits.flat()).not.toContain('Slot');
  });
  it('another question opens: only the two of them and their neighbours', async () => {
    const s = stand(many(n));
    act(() => s.place.goTo('q2', 'stem'));
    const commits = await counted(() => s.place.goTo('q4', 'stem'));
    expect(commits.flat().filter((name) => name === 'PageQuestion').length).toBeLessThanOrEqual(4);
  });
});

describe('only what is near the window is drawn', () => {
  it('a page of 240 questions: a couple of dozen of them, the rest are boxes that keep the length of the page', () => {
    const s = stand(EXAMPLES.big());
    const all = [...s.container.querySelectorAll<HTMLElement>('[data-id]')];
    expect(all).toHaveLength(240);
    const drawn = all.filter((node) => node.childElementCount > 0);
    expect(drawn.length).toBeGreaterThan(3);
    expect(drawn.length).toBeLessThan(24);
    expect(parseInt(all[200].style.height, 10)).toBeGreaterThan(150);
  });
  it('one that comes near is drawn, one that goes away becomes a box of its own height; the open one stays', () => {
    const s = stand(EXAMPLES.big());
    const [observer] = FakeObserver.all;
    const node = (id: string) => s.container.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    act(() => observer.tell(node('q100'), true));
    expect(node('q100').textContent).toContain('Сколько будет');
    act(() => observer.tell(node('q100'), false));
    expect(node('q100').childElementCount).toBe(0);
    expect(node('q100').style.height).toBe('200px');
    act(() => s.place.goTo('q1', 'stem'));
    act(() => observer.tell(node('q1'), false));
    expect(s.field('stem').value).toContain('Сколько будет');
  });
  it('a jump far away draws the question before the caret goes there', () => {
    const s = stand(EXAMPLES.big());
    act(() => s.place.goTo('q412', 'opt:1'));
    expect((document.activeElement as HTMLElement).dataset.f).toBe('opt:1');
    expect(s.container.querySelector('[data-open]')!.getAttribute('data-id')).toBe('q412');
  });
});
