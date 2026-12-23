import type { QuizAttemptItem } from '../../types/quiz';
import type { AnyAnswer } from '../containers/mockModel';

/**
 * An answer given to a question as it was on the pupil's screen, when the author has changed the question since. A choice
 * is kept as a place in the list, so it goes with the words that stood there: «Минск» stays «Минск» wherever it is now.
 */

/** What an answer was given to: as much of the question as its places mean something in. */
export type AskedItem = Pick<QuizAttemptItem, 'kind' | 'options' | 'images' | 'right' | 'gaps'>;
export const askedOf = ({ kind, options, images, right, gaps }: QuizAttemptItem): AskedItem => ({ kind, options, images, right, gaps });

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const looks = (item: AskedItem) => item.options.map((option, at) => JSON.stringify([option.trim(), item.images?.options?.[at] ?? []]));

/** Where the chosen options stand now; undefined: one of them is not there any more. */
function placesNow(was: AskedItem, now: AskedItem, chosen: readonly number[]): number[] | undefined {
  const [from, there] = [looks(was), looks(now)];
  const places = chosen.map((at) => {
    if (from[at] === there[at]) return at;
    const moved = there.indexOf(from[at]);
    if (moved >= 0) return moved;
    // Corrected where it stood: as many options as before, and what stands there now was not one of them.
    return from.length === there.length && !from.includes(there[at]) ? at : -1;
  });
  return places.includes(-1) ? undefined : [...new Set(places)].sort((a, b) => a - b);
}

/** The answer in the question as it is now; undefined: it has to be given again. */
export function carryAnswer(was: AskedItem, now: AskedItem, answer: AnyAnswer): AnyAnswer | undefined {
  if (was.kind !== now.kind) return undefined;
  if (was.kind === 'single' || was.kind === 'multiple') return Array.isArray(answer) ? placesNow(was, now, answer as number[]) : answer;
  if (was.kind === 'cloze') return was.gaps === now.gaps ? answer : undefined;
  // The server gives these lines in an order of the attempt's own, which depends on all of them.
  if (was.kind === 'order' || was.kind === 'match') return same(was.options, now.options) && same(was.right, now.right) ? answer : undefined;
  return answer;
}
