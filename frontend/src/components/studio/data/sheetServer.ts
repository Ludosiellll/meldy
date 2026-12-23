/**
 * The server as the sheet's data sees it (konstr/server.md): nine calls. Behind this line stands Supabase, or a server
 * made of memory in the tests, which loses answers on purpose.
 */
import { addItems, normalizeItem, run, updateContainer } from '../../../api/containers';
import { changeItem, deleteItems, fetchTestPeople } from '../../../api/itemRule';
import { itemPercents } from '../../../api/quizzes';
import { fetchTestDoc, saveTestWork, type DocSaved, type StoredDoc, type StoredDrafts } from '../../../api/testDocs';
import { rememberContainerTitle } from '../../../lib/containers/titleCache';
import { supabase } from '../../../lib/supabase';
import { TEST_ITEM_COLUMNS, type ItemInput, type ItemPatch, type TestItem, type Uuid } from '../../../types/container';
import type { ItemChange, ItemsDeletion, SeenItem, TestPeople } from '../../../types/itemRule';
import type { ItemPercent } from '../../../types/quiz';
import type { TestDoc } from '../../../types/testDoc';

/** A row with the name it was added under: 'q:' + the block of a question this constructor made. */
export type StoredRow = SeenItem & { import_ref: string | null };

export interface SheetServer {
  page: () => Promise<StoredDoc | null>;
  /** The questions of the test, or those of them. */
  rows: (ids?: readonly Uuid[]) => Promise<StoredRow[]>;
  people: () => Promise<TestPeople>;
  percents: () => Promise<ItemPercent[]>;
  change: (id: Uuid, patch: ItemPatch, yes: boolean, seen: number) => Promise<ItemChange>;
  add: (subjectId: Uuid, inputs: ItemInput[]) => Promise<Array<{ ref: string; id: Uuid }>>;
  remove: (ids: Uuid[], yes: boolean) => Promise<ItemsDeletion>;
  save: (doc: TestDoc | null, rev: number, drafts: StoredDrafts | null) => Promise<DocSaved>;
  rename: (title: string) => Promise<void>;
}

/** PostgREST gives at most a thousand rows; an address holds about a hundred ids. */
const ROWS_AT_ONCE = 1000;
const IDS_AT_ONCE = 100;
const rowOf = (raw: Record<string, unknown>): StoredRow | null => {
  const item = normalizeItem(raw);
  return item && { ...item, content_rev: Number(raw.content_rev), import_ref: typeof raw.import_ref === 'string' ? raw.import_ref : null };
};
const records = (raw: unknown): Array<Record<string, unknown>> => (Array.isArray(raw) ? raw : []);

/** `known`: rows the page has read already; those that have not changed since are not read twice. */
export function sheetServer(containerId: Uuid, known: () => Iterable<TestItem>): SheetServer {
  const marks = async () => {
    const all: Array<Record<string, unknown>> = [];
    for (let from = 0; ; from += ROWS_AT_ONCE) {
      const page = records(await run(supabase.from('test_items').select('id, content_rev, import_ref, updated_at, position').eq('container_id', containerId).order('id').range(from, from + ROWS_AT_ONCE - 1)));
      all.push(...page);
      if (page.length < ROWS_AT_ONCE) return all;
    }
  };
  const read = async (ids: readonly Uuid[]): Promise<StoredRow[]> => {
    const rows: StoredRow[] = [];
    for (let from = 0; from < ids.length; from += IDS_AT_ONCE) {
      const page = records(await run(supabase.from('test_items').select(`${TEST_ITEM_COLUMNS}, content_rev, import_ref`).eq('container_id', containerId).in('id', ids.slice(from, from + IDS_AT_ONCE))));
      rows.push(...page.flatMap((raw) => rowOf(raw) ?? []));
    }
    return rows;
  };
  return {
    page: () => fetchTestDoc(containerId),
    rows: async (ids) => {
      if (ids) return read(ids);
      const had = new Map([...known()].map((item) => [item.id, item]));
      const rows: StoredRow[] = [];
      const wanted: Uuid[] = [];
      for (const mark of await marks()) {
        const item = had.get(mark.id as Uuid);
        // The number of the change belongs to these very words only while the row was not written since.
        if (item && item.updated_at !== '' && item.updated_at === mark.updated_at) rows.push(...[rowOf({ ...item, ...mark })].flatMap((row) => row ?? []));
        else wanted.push(mark.id as Uuid);
      }
      return wanted.length ? [...rows, ...(await read(wanted))] : rows;
    },
    people: () => fetchTestPeople(containerId),
    percents: () => itemPercents(containerId),
    change: async (id, patch, yes, seen) => {
      const answer = await changeItem(id, patch, { yes, seen });
      // The row comes as the table keeps it; the page reads its rows one way only.
      const row = 'row' in answer && answer.row ? rowOf(answer.row as unknown as Record<string, unknown>) : null;
      return row ? ({ ...answer, row } as ItemChange) : answer;
    },
    add: async (subjectId, inputs) => (await addItems(subjectId, inputs)).flatMap((batch) => batch.items),
    remove: (ids, yes) => deleteItems(containerId, ids, yes),
    save: (doc, rev, drafts) => saveTestWork(containerId, doc, rev, drafts),
    rename: async (title) => {
      await updateContainer(containerId, { title });
      rememberContainerTitle(containerId, title);
    },
  };
}
