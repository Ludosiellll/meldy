import { describe, expect, it } from 'vitest';
import { carryAnswer, type AskedItem } from './carryAnswer';

const single = (options: string[], more: Partial<AskedItem> = {}): AskedItem => ({ kind: 'single', options, images: null, ...more });

describe('carryAnswer: the words the pupil pressed, not the place', () => {
  const was = single(['Гродно', 'Минск', 'Брест']);
  it('goes with an option that was moved, or stands after a removed one', () => {
    expect(carryAnswer(was, single(['Минск', 'Гродно', 'Брест']), [1])).toEqual([0]);
    expect(carryAnswer(was, single(['Минск', 'Брест']), [2])).toEqual([1]);
    expect(carryAnswer(was, single(['Витебск', 'Гродно', 'Минск', 'Брест']), [0])).toEqual([1]);
  });
  it('stays where the words were corrected', () => {
    expect(carryAnswer(was, single(['г. Гродно', 'Минск', 'Брест']), [0])).toEqual([0]);
    expect(carryAnswer({ ...was, kind: 'multiple' }, { ...single(['Гродно', 'г. Минск', 'Брест ']), kind: 'multiple' }, [1, 2])).toEqual([1, 2]);
  });
  it('is asked for again when the option is gone or cannot be told', () => {
    expect(carryAnswer(was, single(['Гродно', 'Брест']), [1])).toBeUndefined();
    expect(carryAnswer(was, single(['Брест', 'Гродно', 'Витебск']), [1])).toBeUndefined();
    expect(carryAnswer(was, { ...was, kind: 'multiple' }, [1])).toBeUndefined();
    expect(carryAnswer(was, single([], { kind: 'short' }), [1])).toBeUndefined();
  });
  it('options without words are told by their pictures', () => {
    const pictures = (names: string[]) => single(names.map(() => ''), { images: { stem: [], options: names.map((name) => [name]) } });
    expect(carryAnswer(pictures(['a', 'b', 'c']), pictures(['c', 'b', 'a']), [0])).toEqual([2]);
  });
  it('an answer taken back is taken back anywhere', () => {
    expect(carryAnswer(was, single(['Брест', 'Минск']), null)).toBeNull();
  });
});

describe('carryAnswer: the other kinds', () => {
  it('typed words fit any words of the question; gaps while there are as many', () => {
    expect(carryAnswer(single([], { kind: 'short' }), single([], { kind: 'short' }), 'Минск')).toBe('Минск');
    const typed = { kind: 'cloze', texts: ['а', 'б'] } as unknown as string;
    expect(carryAnswer(single([], { kind: 'cloze', gaps: 2 }), single([], { kind: 'cloze', gaps: 2 }), typed)).toBe(typed);
    expect(carryAnswer(single([], { kind: 'cloze', gaps: 2 }), single([], { kind: 'cloze', gaps: 3 }), typed)).toBeUndefined();
  });
  it('an order and pairs only over the same lines', () => {
    const lines = (options: string[]) => single(options, { kind: 'order' });
    expect(carryAnswer(lines(['а', 'б']), lines(['а', 'б']), [1, 0])).toEqual([1, 0]);
    expect(carryAnswer(lines(['а', 'б']), lines(['б', 'а']), [1, 0])).toBeUndefined();
    const pairs = (right: string[]) => single(['а', 'б'], { kind: 'match', right });
    expect(carryAnswer(pairs(['1', '2']), pairs(['2', '1']), [1, 0])).toBeUndefined();
  });
});
