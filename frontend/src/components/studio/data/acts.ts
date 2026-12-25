/**
 * What the person does on the sheet (types/sheet.ts SheetData). Every act answers at once: it changes the state, writes
 * down one step of the history and says what is to be sent; the sending is outbox.ts.
 */
import { insertBlock, moveBlock, newBlock, newId, removeBlock, replaceBlock, sameValue } from '../../../lib/studio/doc';
import { fitPages, pagesBySubject, pagesFit } from '../../../lib/studio/pages';
import { answerBack, isNewLine } from '../../../lib/studio/questionEdits';
import { blankDraft, blankPart, lackOf, refusal, sheetDraft, tidyDraft, withHead } from '../../../lib/studio/sheetModel';
import { templateDoc } from '../../../lib/studio/templates';
import type { ItemInput } from '../../../types/container';
import { newRef, type SheetData, type SheetDraft, type SheetFull, type SheetHold } from '../../../types/sheet';
import { DOC_MAX_BLOCKS, type DocBlock, type QuestionBlock, type TestDoc } from '../../../types/testDoc';
import { isKeyed } from '../../quiz/setupModel';
import { itemFromInput } from '../../test/buildModel';
import { sheetWords } from '../copySheet';
import type { Outbox } from './outbox';
import { refreshPeople } from './people';
import { createReading } from './reading';
import { originOf, STEP, type Core, type Snapshot } from './sheetCore';

/** The questions one test holds (public.container_items_add, MC007). */
const QUESTIONS_MAX = 2000;

const UNSENDABLE = new RegExp('[\\0\\uD800-\\uDFFF]', 'gu');
/** Without what no row can hold: a zero byte, half of a character. Pasted text has both. The same object when it is clean. */
function sendable<T>(value: T): T {
  if (typeof value === 'string') return value.replace(UNSENDABLE, '') as T;
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).map(([key, entry]) => [key, sendable(entry)] as const);
  if (entries.every(([key, entry]) => entry === (value as Record<string, unknown>)[key])) return value;
  return (Array.isArray(value) ? entries.map(([, entry]) => entry) : Object.fromEntries(entries)) as T;
}

export function createActs(core: Core, outbox: Outbox): SheetData {
  const { rows, holds, fresh, typing, due, steps } = core;
  const words = sheetWords(core.meta.exam).toast;
  const blockOf = (id: string) => core.state.doc.blocks.find((block) => block.id === id);

  // ─────────────────────────────────────────────── the page

  /** The page after a change of it, as one step. False: no room. */
  function page(next: TestDoc, full: SheetFull, key: string | null = null): boolean {
    const doc = next.blocks.every((block, at) => block === core.state.doc.blocks[at] || sendable(block) === block) && sendable(next.title) === next.title && sendable(next.results) === next.results ? next : sendable(next);
    const was = core.state.doc.blocks;
    const longer = doc.blocks.length > was.length;
    const questions = longer ? doc.blocks.filter((block) => block.type === 'question').length : 0;
    if (longer && (doc.blocks.length > DOC_MAX_BLOCKS || questions > QUESTIONS_MAX)) { core.publish([], { full: { kind: 'test' } }); return false; }
    if (!pagesFit(was, doc.blocks)) { core.publish([], { full }); return false; }
    core.record(key);
    core.pageLater();
    core.publish([], { doc, full: null });
    return true;
  }
  /** A question off the page. Its row goes with the next save, unless the server says that people have met it. */
  function takeOff(id: string): boolean {
    core.rememberPlace(id);
    if (!page(removeBlock(core.state.doc, id), { kind: 'join' })) return false;
    core.stopTyping(id);
    core.drop(id);
    core.refused.delete(id);
    return true;
  }
  /** `ready`: a whole test may come at once, and a page of the sheet that would hold too much is cut into pages. */
  function put(made: ReadonlyArray<readonly [QuestionBlock, SheetDraft]>, index: number, instead: string | null = null, ready = false): string[] | null {
    const before = core.state.doc;
    const { blocks } = instead ? removeBlock(before, instead) : before;
    if (instead) core.rememberPlace(instead);
    return core.batch(() => {
      const next = { ...before, blocks: [...blocks.slice(0, index), ...made.map(([block]) => block), ...blocks.slice(index)] };
      if (!page(ready ? fitPages(next) : next, { kind: 'page', index })) return null;
      for (const [block, draft] of made) core.drafts.set(block.id, sendable(draft));
      const ids = made.map(([block]) => block.id);
      core.publish(ids);
      return ids;
    });
  }
  const question = (more: Partial<QuestionBlock> = {}): QuestionBlock => {
    const id = newId();
    return { ...(newBlock('question', newRef(id)) as QuestionBlock), id, item_id: newRef(id), ...more };
  };
  const drafted = (input: ItemInput) => sheetDraft(itemFromInput(input, input.ref, 1, core.meta.subjectId, core.meta.testId));

  // ─────────────────────────────────────────────── a question

  /** Its time has come: the change goes now. */
  function send(id: string): void {
    if (rows.has(id)) due.add(id);
  }
  function edit(id: string, change: (draft: SheetDraft) => SheetDraft, field?: string): void {
    const was = core.drafts.get(id);
    if (!was || !core.onPage(id)) return;
    const next = sendable(change(was));
    if (next === was) return;
    core.record(field ? `${id}:${field}` : null);
    if (holds.get(id)?.status === 'closed') holds.delete(id);
    core.setDraft(id, next);
    if (field) {
      core.stopTyping(id);
      typing.set(id, window.setTimeout(() => leaveField(id), STEP.typing));
    }
    if (!rows.has(id)) {
      // Without a row its words live among the drafts, until it is whole and left.
      fresh.add(id);
      core.pageLater();
    } else {
      core.later();
      if (!field) send(id);
    }
    core.publish([id]);
    if (!field) core.wake();
  }
  function leaveField(id: string): void {
    if (!core.stopTyping(id)) return;
    send(id);
    core.wake();
    core.retell();
  }

  /** What was said under the question is read: a change that had waited behind it is asked about again. */
  function release(id: string): void {
    holds.delete(id);
    if (core.unsent.has(id)) send(id);
    core.publish([id]);
    core.wake();
  }

  // ─────────────────────────────────────────────── the history

  function travel(there: Snapshot | null): void {
    if (!there) return;
    const { drafts: was, state } = core;
    const stays = new Set(there.doc.blocks.map((block) => block.id));
    const changed = [...there.drafts].filter(([id, draft]) => was.get(id) !== draft).map(([id]) => id);
    let { doc } = there;
    // A question that goes by this step goes by the rule of deletion: people may have met it since it was added.
    for (const id of state.numbers.keys()) {
      if (stays.has(id)) continue;
      core.rememberPlace(id);
      core.stopTyping(id);
      core.drop(id);
      const hold = rows.has(id) ? holdOfDeletion(id) : null;
      if (!hold) continue;
      holds.set(id, hold);
      doc = core.putBackBlock(doc, id);
      changed.push(id);
    }
    core.drafts = new Map([...was, ...there.drafts]);
    for (const id of changed) {
      if (!stays.has(id)) continue;
      core.stopTyping(id);
      core.drop(id);
      core.agreedGone.delete(id);
      if (!rows.has(id)) continue;
      core.unsent.add(id);
      due.add(id);
    }
    core.pageLater();
    core.publish(changed, { doc, toast: null, full: null });
    core.wake();
  }
  function holdOfDeletion(id: string): SheetHold | null {
    const who = core.peopleOf(id);
    if (who.shown + who.answered + who.writing + who.members === 0) return null;
    return who.writing ? { status: 'closed', what: 'delete', chosen: 0, ...who } : { status: 'ask', what: 'delete', ...who };
  }

  const reading = createReading(core, {
    edit, remove,
    page: (change) => { page(change(core.state.doc), { kind: 'join' }); },
    replace: (doc, drafts) => core.batch(() => {
      for (const { id } of core.state.doc.blocks) core.rememberPlace(id);
      core.record();
      for (const [id, draft] of drafts) {
        core.setDraft(id, sendable(draft));
        core.stopTyping(id);
        core.drop(id);
        send(id);
      }
      core.pageLater();
      core.publish(drafts.keys(), { doc: sendable(doc), full: null });
      core.wake();
    }),
  });

  function remove(id: string): void {
    const was = blockOf(id);
    if (!was) return;
    if (was.type !== 'question') {
      if (page(removeBlock(core.state.doc, id), { kind: 'join' })) core.publish([], { toast: core.toast(words.partRemoved(was.type), true) });
      return;
    }
    const hold = rows.has(id) ? holdOfDeletion(id) : null;
    if (hold) {
      holds.set(id, hold);
      core.publish([id]);
      return;
    }
    const n = core.state.numbers.get(id)!;
    if (takeOff(id)) core.publish([], { toast: core.toast(words.removed(n, false), true) });
  }

  return {
    ...reading,
    get: () => core.state,
    subscribe: (listener) => { core.heard.add(listener); return () => { core.heard.delete(listener); }; },

    // — writing —
    edit,
    leaveField,
    leave: (id) => {
      const draft = core.drafts.get(id);
      if (!draft || !core.onPage(id)) return;
      const tidy = tidyDraft(draft);
      const explained = holds.get(id)?.status === 'closed';
      if (explained) release(id);
      if (tidy !== draft) core.setDraft(id, tidy);
      const typed = core.stopTyping(id);
      if (typed) send(id);
      if (fresh.delete(id) && tidy !== draft) core.pageLater();
      if (typed || tidy !== draft) core.publish([id]);
      core.wake();
    },
    settings: (id, patch, field) => {
      const was = blockOf(id);
      if (was?.type === 'question') page(replaceBlock(core.state.doc, { ...was, ...patch }), { kind: 'move' }, field ? `${id}:${field}` : null);
    },
    setPart: (part, field) => { page(replaceBlock(core.state.doc, part), { kind: 'move' }, field ? `${part.id}:${field}` : null); },
    setHead: (patch, field) => { page(withHead(core.state.doc, patch), { kind: 'move' }, field ? `head:${field}` : null); },
    change: (change, key = null) => {
      const next = change(core.state.doc);
      if (next !== core.state.doc) page(next, { kind: 'move' }, key);
    },
    nameInList: () => {
      core.wire.follows = true;
      core.pageLater();
      core.publish();
    },

    // — order —
    addQuestion: (kind, index) => {
      const block = question();
      fresh.add(block.id);
      return put([[block, blankDraft(kind)]], index)?.[0] ?? null;
    },
    addPart: (type, index) => {
      const part = blankPart(type);
      return page(insertBlock(core.state.doc, part, index), { kind: 'page', index }) ? part.id : null;
    },
    addReady: (inputs, index, instead = null) => {
      const made = inputs.map((input) => [question({ points: input.points ?? 1 }), drafted(input)] as const);
      made.forEach(([{ id }], at) => core.origins.set(id, originOf(inputs[at], null)));
      const ids = put(made, index, instead, true);
      core.wake();
      return ids && { ids, bare: made.filter(([, draft]) => lackOf(draft)).map(([{ id }]) => id) };
    },
    addTemplate: (id) => {
      const { doc, adds } = templateDoc(id, { title: core.state.doc.title });
      const inputs = new Map(adds.map((add) => [add.ref, add]));
      const made = new Map<string, SheetDraft>();
      const blocks = doc.blocks.map((block): DocBlock => {
        const own = newId();
        const input = block.type === 'question' ? inputs.get(block.item_id) : undefined;
        if (block.type !== 'question' || !input) return { ...block, id: own };
        made.set(own, drafted(input));
        core.origins.set(own, originOf(input, null));
        return { ...block, id: own, item_id: newRef(own) };
      });
      const { doc: now } = core.state;
      const next = now.blocks.length === 0 ? { ...doc, blocks } : { ...now, blocks: [...now.blocks, ...blocks.filter((block) => block.type !== 'cover')] };
      return core.batch(() => {
        if (!page(next, { kind: 'page', index: now.blocks.length })) return null;
        for (const [own, draft] of made) core.drafts.set(own, draft);
        core.publish(made.keys());
        core.wake();
        return { ids: [...made.keys()], bare: [] };
      });
    },
    copy: (id) => {
      const at = core.state.doc.blocks.findIndex((block) => block.id === id);
      const was = core.state.doc.blocks[at];
      if (!was) return null;
      if (was.type === 'question') {
        const twin = question({ points: was.points, required: was.required });
        const row = rows.get(id)?.item;
        if (row) core.origins.set(twin.id, { ...originOf(row, row.subject_id), file_no: '' });
        const ids = put([[twin, { ...core.drafts.get(id)! }]], at + 1);
        core.wake();
        return ids?.[0] ?? null;
      }
      const twin = { ...was, id: newId() };
      return page(insertBlock(core.state.doc, twin, at + 1), { kind: 'page', index: at + 1 }) ? twin.id : null;
    },
    remove,
    move: (id, index) => {
      const next = moveBlock(core.state.doc, id, index);
      if (next === core.state.doc || !page(next, { kind: 'move' })) return false;
      core.publish([], { said: words.moved(index + 1, next.blocks.length) });
      return true;
    },
    bySubject: () => {
      const subjects = new Map([...rows.values()].map(({ item }) => [item.id, item.subject_id]));
      const titles = new Map(core.meta.subjects.map((subject) => [subject.id, subject.title]));
      const cut = pagesBySubject(core.state.doc, { subjectOf: (item) => subjects.get(item), titleOf: (subject) => titles.get(subject) ?? '' });
      if (!cut) { core.publish([], { full: { kind: 'test' } }); return null; }
      if (cut.added) page(cut.doc, { kind: 'test' });
      return cut.added;
    },
    clearFull: () => core.publish([], { full: null }),

    // — the rule —
    may: (id, what, line) => {
      const [draft, row] = [core.drafts.get(id), rows.get(id)];
      const own = line === undefined ? null : draft?.options[line];
      // A line that was never sent, or a question no one has, is the author's own affair.
      if (!row || !draft || (own && isNewLine(row.draft, own))) return true;
      const hold = refusal(core.peopleOf(id), what);
      if (hold) {
        holds.set(id, hold);
        core.publish([id]);
      }
      return !hold;
    },
    answer: (id, yes) => {
      const hold = holds.get(id);
      const [draft, row] = [core.drafts.get(id), rows.get(id)];
      if (hold?.status !== 'ask' || !row || !draft) return;
      if (hold.what === 'delete') {
        if (!yes) { release(id); return; }
        holds.delete(id);
        const n = core.state.numbers.get(id)!;
        core.batch(() => {
          if (!takeOff(id)) return;
          core.agreedGone.add(id);
          core.publish([], { toast: core.toast(words.removed(n, hold.answered > 0), true) });
        });
        return;
      }
      holds.delete(id);
      if (yes) core.agreed.set(id, { stamp: core.asked.get(id) ?? '', draft, what: new Set([hold.what]) });
      else {
        core.record();
        core.asked.delete(id);
        core.setDraft(id, answerBack(draft, row.draft, hold.what));
      }
      core.stopTyping(id);
      due.add(id);
      core.publish([id]);
      core.wake();
    },
    resolve: (id, whose) => {
      const hold = holds.get(id);
      if (hold?.status !== 'changed') return;
      core.drop(id);
      if (whose === 'theirs') {
        core.record();
        core.setDraft(id, hold.theirs);
      }
      send(id);
      core.pageLater();
      core.publish([id]);
      core.wake();
    },
    dismiss: (id) => {
      if (holds.get(id)?.status === 'closed') release(id);
    },
    refreshPeople: () => refreshPeople(core),

    // — the history and the server —
    undo: () => travel(steps.undo(core.snapshot())),
    redo: () => travel(steps.redo(core.snapshot())),
    ownId: async () => (core.meta.make ? core.meta.make() : core.meta.testId),
    subjects: () => {
      const ready = new Map<string, number>();
      for (const [id, { item }] of core.rows) if (core.onPage(id) && isKeyed(item)) ready.set(item.subject_id, (ready.get(item.subject_id) ?? 0) + 1);
      return core.meta.subjects.map(({ id, title }) => ({ id, title, ready: ready.get(id) ?? 0 }));
    },
    save: async () => {
      for (const id of [...typing.keys()]) leaveField(id);
      fresh.clear();
      // What was refused is asked once more: the reason may have gone.
      core.refused.clear();
      for (const id of core.unsent) due.add(id);
      core.pageNow();
      core.publish();
      await outbox.run();
      const { save } = core.state;
      return save.kind === 'waits' ? { kind: 'waits', id: save.id } : save.kind === 'offline' || save.kind === 'stale' || save.kind === 'failed' ? save : { kind: 'saved' };
    },
    reload: () => { void outbox.reload(); },

    // — words —
    tell: (text, { back = false, stay = false } = {}) => core.publish([], { toast: core.toast(text, back, stay) }),
    hush: () => { if (core.state.toast) core.publish([], { toast: null }); },
    say: (said) => { if (!sameValue(said, core.state.said)) core.publish([], { said }); },
  };
}
