/**
 * The state of the sheet, outside React (types/sheet.ts SheetState): the page, the words of every question, what the
 * server is known to have, and what is still on its way. There is one truth — what stands on the sheet — and one record
 * of the server; what to send is always the difference of the two (outbox.ts), so an answer that was lost or came late
 * cannot lose a word. The acts are in acts.ts, the start and the meeting of two tabs in opening.ts.
 */
import type { StoredDrafts } from '../../../api/testDocs';
import { DEFAULT_TITLE, sameValue } from '../../../lib/studio/doc';
import { createSteps, type Steps } from '../../../lib/studio/history';
import { draftsToStore, splitWork, type Drafts, type Work } from '../../../lib/studio/drafts';
import { followLines, placesOf, rowTakes, type Row } from '../../../lib/studio/questionEdits';
import { begun, blankDraft, lackOf, numbersIn, sheetKind } from '../../../lib/studio/sheetModel';
import type { SheetCopies, SheetCopy } from '../../../lib/draftRescue';
import type { ItemInput, Uuid } from '../../../types/container';
import type { AskAbout, ItemPeople, SeenItem } from '../../../types/itemRule';
import type { ItemPercent } from '../../../types/quiz';
import { AI_KEY } from '../../containers/aiKey';
import { newRef, NOBODY, waitsFor, type SaveLine, type SheetDraft, type SheetHold, type SheetQuestion, type SheetState } from '../../../types/sheet';
import type { DocBlock, QuestionBlock, TestDoc } from '../../../types/testDoc';
import type { SheetServer } from './sheetServer';

export interface SheetMeta {
  testId: Uuid;
  exam: boolean;
  /** Its name in the lists. */
  listTitle: string;
  subjects: ReadonlyArray<{ id: Uuid; title: string }>;
  /** The subject of a question that stands behind no other. */
  subjectId: Uuid;
  /** A test that is nowhere yet: makes it, once, and gives its id. It is made for the first word, not for an empty question. */
  make?: () => Promise<Uuid>;
}
/** What the sheet does not show of a question and must not lose: `key`: the answer that `key_source` and `flags` speak of. */
export interface Origin extends Pick<ItemInput, 'file_no' | 'topic' | 'flags' | 'key_source'> {
  subjectId: Uuid | null;
  key: string;
}
export interface Snapshot {
  doc: TestDoc;
  drafts: ReadonlyMap<string, SheetDraft>;
}
/** The page as the server last said it has it. */
export interface Saved {
  rev: number;
  doc: TestDoc;
  drafts: Drafts;
  /** The two together, as the sheet showed them: what a meeting of two tabs starts from. */
  view: TestDoc;
  words: ReadonlyMap<string, SheetDraft>;
}
/**
 * A yes of the author: to the change that was asked about, as it was sent (`stamp`). While the question stays as it was
 * then (`draft`), the calls that finish the same change need no second yes to the same thing (`what`).
 */
interface Agreed {
  stamp: string;
  draft: SheetDraft;
  what: ReadonlySet<AskAbout>;
}

export type Core = ReturnType<typeof createCore>;
export const STEP = { typing: 2000, pause: 800 } as const;
const hourAndMinute = () => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export interface CoreOptions {
  meta: SheetMeta;
  server: SheetServer;
  copies: SheetCopies | null;
  saved: Saved;
  doc: TestDoc;
  drafts: Map<string, SheetDraft>;
  rows: Map<string, Row>;
  clock?: () => string;
}

export function createCore({ meta, server, copies, saved, doc: first, drafts: words, rows, clock = hourAndMinute }: CoreOptions) {
  let drafts = words;
  /** By the row's id: a question that comes back as a new row has met nobody. */
  const people = new Map<Uuid, ItemPeople>();
  const percents = new Map<Uuid, ItemPercent>();
  /** What a question without a row brings with it besides its words: pasted so, or deleted and now back. */
  const origins = new Map<string, Origin>();
  /** Questions taken off the page, to be put back where they stood if the server does not let them go. */
  const takenOff = new Map<string, { block: QuestionBlock; before: string | null }>();
  const holds = new Map<string, SheetHold>();
  /** New questions their author is still in: they are no rows yet, however whole they look. */
  const fresh = new Set<string>();
  const typing = new Map<string, number>();
  /** Questions whose row may differ from the sheet, and those of them whose time has come. */
  const unsent = new Set<string>();
  const due = new Set<string>();
  /** The change the server asked about, as it was sent: the same is not sent again without a yes. */
  const asked = new Map<string, string>();
  const agreed = new Map<string, Agreed>();
  const agreedGone = new Set<string>();
  /** What the server would not take at all, by question or 'page': not sent again until it is another. */
  const refused = new Map<string, { stamp: string; message: string }>();
  /** Held «changed»: the number the words here were written over, so that a page opened anew sees the same clash. */
  const clashes = new Map<string, number>();
  /** The words that were sent, a change of a question or a new one, and no answer heard. */
  const flying = new Map<string, SheetDraft>();
  /** Being deleted now. One of them brought back meanwhile may have no row any more, so its words are kept whole. */
  const leaving = new Set<string>();
  /** `sent`: the page on its way, so that a copy left behind knows its own words in what the server has. */
  const page = { dirty: false, due: false, sent: null as Work | null };
  const wire = { busy: false, offline: false, stale: false, failed: null as string | null, savedAt: null as string | null, listTitle: meta.listTitle, follows: false };
  const steps: Steps<Snapshot> = createSteps();
  const heard = new Set<() => void>();
  let pause: number | undefined;
  let wake: () => void = () => undefined;
  let toasts = 0;

  // — reading —
  const rowId = (id: string): string => rows.get(id)?.item.id ?? newRef(id);
  const peopleOf = (id: string): ItemPeople => people.get(rowId(id)) ?? NOBODY;
  /** Every question block points at the row it has now; the same page when they all do. */
  const bound = (doc: TestDoc): TestDoc => {
    let changed = false;
    const blocks = doc.blocks.map((block): DocBlock => {
      if (block.type !== 'question' || block.item_id === rowId(block.id)) return block;
      changed = true;
      return { ...block, item_id: rowId(block.id) };
    });
    return changed ? { ...doc, blocks } : doc;
  };
  const makeQuestion = (block: QuestionBlock): SheetQuestion => {
    const draft = drafts.get(block.id) ?? blankDraft('single');
    const row = rows.get(block.id);
    const hold = holds.get(block.id) ?? null;
    const lack = lackOf(draft);
    return {
      id: block.id, itemId: row?.item.id ?? null, kind: sheetKind(draft), draft, points: block.points, required: block.required, lack,
      people: peopleOf(block.id), percent: (row && percents.get(row.item.id)) ?? null, hold,
      behind: row !== undefined && (lack !== null || waitsFor(hold) !== null) && lackOf(row.draft) === null,
    };
  };
  const questionsOf = (doc: TestDoc) => new Map(doc.blocks.flatMap((block) => (block.type === 'question' ? [[block.id, makeQuestion(block)] as const] : [])));
  /** Something typed or pressed here is not on the server yet. */
  const unsettled = () => typing.size > 0 || due.size > 0 || page.dirty || wire.busy || flying.size > 0;
  const saveLine = (doc: TestDoc, numbers: ReadonlyMap<string, number>): SaveLine => {
    if (wire.stale) return { kind: 'stale' };
    for (const [id, n] of holds.size ? numbers : []) {
      const what = waitsFor(holds.get(id) ?? null);
      if (what) return { kind: 'waits', id, n, what };
    }
    const failure = refused.size ? [...refused.values()][0].message : wire.failed;
    if (failure) return { kind: 'failed', message: failure };
    if (wire.offline) return { kind: 'offline' };
    if (unsettled()) return { kind: 'saving' };
    return !doc.title && (doc.blocks.length === 0 || (meta.make && !saved.rev && !begun(doc, drafts))) ? { kind: 'empty' } : { kind: 'saved', at: wire.savedAt };
  };

  const start = bound(first);
  let state: SheetState = {
    testId: meta.testId, exam: meta.exam, listName: null, doc: start, questions: questionsOf(start), numbers: numbersIn(start), writing: 0,
    subjects: meta.subjects.length, save: { kind: 'saved', at: null }, canUndo: false, canRedo: false, toast: null, said: '', full: null,
  };
  state = { ...state, save: saveLine(start, state.numbers) };

  // — telling —
  let depth = 0;
  let news = false;
  const tellAll = () => {
    if (depth || !news) return;
    news = false;
    for (const listener of [...heard]) listener();
  };
  /** One act tells once, however many things it changes. */
  function batch<T>(act: () => T): T {
    depth += 1;
    try {
      return act();
    } finally {
      depth -= 1;
      tellAll();
    }
  }
  /** The next state: the questions named are made anew, the rest stay the same objects. */
  function publish(changed: Iterable<string> = [], patch: Partial<SheetState> = {}): void {
    const ids = new Set(changed);
    const doc = patch.doc || ids.size ? bound(patch.doc ?? state.doc) : state.doc;
    let { questions, numbers } = state;
    if (doc.blocks !== state.doc.blocks) numbers = numbersIn(doc);
    if (ids.size || doc.blocks !== state.doc.blocks) {
      questions = new Map(doc.blocks.flatMap((block) => {
        if (block.type !== 'question') return [];
        const was = state.questions.get(block.id);
        // Back on the page, with words that had not gone when it was taken off.
        if (!was && unsent.has(block.id)) due.add(block.id);
        const same = was && !ids.has(block.id) && was.points === block.points && was.required === block.required && was.itemId === (rows.get(block.id)?.item.id ?? null);
        return [[block.id, same ? was : makeQuestion(block)] as const];
      }));
    }
    const listName = wire.follows || (doc.title.trim() || DEFAULT_TITLE) === wire.listTitle ? null : wire.listTitle;
    state = { ...state, ...patch, doc, questions, numbers, listName, save: saveLine(doc, numbers), canUndo: steps.canUndo, canRedo: steps.canRedo };
    news = true;
    tellAll();
  }

  /** The line under the name after something was heard; nobody is told when it says the same. */
  function retell(): void {
    if (!sameValue(saveLine(state.doc, state.numbers), state.save)) publish();
  }

  // — time —
  /** The page and the drafts go at the next pause; a copy stays in the browser from then on. */
  function later(): void {
    window.clearTimeout(pause);
    pause = window.setTimeout(() => {
      keep();
      if (page.dirty) page.due = true;
      wake();
    }, STEP.pause);
  }
  function pageLater(): void {
    page.dirty = true;
    later();
  }
  function pageNow(): void {
    page.dirty = true;
    page.due = true;
  }

  // — writing —
  const snapshot = (): Snapshot => ({ doc: state.doc, drafts: new Map(drafts) });
  function record(key: string | null = null): void {
    steps.record(snapshot, Date.now(), key);
    // «Вернуть» of the line at the bottom takes the last step back: after a new one it would take back the wrong thing.
    if (state.toast?.back) state = { ...state, toast: null };
  }
  /** A question's words here became others. Nothing is sent by this alone. */
  function setDraft(id: string, next: SheetDraft): void {
    const was = drafts.get(id);
    if (was) followLines(was.options, next.options);
    drafts.set(id, next);
    if (rows.has(id)) unsent.add(id);
  }
  function drop(id: string): void {
    holds.delete(id);
    asked.delete(id);
    agreed.delete(id);
    clashes.delete(id);
  }
  function stopTyping(id: string): boolean {
    window.clearTimeout(typing.get(id));
    return typing.delete(id);
  }
  /** Taken off by its author, but people have met it: it stands where it stood until the question is answered. */
  function putBackBlock(doc: TestDoc, id: string): TestDoc {
    const off = takenOff.get(id);
    if (!off || doc.blocks.some((block) => block.id === id)) return doc;
    const at = off.before === null ? 0 : doc.blocks.findIndex((block) => block.id === off.before) + 1;
    const index = off.before !== null && at === 0 ? doc.blocks.length : at;
    return { ...doc, blocks: [...doc.blocks.slice(0, index), off.block, ...doc.blocks.slice(index)] };
  }
  function rememberPlace(id: string): void {
    const at = state.doc.blocks.findIndex((block) => block.id === id);
    const block = state.doc.blocks[at];
    if (block?.type === 'question') takenOff.set(id, { block, before: state.doc.blocks[at - 1]?.id ?? null });
  }

  // — what is kept where —
  /** Changes of finished questions that are not in their rows. `all`: those on their way too, for the browser's copy. */
  function edits(all: boolean): Drafts['edits'] {
    const found: Drafts['edits'] = {};
    for (const id of [...new Set(all ? [...unsent, ...leaving] : unsent)].sort((a, b) => (rowId(a) < rowId(b) ? -1 : 1))) {
      const row = rows.get(id);
      const draft = drafts.get(id);
      if (!row || !draft || !state.numbers.has(id)) continue;
      const waits = holds.has(id) || refused.has(id) || !rowTakes(row, draft);
      if (!all && !waits) continue;
      const lines = placesOf(row.draft, draft);
      found[row.item.id] = { base: clashes.get(id) ?? row.item.content_rev, draft, ...(lines ? { lines } : {}) };
    }
    return found;
  }
  const work = (all = false): Work => splitWork(state.doc, (id) => rows.has(id), (id) => drafts.get(id) ?? blankDraft('single'), edits(all), meta.testId);
  /** The browser's copy: written while something is not on the server, taken away when all of it is. */
  function keep(): void {
    if (!copies) return;
    if (!unsettled() && !refused.size && !wire.stale) {
      copies.write(null);
      return;
    }
    const { doc, drafts: rest } = work(true);
    const was: SheetCopy['was'] = {};
    for (const id of new Set([...unsent, ...flying.keys()])) {
      const row = rows.get(id);
      // Changed on both sides already: what it was written over is known by its number alone (`base` of the edit).
      was[rowId(id)] = { ...(row && !clashes.has(id) ? { draft: row.draft } : {}), ...(flying.has(id) ? { sent: flying.get(id) } : {}) };
    }
    const off = [...new Set([...rows.keys(), ...flying.keys()])].filter((id) => !state.numbers.has(id)).flatMap((id) => [rowId(id), newRef(id)]);
    copies.write({ base: { doc: saved.doc, drafts: saved.drafts }, sent: page.sent, doc: sameValue(doc, saved.doc) ? null : doc, drafts: rest, was, off });
  }

  return {
    meta, server, copies, saved, people, percents, origins, takenOff, holds, fresh, typing, unsent, due, asked, agreed, agreedGone, refused, clashes, flying, leaving, page, wire, steps, rows, heard, clock,
    get drafts() { return drafts; },
    set drafts(next: Map<string, SheetDraft>) { drafts = next; },
    get state() { return state; },
    set wake(next: () => void) { wake = next; },
    get wake() { return wake; },
    rowId, peopleOf, unsettled, batch, publish, retell, later, pageLater, pageNow, snapshot, record, setDraft, drop, stopTyping, putBackBlock, rememberPlace, work, keep,
    onPage: (id: string) => state.numbers.has(id),
    toast: (text: string, back: boolean, stay = false) => ({ id: (toasts += 1), words: text, back, stay }),
    stopPause: () => window.clearTimeout(pause),
  };
}

/** A test that is not made yet and has not a word in it. */
export const nowhere = ({ meta, saved, rows, state, drafts }: Core): boolean => meta.make !== undefined && saved.rev === 0 && rows.size === 0 && !begun(state.doc, drafts);

const keyOf = ({ options, correct, answers }: Pick<ItemInput, 'options' | 'correct' | 'answers'>) => JSON.stringify([options, correct, answers ?? []]);
export const originOf = (from: ItemInput | SeenItem, subjectId: Uuid | null): Origin => ({
  subjectId, file_no: from.file_no, topic: from.topic, flags: from.flags, key_source: from.key_source, key: keyOf(from),
});
/** A question as it is added, with what it brought along; whose answer it is is said only while the answer is the same. */
export function withOrigin(input: ItemInput, origin: Origin | undefined): ItemInput {
  if (!origin) return input;
  const { file_no, topic, flags = [], key_source } = origin;
  const same = keyOf(input) === origin.key;
  return { ...input, file_no: file_no ?? '', topic, flags: same ? flags : flags.filter((flag) => flag !== AI_KEY), ...(same && key_source ? { key_source } : {}) };
}
export const storedText = (drafts: Drafts): string => JSON.stringify(draftsToStore(drafts) satisfies StoredDrafts);
