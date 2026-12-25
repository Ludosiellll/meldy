/** An example of the sheet (components/studio/testkit/examples.ts) laid out on the server of memory, as if it had been saved. */
import type { SheetDraft } from '../../../../types/sheet';
import { cleanDraft, lackOf } from '../../../../lib/studio/sheetModel';
import type { DocBlock } from '../../../../types/testDoc';
import { inputOf } from '../../../containers/keys/editorModel';
import { itemFromInput } from '../../../test/buildModel';
import type { SheetExample } from '../../testkit/fakeSheet';
import type { SheetMeta } from '../sheetCore';
import type { StoredRow } from '../sheetServer';
import { memoryServer, type MemoryServer } from './memoryServer';

export const TEST_ID = '00000000-0000-4000-8000-000000000001';
const SUBJECT = '00000000-0000-4000-8000-0000000000a1';
/** Block ids of the examples are short; the server takes 8 to 24 letters. */
export const long = (id: string): string => id.padStart(8, '0');
export const rowIdOf = (id: string): string => `20000000-0000-4000-8000-${long(id).replace(/[^0-9a-f]/g, 'f').padStart(12, '0')}`;

export interface OnServer {
  server: MemoryServer;
  meta: SheetMeta;
}
/** Whole questions are rows, the others are in the drafts, as the constructor leaves them. */
export function onServer(example: SheetExample): OnServer {
  const rows: StoredRow[] = [];
  const parts: unknown[] = [];
  const blocks: DocBlock[] = [];
  let after: string | null = null;
  for (const block of example.doc.blocks) {
    const id = long(block.id);
    if (block.type !== 'question') blocks.push({ ...block, id });
    else {
      const draft: SheetDraft = example.drafts.get(block.id)!;
      if (lackOf(draft)) parts.push({ id, after, block: { type: 'question', points: block.points, required: block.required, draft } });
      else {
        const itemId = rowIdOf(block.id);
        rows.push({ ...itemFromInput(inputOf(cleanDraft(draft), String(rows.length + 1), `x:${id}`), itemId, rows.length + 1, SUBJECT, TEST_ID), content_rev: 1, import_ref: null });
        blocks.push({ ...block, id, item_id: itemId });
      }
    }
    after = id;
  }
  const empty = !example.doc.title && !blocks.length;
  const title = example.listName ?? (example.doc.title || 'Новый тест');
  const server = memoryServer({ containerId: TEST_ID, title, rows, doc: empty ? null : { ...example.doc, blocks } });
  if (parts.length && server.stored) server.stored.drafts = { v: 1, parts, edits: {} };
  for (const [id, some] of example.people ?? []) server.meet(rowIdOf(id), some);
  for (const [id, percent] of example.percents ?? []) server.percentsOf.set(rowIdOf(id), percent);
  server.writing = example.writing ?? 0;
  return { server, meta: { testId: TEST_ID, exam: example.exam ?? false, listTitle: title, subjects: [{ id: SUBJECT, title: 'Химия' }], subjectId: SUBJECT } };
}
