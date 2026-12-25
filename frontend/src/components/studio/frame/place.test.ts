import { describe, expect, it, vi } from 'vitest';
import { typed } from '../../../lib/studio/sheetModel';
import { EXAMPLES, type ExampleName } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { createPlace } from './place';

const open = (name: ExampleName) => {
  const data = createFakeSheet(EXAMPLES[name]());
  return { data, place: createPlace(data) };
};

describe('where the person is', () => {
  it('opens a question, puts the caret there once, and closes it', () => {
    const { place } = open('chemistry5');
    place.open('q2', 'opt:1');
    expect(place.get()).toMatchObject({ open: 'q2', at: 'q2' });
    expect(place.takeCaret()).toEqual({ id: 'q2', field: 'opt:1', at: 'end' });
    expect(place.takeCaret()).toBeNull();
    place.open(null);
    expect(place.get()).toMatchObject({ open: null, at: 'q2' });
  });

  it('leaves a question whatever took the person away', () => {
    const { data, place } = open('chemistry5');
    const leave = vi.spyOn(data, 'leave');
    place.open('q1');
    place.open('q1', 'why');
    expect(leave).not.toHaveBeenCalled();
    place.open('q2');
    place.tab('look');
    place.goTo('q3');
    place.page(0);
    expect(leave.mock.calls).toEqual([['q1'], ['q2'], ['q3']]);
  });

  it('is already at the next question when the data answers', () => {
    const { data, place } = open('begun');
    const next = data.addQuestion('single', 1)!;
    place.open('q1');
    data.edit('q1', (draft) => ({ ...typed(draft, 'opt:2', 'Азотная'), correct: [1] }));
    const seen: Array<string | null> = [];
    data.subscribe(() => seen.push(place.get().open));
    place.open(next);
    expect(seen.every((id) => id === next)).toBe(true);
    expect(data.get().questions.get('q1')!.draft.options).toHaveLength(3);
  });

  it('goes to the page of a question in a test of many pages', () => {
    const { place } = open('big');
    place.goTo('q700', 'stem');
    expect(place.get()).toMatchObject({ page: 2, open: 'q700', tab: 'write' });
    place.page(0);
    expect(place.get()).toMatchObject({ page: 0, open: null });
  });

  it('forgets a question that has gone', () => {
    const { data, place } = open('chemistry5');
    place.open('q2');
    data.remove('q2');
    expect(place.get()).toMatchObject({ open: null, at: null });
  });

  it('asks for an answer: the box of the question flashes each time', () => {
    const { place } = open('answered');
    place.tab('look');
    place.ask('q1');
    place.ask('q1');
    expect(place.get()).toMatchObject({ tab: 'write', open: 'q1', flash: 2 });
  });

  it('keeps the scroll of the sheet for the way back', () => {
    const { place } = open('chemistry5');
    const heard = vi.fn();
    place.subscribe(heard);
    place.scrolled(640, 'q3');
    expect(heard).not.toHaveBeenCalled();
    place.tab('look');
    place.tab('write');
    expect(place.get()).toMatchObject({ scroll: 640, at: 'q3' });
  });
});
