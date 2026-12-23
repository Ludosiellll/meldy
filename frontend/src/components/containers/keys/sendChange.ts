/**
 * A change of a saved question on its way through the server's rule (api/itemRule.ts): what «Вопросы и ключи» and «Ключ
 * неверный?» send. Nobody is asked here: a change that waits for the author, or is not possible, comes back as `hold`
 * with what was saved before it. Another tab's change of other fields is taken in quietly; of the same ones it waits too.
 */
import { changeItem } from '../../../api/itemRule';
import type { ItemKeyPatch } from '../../../api/containers';
import type { ItemChange, SeenItem } from '../../../types/itemRule';
import type { TestItem } from '../../../types/container';
import { draftOf, patchedRow, patchOf, type Draft } from './editorModel';
import { flagsAfter } from '../aiKey';
import { matchLines, saveSteps, type LineId } from './changeSteps';

export type RuleHold = Extract<ItemChange, { status: 'ask' | 'closed' }>;
export type Hold = RuleHold | { status: 'changed'; row: SeenItem };
export type Saved = Extract<ItemChange, { status: 'saved' }>;
/** What the author has said yes to, with how many had answered: the same question is not asked twice in one save. */
export type Agreed = ReadonlyMap<string, number>;
export const agreedTo = (agreed: Agreed, hold: RuleHold): Agreed => new Map([...agreed, [hold.what, Math.max(hold.answered, agreed.get(hold.what) ?? 0)]]);
/** A yes about the answer or the points for a part of it, while somebody had answered: their points have changed. */
export const recounted = (agreed: Agreed): boolean => Math.max(agreed.get('key') ?? 0, agreed.get('partial') ?? 0) > 0;

/** The number of the row's last change, when the page has it: another tab's work is seen by it. */
const seenOf = (row: TestItem): number | null => (row as Partial<SeenItem>).content_rev ?? null;

async function ask(row: TestItem, patch: ItemKeyPatch, agreed: Agreed): Promise<ItemChange> {
  const first = await changeItem(row.id, patch, { yes: false, seen: seenOf(row) });
  return first.status === 'ask' && agreed.has(first.what) ? changeItem(row.id, patch, { yes: true, seen: seenOf(row) }) : first;
}

/** The row on the page after a save, as it was sent. (An answer that brings a row has more in it: another tab's changes.) */
function savedRow(row: TestItem, patch: ItemKeyPatch, saved: Saved): TestItem {
  const next: SeenItem = { ...row, ...patchedRow(patch, saved.rev), content_rev: saved.content_rev, flags: flagsAfter(row.flags, saved.ai_key) };
  if (patch.points !== undefined) next.points = saved.points ?? patch.points;
  return next;
}

// ─────────────────────────────────────────────── two tabs

/** What belongs together: a right answer means nothing without its options. */
const TOGETHER: ReadonlyArray<ReadonlyArray<keyof Draft>> = [
  ['kind', 'short', 'options', 'correct', 'multiple', 'forms', 'numbers', 'tolerance', 'unit', 'rights', 'extras', 'gaps', 'partial', 'sampleKey'],
  ['stem'], ['stemPictures'], ['code'], ['keepOrder'], ['explanation'], ['points'], ['materialIds'],
];
const differs = (fields: ReadonlyArray<keyof Draft>, a: Draft, b: Draft) => fields.some((field) => JSON.stringify(a[field] ?? null) !== JSON.stringify(b[field] ?? null));

/** The author's draft over the row another tab has saved; `both`: some of it was changed in both. */
export function mergeDraft(was: TestItem, theirs: TestItem, mine: Draft): { draft: Draft; both: boolean } {
  const [from, there] = [draftOf(was), draftOf(theirs)];
  const groups = mine.kind === 'cloze' ? [[...TOGETHER[0], 'stem' as const], ...TOGETHER.slice(2)] : TOGETHER;
  let draft = mine;
  let both = false;
  for (const fields of groups) {
    if (!differs(fields, there, from)) continue;
    if (differs(fields, mine, from)) both = both || differs(fields, mine, there);
    else draft = { ...draft, ...Object.fromEntries(fields.map((field) => [field, there[field]])) };
  }
  return { draft, both };
}

// ─────────────────────────────────────────────── one change on a card

export interface Changed {
  row: TestItem;
  /** null: it waits, nothing was saved. */
  saved: Saved | null;
  hold: Hold | null;
}

/** A right answer chosen on the card, or in «Ключ неверный?»: one call. */
export async function changeKey(item: TestItem, patch: ItemKeyPatch, agreed: Agreed = new Map()): Promise<Changed> {
  let row = item;
  for (;;) {
    const answer = await ask(row, patch, agreed);
    if (answer.status === 'saved') return { row: answer.row ?? savedRow(row, patch, answer), saved: answer, hold: null };
    // Their options may stand elsewhere, so the same number may be another line: only an untouched answer goes on.
    if (answer.status !== 'changed' || seenOf(row) === answer.row.content_rev || differs(TOGETHER[0], draftOf(row), draftOf(answer.row))) return { row, saved: null, hold: answer };
    row = answer.row;
  }
}

/** The same right answer in the row of another tab: its lines by their words. Null: they are not all there. */
export function keyIn(was: TestItem, theirs: TestItem, patch: ItemKeyPatch): ItemKeyPatch | null {
  if (was.kind !== theirs.kind) return null;
  if (!patch.correct) return patch;
  const correct = patch.correct.map((at) => theirs.options.indexOf(was.options[at]));
  return correct.includes(-1) ? null : { ...patch, correct: correct.sort((a, b) => a - b) };
}

// ─────────────────────────────────────────────── «Сохранить» in the editor

/** The question in the editor: the row the page has, the draft, and which line of one is which of the other. */
export interface Editing {
  row: TestItem;
  rowLines: LineId[];
  draft: Draft;
  lines: LineId[];
}
export interface Sent {
  /** Where the editing stands now: what was saved is in `row`. */
  now: Editing;
  /** The answers of the calls that were saved. */
  saved: Saved[];
  /** What stopped it; null: everything is saved. 'people': the rule cannot be asked, see saveSteps. */
  hold: Hold | 'people' | null;
}

/** More calls than any question needs (three, and as many again for other tabs): an answer that never settles stops. */
const MOST_CALLS = 12;

/**
 * Saves the draft call by call. `onRow` hears of each row the server has: after a save, or another tab's (saved: null),
 * so a page left half-way still shows what is saved.
 */
export async function saveDraft(start: Editing, agreed: Agreed, fresh: () => LineId, onRow: (now: Editing, saved: Saved | null) => void): Promise<Sent> {
  let now = start;
  const saved: Saved[] = [];
  for (let calls = 0; calls < MOST_CALLS; calls += 1) {
    const steps = saveSteps(now.row, now.rowLines, now.draft, now.lines);
    if (!steps) return { now, saved, hold: 'people' };
    const next = steps.map((step) => ({ step, patch: patchOf(now.row, step.draft) })).find((one) => one.patch);
    if (!next?.patch) return { now, saved, hold: null };
    const answer = await ask(now.row, next.patch, agreed);
    if (answer.status === 'saved') {
      saved.push(answer);
      const as = { ...now, row: savedRow(now.row, next.patch, answer), rowLines: next.step.lines };
      now = answer.row ? overTheirs(as, answer.row, fresh) : as;
      onRow(now, answer);
      continue;
    }
    if (answer.status !== 'changed') return { now, saved, hold: answer };
    const { draft, both } = mergeDraft(now.row, answer.row, now.draft);
    if (both) return { now, saved, hold: answer };
    now = overTheirs(now, answer.row, fresh, draft);
    onRow(now, null);
  }
  throw new Error('a question that keeps changing');
}

/** The author's words over the row of another tab («Оставить моё»): what they did not touch comes from there. */
export function overTheirs(now: Editing, theirs: TestItem, fresh: () => LineId, draft = mergeDraft(now.row, theirs, now.draft).draft): Editing {
  const rowLines = matchLines(draftOf(now.row), now.rowLines, draftOf(theirs), fresh);
  return { row: theirs, rowLines, draft, lines: draft.options === now.draft.options ? now.lines : rowLines };
}
