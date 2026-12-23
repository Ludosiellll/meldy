/**
 * One «Сохранить» of the question editor as the server's rule can read it (migration 20261223120000_constructor_drafts).
 *
 * The server knows a line of a question by its words, then by its picture. So one call that takes an option out and
 * puts another in reads as «the words were corrected», and a pupil who chose the first would be left with the second.
 * The editor saw what was done to each line; saveSteps turns it into calls that cannot be misread: new words on the old
 * places, then what goes, then what comes. A line keeps its number (LineId) through all of it.
 */
import type { TestItem } from '../../../types/container';
import { draftOf, LIMITS, type Draft, type DraftOption } from './editorModel';

export type LineId = number;

export interface Step {
  /** The whole question as this call leaves it. */
  draft: Draft;
  /** Who its lines are. */
  lines: LineId[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** A question whose answers point at lines: options, the steps of an order, the left side of a match. */
const lined = (draft: Draft) => (draft.kind ? draft.kind === 'order' || draft.kind === 'match' : !draft.short);

export const linesOf = (draft: Draft): LineId[] => draft.options.map((_, at) => at);

/**
 * The lines after a change of the draft. The editor moves a line as the same object; a line typed in is a new object on
 * the same place among the same others; anything else new has just been added.
 */
export function followLines(was: Draft, lines: readonly LineId[], now: Draft, fresh: () => LineId): LineId[] {
  if (now.options === was.options) return [...lines];
  return now.options.map((option, at) => {
    const before = was.options.indexOf(option);
    if (before >= 0) return lines[before];
    return now.options.length === was.options.length && !now.options.includes(was.options[at]) ? lines[at] : fresh();
  });
}

/**
 * Which lines of `row` stand in `now` when nobody saw them move: a draft kept from before (lib/draftRescue), a row
 * another tab has saved. Known by words and pictures, by words, by pictures, then by the place they had.
 */
export function matchLines(row: Draft, lines: readonly LineId[], now: Draft, fresh: () => LineId): LineId[] {
  const free = new Set(row.options.keys());
  const found: Array<number | undefined> = now.options.map(() => undefined);
  const alike: Array<(a: DraftOption, b: DraftOption) => boolean> = [
    same,
    (a, b) => a.text.trim() !== '' && a.text.trim() === b.text.trim(),
    (a, b) => a.pictures.length > 0 && same(a.pictures, b.pictures),
  ];
  for (const known of alike) {
    now.options.forEach((option, at) => {
      if (found[at] !== undefined) return;
      const from = [at, ...free].find((i) => free.has(i) && known(row.options[i], option));
      if (from === undefined) return;
      found[at] = from;
      free.delete(from);
    });
  }
  return found.map((from, at) => (from !== undefined ? lines[from] : free.delete(at) ? lines[at] : fresh()));
}

interface Line {
  id: LineId;
  option: DraftOption;
  right: string;
}
const read = (draft: Draft, ids: readonly LineId[]): Line[] => draft.options.map((option, at) => ({ id: ids[at], option, right: draft.rights?.[at] ?? '' }));
const write = (draft: Draft, lines: readonly Line[]): Pick<Draft, 'options' | 'rights'> => ({
  options: lines.map((line) => line.option),
  ...(draft.kind === 'match' ? { rights: lines.map((line) => line.right) } : {}),
});
const places = (lines: readonly Line[], ids: readonly LineId[]) =>
  ids.map((id) => lines.findIndex((line) => line.id === id)).filter((at) => at >= 0).sort((a, b) => a - b);
/** The answer and how it is marked: they change in the last call, so a question about them comes once. */
const answerOf = (draft: Draft) => ({ correct: draft.correct, multiple: draft.multiple, partial: draft.partial });

/** The right-hand lines of a match without a pair, while another number of them would be one more change. */
const extrasFor = (draft: Draft, row: Draft): Partial<Draft> =>
  draft.kind === 'match' ? { extras: (draft.extras ?? []).length === (row.extras ?? []).length ? draft.extras : row.extras } : {};

/**
 * The calls that take the row to the draft, in order; the last one is the draft itself. Null: no order of calls does it
 * (eight options, and the only right one is replaced), so it can go only while the question has met nobody.
 */
export function saveSteps(item: TestItem, rowLines: readonly LineId[], draft: Draft, draftLines: readonly LineId[]): Step[] | null {
  const last: Step = { draft, lines: [...draftLines] };
  const row = draftOf(item);
  if (!lined(draft) || row.kind !== draft.kind || row.short !== draft.short) return [last];
  const was = read(row, rowLines);
  const now = read(draft, draftLines);
  const nowOf = new Map(now.map((line) => [line.id, line]));
  const wasOf = new Map(was.map((line) => [line.id, line]));
  const kept = now.filter((line) => wasOf.has(line.id));
  const removed = was.filter((line) => !nowOf.has(line.id));
  const added = now.length - kept.length;
  const moved = !same(kept.map((line) => line.id), was.filter((line) => nowOf.has(line.id)).map((line) => line.id));
  const corrected = kept.some((line) => !same({ ...line }, { ...wasOf.get(line.id) }));

  const steps: Step[] = [];
  if (corrected && (removed.length > 0 || added > 0 || moved)) {
    const lines = was.map((line) => nowOf.get(line.id) ?? line);
    steps.push({ draft: { ...draft, ...write(draft, lines), ...answerOf(row), ...extrasFor(draft, row) }, lines: [...rowLines] });
  }
  if (removed.length > 0 && added > 0) {
    const rightWas = row.correct.map((at) => rowLines[at]);
    const rightNow = draft.correct.map((at) => draftLines[at]);
    const right = places(kept, rightWas.every((id) => nowOf.has(id)) ? rightWas : rightNow);
    if (kept.length >= LIMITS.optionsMin && (draft.kind || right.length > 0 || rightWas.length === 0)) {
      steps.push({ draft: { ...draft, ...write(draft, kept), ...answerOf(row), correct: draft.kind ? [] : right }, lines: kept.map((line) => line.id) });
    } else if (now.length + removed.length <= LIMITS.optionsMax) {
      // The right answer is one of the new lines: it has to be there before the old one goes.
      steps.push({ draft: { ...draft, ...write(draft, [...now, ...removed]) }, lines: [...now, ...removed].map((line) => line.id) });
    } else return null;
  }
  return [...steps, last];
}

/**
 * A change the server does not take, back as the row has it: the lines, or the kind, or the right answer taken off. The
 * words the author corrected stay. An option somebody chose comes back to its place; the new ones may stay after it.
 */
export function withoutClosed(item: TestItem, rowLines: readonly LineId[], draft: Draft, draftLines: readonly LineId[], what: string, chosen: number): Step {
  const row = draftOf(item);
  if (!lined(draft)) {
    // The gaps stand in the text: with another number of them the text goes back too.
    return { draft: { ...row, stem: draft.kind === 'cloze' ? row.stem : draft.stem, stemPictures: draft.stemPictures, code: draft.code, explanation: draft.explanation, points: draft.points }, lines: [] };
  }
  const now = read(draft, draftLines);
  const old = read(row, rowLines).map((line) => now.find((own) => own.id === line.id) ?? line);
  const rightWas = row.correct.map((at) => rowLines[at]);
  // Only the marks go back, while their lines are there: how many answers there are, or the one taken off.
  if ((what === 'kind' || what === 'no_key') && rightWas.every((id) => draftLines.includes(id))) {
    return { draft: { ...draft, ...answerOf(row), correct: places(now, rightWas) }, lines: [...draftLines] };
  }
  const added = now.filter((line) => !rowLines.includes(line.id));
  const lines = what === 'removed' && chosen > 0 && old.length + added.length <= LIMITS.optionsMax ? [...old, ...added] : old;
  const right = places(lines, draft.correct.map((at) => draftLines[at]));
  const answer = draft.kind || (what !== 'kind' && right.length > 0) ? { ...answerOf(draft), correct: right } : { ...answerOf(row), correct: places(lines, rightWas) };
  return { draft: { ...draft, ...write(draft, lines), ...answer, ...extrasFor(draft, row) }, lines: lines.map((line) => line.id) };
}
