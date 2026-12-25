/**
 * A test that is nowhere yet (/tests/new): the sheet opens at once, and the test appears in the lists with the first
 * word written in it, so that a page opened and closed leaves nothing behind. Until then the server has nothing to say.
 */
import { createContainer, setContainerKind } from '../../../api/containers';
import type { SheetCopies } from '../../../lib/draftRescue';
import { DEFAULT_TITLE } from '../../../lib/studio/doc';
import type { Uuid } from '../../../types/container';
import { NEW_TEST } from '../../test/copyTest';
import type { SheetMeta } from './sheetCore';
import type { SheetServer } from './sheetServer';

/** What it is called until it has an id of its own: in the browser's copies, and on the way to `add`. */
export const NEW_ID = 'new' as Uuid;

interface NewTest {
  meta: SheetMeta;
  server: SheetServer;
  copies: SheetCopies | null;
}
interface NewTestOptions {
  serverOf: (id: Uuid) => SheetServer;
  copiesOf: (id: Uuid) => SheetCopies | null;
  /** The test is made. */
  onMade: (id: Uuid) => void;
}

export function newTest({ serverOf, copiesOf, onMade }: NewTestOptions): NewTest {
  let real: SheetServer | null = null;
  let making: Promise<Uuid> | null = null;
  let copies = copiesOf(NEW_ID);
  const make = async (): Promise<Uuid> => {
    const created = await createContainer(DEFAULT_TITLE, null, [{ title: NEW_TEST.subject }]);
    const id = created.container_id;
    // An older database, or a lost answer: the test is made all the same, and its settings can say «Это тест» later.
    await setContainerKind(id, 'test').catch(() => undefined);
    Object.assign(meta, { testId: id, subjects: [{ id: created.subjects[0].id, title: NEW_TEST.subject }], subjectId: created.subjects[0].id });
    real = serverOf(id);
    // What was kept without a test belongs to this one now.
    copies?.write(null);
    copies?.close();
    copies = copiesOf(id);
    onMade(id);
    return id;
  };
  const meta: SheetMeta = {
    testId: NEW_ID, exam: false, listTitle: DEFAULT_TITLE, subjects: [{ id: NEW_ID, title: NEW_TEST.subject }], subjectId: NEW_ID,
    make: () => (making ??= make().catch((error) => { making = null; throw error; })),
  };
  const made = async (): Promise<SheetServer> => {
    await meta.make!();
    return real!;
  };
  return {
    meta,
    copies: copies && {
      write: (copy) => copies!.write(copy),
      left: () => copies!.left(),
      close: () => copies!.close(),
    },
    server: {
      page: async () => (real ? real.page() : null),
      rows: async (ids) => (real ? real.rows(ids) : []),
      people: async () => (real ? real.people() : { writing: 0, items: [] }),
      percents: async () => (real ? real.percents() : []),
      add: async (subjectId, inputs) => (await made()).add(subjectId === NEW_ID ? meta.subjectId : subjectId, inputs),
      save: async (doc, rev, drafts) => (await made()).save(doc, rev, drafts),
      change: async (...asked) => (await made()).change(...asked),
      remove: async (...asked) => (await made()).remove(...asked),
      rename: async (title) => (await made()).rename(title),
    },
  };
}
