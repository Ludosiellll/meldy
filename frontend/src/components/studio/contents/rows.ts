/**
 * The contents as a list of rows (types/sheet.ts ContentsRow), without a screen: the pages of the test, its headings,
 * its questions; what a search leaves of them; where a dragged row lands. The list draws only the rows in view, so all
 * of them are counted at once, for 2000 questions too.
 */
import type { ContentsRow, SheetState } from '../../../types/sheet';
import { oneLine } from '../../../lib/studio/basics';
import { pageRanges, pageTitle } from '../../../lib/studio/pages';
import type { DocBlock } from '../../../types/testDoc';

/** A test shorter than this is seen at a glance: no column, no button (DESIGN §3). */
export const CONTENTS_FROM = 10;
/** No more rows than this stand in the page at once, whatever the length of the test. */
export const ROWS_DRAWN = 40;

export interface ContentsFilter {
  /** A number or words. */
  find: string;
  /** Only the questions that are not finished. */
  unfinished: boolean;
  /** The pages folded away, by foldKey. */
  shut: ReadonlySet<string>;
}
export const NO_FILTER: ContentsFilter = { find: '', unfinished: false, shut: new Set() };

/** A page is remembered by the block it starts with, so that a page put before it does not fold another one. */
export const foldKey = (blocks: readonly DocBlock[], start: number): string => (start === 0 ? 'first' : blocks[start].id);

/** The page that holds this block, as foldKey remembers it. */
export function foldOf(blocks: readonly DocBlock[], id: string): string {
  let start = Math.max(0, blocks.findIndex((block) => block.id === id));
  while (start > 0 && blocks[start].type !== 'page') start -= 1;
  return foldKey(blocks, start);
}

const plain = (words: string): string => oneLine(words).trim();
/** «Ёлка» is found by «елка». */
const forSearch = (words: string): string => plain(words).toLowerCase().replace(/ё/g, 'е');

type Source = Pick<SheetState, 'doc' | 'questions' | 'numbers'>;

export function contentsRows({ doc, questions, numbers }: Source, { find, unfinished, shut }: ContentsFilter): ContentsRow[] {
  const wanted = forSearch(find);
  const ranges = pageRanges(doc.blocks);
  const whole = !wanted && !unfinished;
  const withPages = whole && ranges.length > 1;
  const rows: ContentsRow[] = [];
  ranges.forEach((range, page) => {
    const folded = withPages && shut.has(foldKey(doc.blocks, range.start));
    // A cover before the first «Новая страница» is the head of the sheet, not a page of questions.
    const named = withPages && !(range.end - range.start === 1 && doc.blocks[range.start].type === 'cover');
    const head: Extract<ContentsRow, { kind: 'page' }> | null = named ? { kind: 'page', page, title: pageTitle(doc.blocks, range), questions: 0, shut: folded } : null;
    if (head) rows.push(head);
    for (let at = range.start; at < range.end; at += 1) {
      const block = doc.blocks[at];
      if (block.type === 'heading') {
        if (whole && !folded) rows.push({ kind: 'heading', id: block.id, words: plain(block.text) });
        continue;
      }
      const one = questions.get(block.id);
      if (!one) continue;
      if (head) head.questions += 1;
      if (folded) continue;
      const n = numbers.get(block.id) ?? 0;
      if (unfinished && !one.lack) continue;
      if (wanted && String(n) !== wanted && !forSearch(one.draft.stem).includes(wanted)) continue;
      rows.push({ kind: 'question', id: block.id, n, words: plain(one.draft.stem), lack: one.lack });
    }
  });
  // «12» is question 12 first of all, and only then the questions with a 12 in their words.
  const exact = /^\d+$/.test(wanted) ? rows.findIndex((row) => row.kind === 'question' && String(row.n) === wanted) : -1;
  if (exact > 0) rows.unshift(...rows.splice(exact, 1));
  return rows;
}

export const rowKey = (row: ContentsRow): string => (row.kind === 'page' ? `page:${row.page}` : row.id);

export function unfinishedCount(questions: SheetState['questions']): number {
  let count = 0;
  for (const one of questions.values()) if (one.lack) count += 1;
  return count;
}

/** The rows to draw: the `seen` ones from `first` on and a few around them, so that a scroll finds them ready. */
export function rowsInView(length: number, first: number, seen: number): { from: number; to: number } {
  const shown = seen + 1;
  const around = Math.max(1, Math.min(6, Math.floor((ROWS_DRAWN - shown) / 2)));
  const start = Math.max(0, Math.min(first, length - shown));
  return { from: Math.max(0, start - around), to: Math.min(length, start + shown + around) };
}

/**
 * Where a row dropped before `rows[gap]` goes: the index among the blocks left without it (SheetData.move). It stands
 * right after the row above; under the name of a folded page it becomes the last of that page. Null: it stays.
 */
export function dropIndex(blocks: readonly DocBlock[], rows: readonly ContentsRow[], id: string, gap: number): number | null {
  const from = blocks.findIndex((block) => block.id === id);
  if (from < 0) return null;
  const above = rows[gap - 1];
  let to = 0;
  if (above?.kind === 'page') {
    const { start, end } = pageRanges(blocks)[above.page];
    // The first page may have no «Новая страница» of its own; the head of the sheet stays above everything.
    const opens = blocks[start]?.type === 'page' || blocks[start]?.type === 'cover';
    to = above.shut ? end : start + (opens ? 1 : 0);
  } else if (above) to = blocks.findIndex((block) => block.id === above.id) + 1;
  else if (blocks[0]?.type === 'cover') to = 1;
  if (to > from) to -= 1;
  return to === from ? null : to;
}
