/**
 * The client's own reading of the server's one rule for a question people have met (public.container_item_update,
 * migration 20261223120000_constructor_drafts: lines_map, item_change, item_change_held). The server decides; this twin
 * is for what cannot wait for it — «Править текстом» says what will happen before anything is sent — and for the fake
 * server of the tests. What «Вернуть прежний ответ» puts back is here too: only what was asked about, never the words.
 */
import type { SheetDraft, SheetHold } from '../../types/sheet';
import type { ItemPeople } from '../../types/itemRule';
import { formsOf, numbersOf, optionTexts, rightItems } from '../../components/containers/keys/editorModel';
import { gapCount } from '../kinds/cloze';
import { shortNorm } from '../kinds/norm';
import { cleanDraft, sharedOf, sheetKind, wordsOf } from './sheetModel';

/** old index → new index, null: the line is gone. */
export type LinesMap = Array<number | null>;

/**
 * Where each old line went. Lines are known by their words, in their own place before any other, exactly before without
 * case and spaces; as many unknown on both sides are the same lines corrected. Null: it cannot be told.
 */
export function linesMap(was: readonly string[], now: readonly string[]): LinesMap | null {
  const map: LinesMap = was.map(() => null);
  const free = new Set(now.keys());
  const norm = [was, now].map((list) => list.map(shortNorm));
  for (const [a, b] of [[was, now], norm] as Array<[readonly string[], readonly string[]]>) {
    for (const anywhere of [false, true]) {
      a.forEach((line, i) => {
        if (map[i] !== null) return;
        const j = [...free].find((at) => b[at] === line && (anywhere || at === i));
        if (j === undefined) return;
        map[i] = j;
        free.delete(j);
      });
    }
  }
  const lost = map.flatMap((at, i) => (at === null ? [i] : []));
  if (lost.length === free.size) {
    const left = [...free].sort((x, y) => x - y);
    lost.forEach((i, k) => { map[i] = left[k]; });
  } else if (lost.length && free.size) return null;
  return map;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const moved = (map: LinesMap | null) => (map ?? []).some((at, i) => at !== i);
const ascending = (list: ReadonlyArray<number | null>) => [...list].map((at) => at ?? -1).sort((a, b) => a - b);
const words = (list: readonly string[]) => [...new Set(list.map(shortNorm))].sort();

/** The key as the database's guard compares it: another one starts the question again for those who learn it. */
function keyStamp(draft: SheetDraft): unknown {
  switch (sheetKind(draft)) {
    case 'single': case 'multiple': case 'truefalse': return [draft.options.length, ascending(draft.correct)];
    case 'short': return words(formsOf(draft.forms));
    case 'number': return [[...new Set(numbersOf(draft.numbers ?? '').map(Number))].sort((a, b) => a - b), Number((draft.tolerance ?? '').replace(',', '.')) || 0, shortNorm(draft.unit ?? '').replace(/ /g, '')];
    case 'order': return optionTexts(draft).map(shortNorm);
    case 'match': return [optionTexts(draft).map(shortNorm), rightItems(draft).map(shortNorm)];
    case 'cloze': return (draft.gaps ?? []).map((gap) => words(formsOf(gap)));
    case 'essay': return null;
  }
}

type Shape = 'kind' | 'count' | 'added' | 'removed' | 'moved' | null;
interface Change {
  shape: Shape;
  score: 'key' | 'partial' | null;
  /** Those who learn the question would start it again. */
  resets: boolean;
  /** Where the lines (a match: its left ones) and the right-hand lines of a match went. */
  left: LinesMap | null;
  right: LinesMap | null;
}

/** What a change of a question is. Both drafts as they are sent (cleanDraft). */
export function changeOf(was: SheetDraft, now: SheetDraft): Change {
  const kind = sheetKind(now);
  const rowKind = (draft: SheetDraft) => (sheetKind(draft) === 'truefalse' ? 'single' : sheetKind(draft));
  if (rowKind(was) !== rowKind(now)) return { shape: 'kind', score: null, resets: true, left: null, right: null };
  const choice = ['single', 'multiple', 'truefalse'].includes(kind);
  const lined = choice || kind === 'order' || kind === 'match';
  const left = lined ? linesMap(optionTexts(was), optionTexts(now)) : [];
  const right = kind === 'match' ? linesMap(rightItems(was), rightItems(now)) : [];
  const resets = !same(keyStamp(was), keyStamp(now));
  const sizes = (draft: SheetDraft) => [choice || !lined ? 0 : draft.options.length, kind === 'match' ? rightItems(draft).length : kind === 'cloze' ? (draft.gaps ?? []).length : 0];
  if (!left || !same(sizes(was), sizes(now))) return { shape: 'count', score: null, resets, left, right };
  const shape: Shape = left.includes(null) ? 'removed' : lined && now.options.length > was.options.length ? 'added' : moved(left) || moved(right) ? 'moved' : null;
  const key = choice ? !same(ascending(was.correct.map((at) => left[at])), ascending(now.correct))
    : kind === 'order' ? shape === 'moved'
    : kind === 'match' ? left.some((at, i) => at !== right?.[i])
    : resets;
  return { shape, score: key ? 'key' : Boolean(was.partial) !== Boolean(now.partial) ? 'partial' : null, resets, left, right };
}

/** What the server will answer; null: saved. `chosenOf`: how many people chose that option (only the server knows). */
export function foresee(was: SheetDraft, now: SheetDraft, people: ItemPeople, chosenOf: (option: number) => number = () => 0): Exclude<SheetHold, { status: 'changed' }> | null {
  const change = changeOf(cleanDraft(was), cleanDraft(now));
  const { shape, score, left } = change;
  const chosen = shape === 'removed' ? (left ?? []).reduce<number>((sum, at, i) => sum + (at === null ? chosenOf(i) : 0), 0) : 0;
  const counts = { ...people, members: change.resets ? people.members : 0 };
  if (shape && (people.writing > 0 || ((shape === 'kind' || shape === 'count') && people.answered > 0) || chosen > 0)) return { status: 'closed', what: shape, chosen, ...counts };
  if (score && people.answered + people.writing > 0) return { status: 'ask', what: score, ...counts };
  return counts.members > 0 ? { status: 'ask', what: 'members', ...counts } : null;
}

/** The make of the row under the words of the sheet: a closed change taken back. */
export function putBackShape(now: SheetDraft, row: SheetDraft): SheetDraft {
  const next: SheetDraft = { ...sharedOf(now), ...wordsOf(row), aside: now.aside };
  // The gaps stand in the text: with another number of them the text goes back too.
  return row.kind === 'cloze' && gapCount(now.stem) !== gapCount(row.stem) ? { ...next, stem: row.stem } : next;
}

/** «Вернуть прежний ответ», «Вернуть как было»: only what was asked about. Lines corrected meanwhile keep their words. */
export function putBack(now: SheetDraft, row: SheetDraft, what: 'key' | 'partial' | 'members'): SheetDraft {
  if (what === 'partial') return { ...now, partial: row.partial };
  if (what === 'members') return putBackShape(now, row);
  const kind = sheetKind(now);
  if (kind === 'short') return { ...now, forms: row.forms };
  if (kind === 'number') return { ...now, numbers: row.numbers, tolerance: row.tolerance, unit: row.unit };
  if (kind === 'cloze') return { ...now, gaps: row.gaps, partial: row.partial };
  const { left, right } = changeOf(cleanDraft(row), cleanDraft(now));
  const at = (map: LinesMap | null, i: number) => map?.[i] ?? null;
  const clean = cleanDraft(now);
  if (kind === 'order' || kind === 'match') {
    const rights = rightItems(clean);
    const back = row.options.map((_, i) => at(left, i));
    const backRight = kind === 'match' ? rightItems(row).map((_, i) => at(right, i)) : [];
    if ([...back, ...backRight].includes(null)) return putBackShape(now, row);
    const options = back.map((i) => clean.options[i as number]);
    if (kind === 'order') return { ...now, options, partial: row.partial };
    const all = backRight.map((i) => rights[i as number]);
    return { ...now, options, rights: all.slice(0, options.length), extras: all.slice(options.length), partial: row.partial };
  }
  // A choice: the marks go to where their lines stand now, among the empty ones too.
  const place = now.options.flatMap((option, i) => (option.text.trim() || option.pictures.length ? [i] : []));
  const correct = row.correct.map((i) => at(left, i)).map((i) => (i === null ? null : place[i] ?? null));
  return correct.includes(null) ? putBackShape(now, row) : { ...now, correct: correct as number[], partial: row.partial };
}
