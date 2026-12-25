/**
 * The data side of the sheet without a server (types/sheet.ts SheetData): for the tests of the sheet, the contents, the
 * look and the frame, and for looking at them in a browser. It keeps the promises of the interface — the same object
 * until something changes, one act one step, words judged when their line is left — and answers a change of a question
 * by the server's rule (lib/studio/changeRule.ts). `server` is the other side: people who write, another tab, no network.
 */
import { applyFix } from '../../../lib/studio/checker';
import { foresee, putBack, putBackShape } from '../../../lib/studio/changeRule';
import { DEFAULT_TITLE, insertBlock, moveBlock, newBlock, newId, removeBlock, replaceBlock } from '../../../lib/studio/doc';
import { fitPages, pagesBySubject, pagesFit } from '../../../lib/studio/pages';
import { blankDraft, blankPart, cleanDraft, lackOf, numbersIn, refusal, sheetDraft, sheetKind, tidyDraft, withHead } from '../../../lib/studio/sheetModel';
import { templateDoc } from '../../../lib/studio/templates';
import type { ItemInput, TestItem } from '../../../types/container';
import type { ItemPeople } from '../../../types/itemRule';
import { isNewRef, newRef, NOBODY, waitsFor, type ReadyAdded, type SheetData, type SheetDraft, type SheetFull, type SheetHold, type SheetPage, type SheetQuestion, type SheetState, type SheetToast } from '../../../types/sheet';
import { DOC_MAX_BLOCKS, type DocBlock, type QuestionBlock, type TestDoc } from '../../../types/testDoc';
import { inputOf } from '../../containers/keys/editorModel';
import { itemFromInput } from '../../test/buildModel';
import { RULE, sheetWords } from '../copySheet';

export interface FakePeople extends ItemPeople {
  /** How many chose each option: which of them may still go. */
  picked: number[];
}
/** A test to open: testkit/examples.ts. */
export interface SheetExample {
  doc: TestDoc;
  /** By block id, every question of the page; the complete ones are rows already. */
  drafts: ReadonlyMap<string, SheetDraft>;
  exam?: boolean;
  listName?: string;
  people?: ReadonlyMap<string, Partial<FakePeople>>;
  percents?: ReadonlyMap<string, number>;
  writing?: number;
  /** The subject of a question by its block, in a test of several. */
  subjects?: ReadonlyMap<string, string>;
}
interface FakeOptions {
  /** How long the server thinks, ms. 0: it answers before the act returns. */
  pause?: number;
  clock?: () => string;
}
/** What a test does on the other side of the wire. */
export interface FakeServer {
  /** The last complete version of a question. */
  row: (id: string) => SheetDraft | null;
  /** Somebody writes or has answered. */
  people: (id: string, people: Partial<FakePeople>) => void;
  writing: (n: number) => void;
  online: (on: boolean) => void;
  /** The question changed in another tab. */
  otherTab: (id: string, change: (draft: SheetDraft) => SheetDraft) => void;
  /** The ids that were sent, in their order. */
  sent: string[];
}
export interface FakeSheet extends SheetData {
  server: FakeServer;
}

const TYPING_PAUSE = 2000;
const STEP_PAUSE = 1000;
const TEST = 'test-1';
const itemId = (id: string) => `item-${id}`;
type Snapshot = { doc: TestDoc; drafts: Map<string, SheetDraft> };

export function createFakeSheet(example: SheetExample, { pause = 0, clock = () => '14:32' }: FakeOptions = {}): FakeSheet {
  const { exam = false } = example;
  const words = sheetWords(exam);
  let drafts = new Map(example.drafts);
  const rows = new Map([...drafts].filter(([, draft]) => !lackOf(draft)).map(([id, draft]) => [id, cleanDraft(draft)]));
  const people = new Map<string, FakePeople>([...(example.people ?? [])].map(([id, some]) => [id, { ...NOBODY, picked: [], ...some }]));
  const holds = new Map<string, SheetHold>();
  const bound = (doc: TestDoc): TestDoc => ({ ...doc, blocks: doc.blocks.map((block) => (block.type === 'question' ? { ...block, item_id: rows.has(block.id) ? itemId(block.id) : newRef(block.id) } : block)) });

  const past: Snapshot[] = [];
  const future: Snapshot[] = [];
  let step = { key: null as string | null, at: 0 };
  let online = true;
  let sending: number | null = null;
  let savedAt: string | null = null;
  let toasts = 0;
  const queue = new Set<string>();
  const typing = new Map<string, number>();
  const waiting: Array<() => void> = [];
  const heard = new Set<() => void>();
  const items = new WeakMap<SheetDraft, TestItem>();
  let pages: { seen: SheetPage; written: SheetPage } | null = null;

  const makeQuestion = (block: QuestionBlock): SheetQuestion => {
    const draft = drafts.get(block.id) ?? blankDraft('single');
    const row = rows.has(block.id);
    const hold = holds.get(block.id) ?? null;
    const lack = lackOf(draft);
    const { shown, answered, writing, members } = people.get(block.id) ?? NOBODY;
    const percent = example.percents?.get(block.id);
    return {
      id: block.id, itemId: row ? itemId(block.id) : null, kind: sheetKind(draft), draft, points: block.points, required: block.required, lack, hold,
      people: { shown, answered, writing, members },
      percent: percent === undefined ? null : { item_id: itemId(block.id), shown: answered, credit: (answered * percent) / 100 },
      behind: row && (lack !== null || waitsFor(hold) !== null),
    };
  };
  const untouched = (doc: TestDoc) => !doc.title && doc.blocks.length === 0;
  const questionsOf = (doc: TestDoc) => new Map(doc.blocks.flatMap((block) => (block.type === 'question' ? [[block.id, makeQuestion(block)] as const] : [])));

  const first = bound(example.doc);
  let state: SheetState = {
    testId: TEST, exam, listName: example.listName ?? null, doc: first, questions: questionsOf(first), numbers: numbersIn(first), writing: example.writing ?? 0,
    subjects: new Set(example.subjects?.values()).size || 1, save: untouched(first) ? { kind: 'empty' } : { kind: 'saved', at: null }, canUndo: false, canRedo: false, toast: null, said: '', full: null,
  };
  const people0 = (id: string): FakePeople => {
    const own = people.get(id) ?? { ...NOBODY, picked: [] };
    return state.writing && rows.has(id) ? { ...own, writing: Math.max(own.writing, state.writing) } : own;
  };

  /** The next state: the questions named are made anew, the rest stay the same objects. */
  function publish(changed: Iterable<string> = [], patch: Partial<SheetState> = {}) {
    const doc = patch.doc ?? state.doc;
    const ids = new Set(changed);
    let { questions, numbers } = state;
    if (doc !== state.doc) pages = null;
    if (doc.blocks !== state.doc.blocks) numbers = numbersIn(doc);
    if (ids.size || doc.blocks !== state.doc.blocks) {
      questions = new Map(doc.blocks.flatMap((block) => {
        if (block.type !== 'question') return [];
        const was = state.questions.get(block.id);
        const same = was && !ids.has(block.id) && was.points === block.points && was.required === block.required;
        return [[block.id, same ? was : makeQuestion(block)] as const];
      }));
      pages = null;
    }
    const held = [...numbers].find(([id]) => waitsFor(holds.get(id) ?? null));
    const save: SheetState['save'] = held ? { kind: 'waits', id: held[0], n: held[1], what: waitsFor(holds.get(held[0]) ?? null)! }
      : !online && (queue.size || state.save.kind === 'offline') ? { kind: 'offline' }
      : sending !== null ? { kind: 'saving' }
      : untouched(doc) ? { kind: 'empty' } : { kind: 'saved', at: savedAt };
    state = { ...state, ...patch, doc, questions, numbers, save, canUndo: past.length > 0, canRedo: future.length > 0 };
    for (const listener of [...heard]) listener();
  }

  // — the history —
  function record(key: string | null = null) {
    const at = Date.now();
    if (state.toast?.back) state = { ...state, toast: null };
    if (key !== null && key === step.key && at - step.at < STEP_PAUSE) { step.at = at; return; }
    past.push({ doc: state.doc, drafts: new Map(drafts) });
    future.length = 0;
    step = { key, at };
  }
  function travel(from: Snapshot[], to: Snapshot[]) {
    const there = from.pop();
    if (!there) return;
    to.push({ doc: state.doc, drafts });
    const changed = [...there.drafts].filter(([id, draft]) => drafts.get(id) !== draft).map(([id]) => id);
    drafts = there.drafts;
    step = { key: null, at: 0 };
    for (const id of changed) holds.delete(id);
    const doc = bound(there.doc);
    publish(changed, { doc, toast: null, full: null });
    send(changed);
  }

  // — the server —
  function send(ids: Iterable<string> = []) {
    for (const id of ids) queue.add(id);
    if (pause === 0) { arrive(); return; }
    sending ??= window.setTimeout(arrive, pause);
    publish();
  }
  function arrive() {
    sending = null;
    if (!online) { state = { ...state, save: { kind: 'offline' } }; publish(); return; }
    const here = new Set(state.doc.blocks.map((block) => block.id));
    for (const id of [...rows.keys()]) if (!here.has(id)) { rows.delete(id); people.delete(id); holds.delete(id); }
    // A question that is typed in again is judged when it is left again.
    const judged = [...queue].filter((id) => here.has(id) && !typing.has(id));
    queue.clear();
    for (const id of judged) settle(id);
    savedAt = clock();
    publish(judged, { doc: judged.length ? bound(state.doc) : state.doc });
    for (const done of waiting.splice(0)) done();
  }
  function settle(id: string, yes = false) {
    const draft = drafts.get(id);
    if (!draft || holds.get(id)?.status === 'changed') return;
    const row = rows.get(id);
    if (lackOf(draft)) { if (holds.get(id)?.status === 'ask') holds.delete(id); return; }
    const now = cleanDraft(draft);
    server.sent.push(id);
    const held = row ? foresee(row, now, people0(id), (option) => people0(id).picked[option] ?? 0) : null;
    if (held && !(yes && held.status === 'ask')) {
      holds.set(id, held);
      if (held.status === 'closed' && row) drafts.set(id, putBackShape(draft, row));
      return;
    }
    rows.set(id, now);
    if (holds.get(id)?.status === 'ask') holds.delete(id);
  }
  const server: FakeServer = {
    row: (id) => rows.get(id) ?? null,
    people: (id, some) => { people.set(id, { ...people0(id), ...some }); publish([id]); },
    writing: (writing) => { state = { ...state, writing }; publish([...rows.keys()]); },
    online: (on) => { online = on; if (on) send(); },
    otherTab: (id, change) => {
      const row = rows.get(id);
      const draft = drafts.get(id);
      if (!row || !draft) return;
      const theirs = change(row);
      const mine = JSON.stringify(cleanDraft(draft)) !== JSON.stringify(row);
      rows.set(id, theirs);
      if (mine) holds.set(id, { status: 'changed', theirs });
      else drafts.set(id, theirs);
      publish([id]);
    },
    sent: [],
  };

  // — the acts —
  const typed = (id: string) => {
    window.clearTimeout(typing.get(id));
    typing.set(id, window.setTimeout(() => leaveField(id), TYPING_PAUSE));
  };
  function leaveField(id: string) {
    if (!typing.has(id)) return;
    window.clearTimeout(typing.get(id));
    typing.delete(id);
    send([id]);
  }
  /** The page after a change of it, as one step. False: no room. */
  function page(doc: TestDoc, full: SheetFull, key: string | null = null): boolean {
    if (doc.blocks.length > DOC_MAX_BLOCKS && doc.blocks.length > state.doc.blocks.length) { publish([], { full: { kind: 'test' } }); return false; }
    if (!pagesFit(state.doc.blocks, doc.blocks)) { publish([], { full }); return false; }
    record(key);
    publish([], { doc, full: null });
    return true;
  }
  const toast = (text: string, back: boolean, stay = false): SheetToast => ({ id: (toasts += 1), words: text, back, stay });
  function put(made: ReadonlyArray<readonly [QuestionBlock, SheetDraft]>, index: number, instead: string | null = null, ready = false): string[] | null {
    let { doc } = state;
    if (instead) doc = removeBlock(doc, instead);
    const before = drafts;
    drafts = new Map([...drafts, ...made.map(([block, draft]) => [block.id, draft] as const)]);
    doc = { ...doc, blocks: [...doc.blocks.slice(0, index), ...made.map(([block]) => block), ...doc.blocks.slice(index)] };
    const after = drafts;
    drafts = before;
    if (!page(ready ? fitPages(doc) : doc, { kind: 'page', index })) return null;
    drafts = after;
    const ids = made.map(([block]) => block.id);
    publish(ids);
    send(ids);
    return ids;
  }
  const block = (more: Partial<QuestionBlock> = {}): QuestionBlock => {
    const id = newId();
    return { ...newBlock('question', newRef(id)), id, item_id: newRef(id), ...more };
  };
  const drafted = (input: ItemInput) => sheetDraft(itemFromInput(input, input.ref, 1, 'subject-1', TEST));
  const numberOf = (id: string) => state.numbers.get(id) ?? 0;
  function gone(id: string) {
    const at = state.doc.blocks.find((entry) => entry.id === id);
    if (!at || !page(removeBlock(state.doc, id), { kind: 'join' })) return;
    holds.delete(id);
  }

  const itemOf = (id: string, draft: SheetDraft, points: number): TestItem => {
    const kept = items.get(draft);
    if (kept) return kept;
    const made = itemFromInput(inputOf(cleanDraft(draft), String(numberOf(id)), newRef(id)), rows.has(id) ? itemId(id) : newRef(id), numberOf(id), 'subject-1', TEST);
    items.set(draft, { ...made, points });
    return items.get(draft)!;
  };
  function read() {
    if (pages) return pages;
    const asked = state.doc.blocks.filter((entry) => entry.type === 'question');
    const doc = { ...state.doc, title: state.doc.title || DEFAULT_TITLE };
    const whole = (id: string) => rows.get(id) ?? (lackOf(drafts.get(id)!) ? undefined : drafts.get(id));
    pages = {
      written: { doc, items: asked.map((entry) => itemOf(entry.id, drafts.get(entry.id)!, entry.points)) },
      seen: { doc: { ...doc, blocks: doc.blocks.filter((entry) => entry.type !== 'question' || whole(entry.id)) }, items: asked.flatMap((entry) => { const draft = whole(entry.id); return draft ? [itemOf(entry.id, draft, entry.points)] : []; }) },
    };
    return pages;
  }
  const blockOfItem = (id: string) => (isNewRef(id) ? id.slice(2) : id.slice(5));

  const data: FakeSheet = {
    server,
    get: () => state,
    subscribe: (listener) => { heard.add(listener); return () => heard.delete(listener); },
    edit: (id, change, field) => {
      const was = drafts.get(id);
      const next = was && change(was);
      if (!next || next === was) return;
      record(field ? `${id}:${field}` : null);
      drafts.set(id, next);
      if (holds.get(id)?.status === 'closed') holds.delete(id);
      if (field) typed(id);
      publish([id]);
      if (!field) send([id]);
    },
    leaveField,
    leave: (id) => {
      const draft = drafts.get(id);
      if (!draft || !state.numbers.has(id)) return;
      const tidy = tidyDraft(draft);
      const explained = holds.get(id)?.status === 'closed';
      if (explained) holds.delete(id);
      if (tidy !== draft) drafts.set(id, tidy);
      if (typing.has(id)) leaveField(id);
      else if (tidy !== draft || explained) publish([id]);
    },
    settings: (id, patch, field) => {
      const was = state.doc.blocks.find((entry) => entry.id === id);
      if (was?.type !== 'question') return;
      if (page(replaceBlock(state.doc, { ...was, ...patch }), { kind: 'move' }, field ? `${id}:${field}` : null)) send();
    },
    setPart: (part, field) => { if (page(replaceBlock(state.doc, part), { kind: 'move' }, field ? `${part.id}:${field}` : null)) send(); },
    setHead: (patch, field) => { if (page(withHead(state.doc, patch), { kind: 'move' }, field ? `head:${field}` : null)) send(); },
    change: (change, key = null) => { const next = change(state.doc); if (next !== state.doc && page(next, { kind: 'move' }, key)) send(); },
    nameInList: () => publish([], { listName: null }),

    addQuestion: (kind, index) => put([[block(), blankDraft(kind)]], index)?.[0] ?? null,
    addPart: (type, index) => {
      const part = blankPart(type);
      if (!page(insertBlock(state.doc, part, index), { kind: 'page', index })) return null;
      send();
      return part.id;
    },
    addReady: (inputs, index, instead = null) => {
      const made = inputs.map((input) => [block({ points: input.points ?? 1 }), drafted(input)] as const);
      const ids = put(made, index, instead, true);
      return ids && { ids, bare: made.filter(([, draft]) => lackOf(draft)).map(([entry]) => entry.id) };
    },
    addTemplate: (id): ReadyAdded | null => {
      const { doc, adds } = templateDoc(id, { title: state.doc.title });
      const byRef = new Map(adds.map((add) => [add.ref, drafted(add)]));
      const fresh = new Map<string, SheetDraft>();
      const blocks = doc.blocks.map((entry): DocBlock => {
        const own = newId();
        if (entry.type !== 'question') return { ...entry, id: own };
        fresh.set(own, byRef.get(entry.item_id)!);
        return { ...entry, id: own, item_id: newRef(own) };
      });
      const empty = state.doc.blocks.length === 0;
      const next = empty ? { ...doc, blocks } : { ...state.doc, blocks: [...state.doc.blocks, ...blocks.filter((entry) => entry.type !== 'cover')] };
      if (!page(next, { kind: 'page', index: state.doc.blocks.length })) return null;
      drafts = new Map([...drafts, ...fresh]);
      publish(fresh.keys());
      send(fresh.keys());
      return { ids: [...fresh.keys()], bare: [] };
    },
    copy: (id) => {
      const at = state.doc.blocks.findIndex((entry) => entry.id === id);
      const was = state.doc.blocks[at];
      if (!was) return null;
      if (was.type === 'question') return put([[block({ points: was.points, required: was.required }), { ...drafts.get(id)! }]], at + 1)?.[0] ?? null;
      const twin = { ...was, id: newId() };
      if (!page(insertBlock(state.doc, twin, at + 1), { kind: 'page', index: at + 1 })) return null;
      send();
      return twin.id;
    },
    remove: (id) => {
      const was = state.doc.blocks.find((entry) => entry.id === id);
      if (!was) return;
      if (was.type !== 'question') {
        gone(id);
        if (!state.full) publish([], { toast: toast(words.toast.partRemoved(was.type), true) });
        send();
        return;
      }
      const { picked: _picked, ...who } = people0(id);
      if (rows.has(id) && who.shown + who.answered + who.writing + who.members > 0) {
        holds.set(id, who.writing ? { status: 'closed', what: 'delete', chosen: 0, ...who } : { status: 'ask', what: 'delete', ...who });
        publish([id]);
        return;
      }
      const n = numberOf(id);
      gone(id);
      publish([], { toast: toast(words.toast.removed(n, false), true) });
      send();
    },
    move: (id, index) => {
      const next = moveBlock(state.doc, id, index);
      if (next === state.doc) return false;
      if (!page(next, { kind: 'move' })) return false;
      publish([], { said: words.toast.moved(index + 1, next.blocks.length) });
      send();
      return true;
    },
    bySubject: () => {
      const { subjects } = example;
      const cut = pagesBySubject(state.doc, { subjectOf: (item) => subjects?.get(blockOfItem(item)), titleOf: (subject) => subject });
      if (!cut) { publish([], { full: { kind: 'test' } }); return null; }
      if (cut.added && page(cut.doc, { kind: 'test' })) send();
      return cut.added;
    },
    clearFull: () => publish([], { full: null }),

    may: (id, what, line) => {
      const draft = drafts.get(id);
      const row = rows.get(id);
      const own = line === undefined ? null : draft?.options[line];
      // A line that was never sent, or a question no one has, is the author's own affair.
      if (!row || !draft || (own && !own.text.trim() && !own.pictures.length)) return true;
      const { picked: _picked, ...who } = people0(id);
      const hold = refusal(who, what);
      if (hold) { holds.set(id, hold); publish([id]); }
      return !hold;
    },
    answer: (id, yes) => {
      const hold = holds.get(id);
      const row = rows.get(id);
      const draft = drafts.get(id);
      if (hold?.status !== 'ask' || !row || !draft) return;
      holds.delete(id);
      if (hold.what === 'delete') {
        if (!yes) { publish([id]); return; }
        const n = numberOf(id);
        gone(id);
        publish([], { toast: toast(words.toast.removed(n, hold.answered > 0), true) });
        send();
        return;
      }
      if (yes) {
        settle(id, true);
        savedAt = clock();
        publish([id], { said: RULE.recounted });
        return;
      }
      record();
      drafts.set(id, putBack(draft, row, hold.what));
      publish([id]);
      send([id]);
    },
    resolve: (id, whose) => {
      const hold = holds.get(id);
      if (hold?.status !== 'changed') return;
      holds.delete(id);
      if (whose === 'theirs') { record(); drafts.set(id, hold.theirs); }
      publish([id]);
      send([id]);
    },
    dismiss: (id) => { if (holds.get(id)?.status === 'closed') { holds.delete(id); publish([id]); } },
    refreshPeople: () => Promise.resolve(),

    undo: () => travel(past, future),
    redo: () => travel(future, past),
    ownId: async () => state.testId,
    subjects: () => [{ id: 'subject-1', title: 'Вопросы', ready: data.seen().items.length }],
    save: async () => {
      for (const id of [...typing.keys()]) leaveField(id);
      if (sending !== null) await new Promise<void>((done) => waiting.push(done));
      if (!online) return { kind: 'offline' };
      if (state.save.kind === 'waits') return { kind: 'waits', id: state.save.id };
      if (pause === 0) arrive();
      return { kind: 'saved' };
    },
    reload: () => {},

    seen: () => read().seen,
    written: () => read().written,
    fix: (fix) => {
      const { doc, items: now } = read().written;
      const fixed = applyFix(fix, doc, now);
      for (const { id, patch } of fixed.updates) {
        const was = now.find((entry) => entry.id === id);
        if (was) data.edit(blockOfItem(id), () => sheetDraft({ ...was, ...patch } as TestItem));
      }
      if (fixed.removes.length) for (const id of fixed.removes) data.remove(blockOfItem(id));
      else if (fixed.doc !== doc && page({ ...fixed.doc, title: state.doc.title }, { kind: 'join' })) send();
    },
    planText: (result) => {
      const now = new Map(read().written.items.map((entry) => [entry.id, entry]));
      const plan = { result, closed: [] as ReturnType<SheetData['planText']>['closed'], removed: [] as number[], removedAnswered: 0, asks: [] as number[] };
      for (const id of result.removes.map(blockOfItem)) {
        const { picked: _picked, ...who } = people0(id);
        if (rows.has(id) && who.writing) plan.closed.push({ n: numberOf(id), kind: sheetKind(drafts.get(id)!), hold: { status: 'closed', what: 'delete', chosen: 0, ...who } });
        plan.removed.push(numberOf(id));
        plan.removedAnswered = Math.max(plan.removedAnswered, who.answered);
      }
      for (const { id, patch } of result.updates) {
        const own = blockOfItem(id);
        const row = rows.get(own);
        const next = sheetDraft({ ...now.get(id)!, ...patch } as TestItem);
        const held = row && !lackOf(next) ? foresee(row, next, people0(own), (option) => people0(own).picked[option] ?? 0) : null;
        if (held?.status === 'closed') plan.closed.push({ n: numberOf(own), kind: sheetKind(row!), hold: held });
        else if (held) plan.asks.push(numberOf(own));
      }
      return plan;
    },
    applyText: ({ result }) => {
      const now = new Map(read().written.items.map((entry) => [entry.id, entry]));
      const refs = new Map(result.adds.map((add) => [add.ref, add]));
      const next = new Map(drafts);
      const changed: string[] = [];
      for (const { id, patch } of result.updates) { next.set(blockOfItem(id), sheetDraft({ ...now.get(id)!, ...patch } as TestItem)); changed.push(blockOfItem(id)); }
      const blocks = result.doc.blocks.map((entry) => {
        const add = entry.type === 'question' ? refs.get(entry.item_id) : undefined;
        if (entry.type !== 'question' || !add) return entry;
        next.set(entry.id, drafted(add));
        changed.push(entry.id);
        return { ...entry, item_id: newRef(entry.id) };
      });
      record();
      drafts = next;
      publish(changed, { doc: { ...result.doc, blocks } });
      send(changed);
    },

    tell: (text, { back = false, stay = false } = {}) => publish([], { toast: toast(text, back, stay) }),
    hush: () => publish([], { toast: null }),
    say: (said) => publish([], { said }),
  };
  return data;
}
