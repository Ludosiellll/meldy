/**
 * The page read and put together: at the start, and when another tab has saved it meanwhile (MC020). Both are one act —
 * what the server has, met with what stands here — so nothing is thrown away in either: blocks meet by their ids,
 * questions by their rows, and only a part that both changed in its own way is left for the author to decide.
 */
import type { StoredDoc } from '../../../api/testDocs';
import type { SheetCopies, SheetCopy } from '../../../lib/draftRescue';
import { DEFAULT_TITLE, emptyDoc, normalizeDoc, sameValue } from '../../../lib/studio/doc';
import { joinWork, mergePages, readDraft, readDrafts, type Drafts, type Joined, type QuestionEdit } from '../../../lib/studio/drafts';
import { appendQuestions } from '../../../lib/studio/pages';
import { rebase, rememberPlaces, rowOf, sameQuestion, type Row } from '../../../lib/studio/questionEdits';
import type { SeenItem } from '../../../types/itemRule';
import { isNewRef, newRef, type SheetDraft } from '../../../types/sheet';
import { BLOCK_ID_RE, type TestDoc } from '../../../types/testDoc';
import { createCore, originOf, storedText, type Core, type Saved, type SheetMeta } from './sheetCore';
import type { SheetServer, StoredRow } from './sheetServer';

// ─────────────────────────────────────────────── what is stored, as a sheet

/** The block of a row that is on no page: the one it was made for, else one named after the row, alike in every tab. */
function blockIdOf(row: StoredRow, taken: ReadonlySet<string>): string {
  const own = row.import_ref && isNewRef(row.import_ref) ? row.import_ref.slice(2) : '';
  return BLOCK_ID_RE.test(own) && !taken.has(own) ? own : row.id.replace(/-/g, '').slice(0, 24);
}
/** Questions of the test that stand on no page (added in a list, or in a tab that was closed), put at its end. */
function withStrays(doc: TestDoc, rows: readonly StoredRow[], meta: SheetMeta): TestDoc {
  const on = new Set(doc.blocks.flatMap((block) => (block.type === 'question' ? [block.item_id] : [])));
  const strays = rows.filter((row) => !on.has(row.id));
  if (!strays.length) return doc;
  const order = new Map(meta.subjects.map((subject, at) => [subject.id, at]));
  strays.sort((a, b) => (order.get(a.subject_id) ?? 99) - (order.get(b.subject_id) ?? 99) || a.position - b.position);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const titles = new Map(meta.subjects.map((subject) => [subject.id, subject.title]));
  const longer = appendQuestions(doc, strays, { subjectOf: (id) => byId.get(id)?.subject_id, titleOf: (id) => titles.get(id) ?? '' });
  const taken = new Set(doc.blocks.map((block) => block.id));
  // Named after what follows them: two tabs that open the test together must not make two of each.
  let next = '';
  const blocks = [...longer.blocks].reverse().map((block) => {
    if (taken.has(block.id)) return block;
    const row = block.type === 'question' ? byId.get(block.item_id) : undefined;
    const id = row ? blockIdOf(row, taken) : `p${next}`.slice(0, 24);
    if (row) next = id;
    return { ...block, id };
  });
  return { ...longer, blocks: blocks.reverse() };
}

interface Read extends Joined {
  rev: number;
  /** The page alone, as a save would send it back. */
  page: TestDoc;
  drafts: Drafts;
}
const refsOf = (rows: readonly StoredRow[]) => {
  const refs = new Map(rows.flatMap((row) => (row.import_ref ? [[row.import_ref, row.id] as const] : [])));
  return (blockId: string) => refs.get(newRef(blockId));
};
/** `known`: rows this tab has already; one of them that is on no page yet is on its way there. */
function readPage(stored: StoredDoc | null, rows: readonly StoredRow[], meta: SheetMeta, known: ReadonlySet<string> = new Set()): Read {
  const page = stored ? normalizeDoc(stored.doc).doc : emptyDoc(meta.listTitle);
  const drafts = readDrafts(stored?.drafts);
  // Nobody has named it yet: the name stands in the field as its hint, not as words to rub out.
  if (page.title === DEFAULT_TITLE && meta.listTitle === DEFAULT_TITLE) drafts.title = '';
  const joined = joinWork(page, drafts, new Set(rows.map((row) => row.id)), refsOf(rows));
  return { rev: stored?.rev ?? 0, page, drafts, words: joined.words, doc: withStrays(joined.doc, rows.filter((row) => !known.has(row.id)), meta) };
}
const savedOf = ({ rev, page, drafts, doc, words }: Read): Saved => ({ rev, doc: page, drafts, view: doc, words });

// ─────────────────────────────────────────────── one question, two hands

/** Both changed the same of it: the author says whose stays. `over`: the number the words here were written over. */
function holdChanged(core: Core, id: string, theirs: SheetDraft, over?: number): void {
  core.drop(id);
  core.holds.set(id, { status: 'changed', theirs });
  if (over !== undefined) core.clashes.set(id, over);
}
/**
 * Another tab's row under this tab's words. `base`: what these words were written over; each part of the question goes
 * to the side that changed it. In every step of the history too: undoing one's own change must not undo theirs.
 */
export function meetRow(core: Core, id: string, item: SeenItem, base?: SheetDraft): void {
  const before = core.rows.get(id)!;
  const now = rowOf(item, before.draft);
  const mine = core.drafts.get(id) ?? before.draft;
  core.rows.set(id, now);
  const put = core.saved.drafts.edits[before.item.id]?.draft;
  // Unfinished words that both tabs opened with, and only the other one finished: they are done with here too.
  const from = base ?? (put && sameQuestion(put, mine) ? mine : before.draft);
  const { draft, clash } = rebase(from, mine, now.draft);
  if (clash) {
    holdChanged(core, id, now.draft, before.item.content_rev);
    return;
  }
  core.steps.amend((step) => {
    const then = step.drafts.get(id);
    return then ? { ...step, drafts: new Map(step.drafts).set(id, rebase(from, then, now.draft).draft) } : step;
  });
  if (draft !== mine) core.setDraft(id, draft);
  if (!core.typing.has(id) && core.unsent.has(id)) core.due.add(id);
}
/** A change of a finished question that was put away, laid on its row again. */
function takeEdit(core: Core, id: string, { base, draft, lines }: QuestionEdit): void {
  const row = core.rows.get(id);
  if (!row) return;
  if (sameQuestion(draft, row.draft)) {
    core.drafts.set(id, row.draft);
    core.unsent.delete(id);
    return;
  }
  rememberPlaces(row.draft, draft, lines);
  core.drafts.set(id, draft);
  core.unsent.add(id);
  if (base === row.item.content_rev) core.due.add(id);
  else holdChanged(core, id, row.draft, base);
}

/** Edits that were put away and are there no more: finished or undone since, so nothing is left of them here either. */
function dropEdits(core: Core, put: Drafts['edits'], now: Drafts['edits']): string[] {
  const blockOf = blocksByRow(core);
  return Object.entries(put).flatMap(([rowId, edit]) => {
    const id = blockOf.get(rowId);
    if (id === undefined || now[rowId] || core.typing.has(id) || !sameQuestion(core.drafts.get(id)!, edit.draft)) return [];
    core.drafts.set(id, core.rows.get(id)!.draft);
    core.unsent.delete(id);
    core.due.delete(id);
    core.drop(id);
    return [id];
  });
}

// ─────────────────────────────────────────────── the start

export interface OpenOptions {
  meta: SheetMeta;
  server: SheetServer;
  copies?: SheetCopies | null;
  clock?: () => string;
}
/** Reads the test and makes the state of its sheet. The page first, then the rows: a block never comes before its row. */
export async function openCore({ meta, server, copies = null, clock }: OpenOptions): Promise<Core> {
  const stored = await server.page();
  const found = await server.rows();
  const read = readPage(stored, found, meta);
  const byId = new Map(found.map((row) => [row.id, row]));
  const rows = new Map<string, Row>();
  const drafts = new Map(read.words);
  for (const block of read.doc.blocks) {
    const item = block.type === 'question' ? byId.get(block.item_id) : undefined;
    if (!item) continue;
    const row = rowOf(item);
    rows.set(block.id, row);
    drafts.set(block.id, row.draft);
  }
  const core = createCore({ meta, server, copies, saved: savedOf(read), doc: read.doc, drafts, rows, clock });
  core.wire.follows = (read.doc.title || DEFAULT_TITLE) === meta.listTitle;
  const blockOf = blocksByRow(core);
  for (const [rowId, edit] of Object.entries(read.drafts.edits)) takeEdit(core, blockOf.get(rowId) ?? '', edit);
  if (copies) {
    const { copies: left, forget } = await copies.left();
    for (const copy of left) takeCopy(core, copy, found);
    core.keep();
    forget();
  }
  core.publish(core.unsent);
  return core;
}
const blocksByRow = (core: Core) => new Map([...core.rows].map(([id, row]) => [row.item.id, id]));

/** What a closed tab had not sent, met with the page as it is now. The step back leads to the page without it. */
function takeCopy(core: Core, copy: SheetCopy, found: readonly StoredRow[]): void {
  const before = core.snapshot();
  const ids = new Set(found.map((row) => row.id));
  const drafts = readDrafts(copy.drafts);
  const page = copy.doc ?? copy.base.doc;
  // What this tab was sending when it was closed is what the server has: it counts as said, not as another tab's.
  const sent = copy.sent && { doc: normalizeDoc(copy.sent.doc).doc, drafts: readDrafts(copy.sent.drafts) };
  const arrived = sent !== null && sameValue(sent.doc, core.saved.doc) && storedText(sent.drafts) === storedText(core.saved.drafts);
  const from = arrived ? sent : { doc: normalizeDoc(copy.base.doc).doc, drafts: readDrafts(copy.base.drafts) };
  const base = joinWork(from.doc, from.drafts, ids, refsOf(found));
  const mine = joinWork(normalizeDoc(page).doc, drafts, ids, refsOf(found), true);
  // A row on no page looks like a question of somebody's; one that was taken off here is not brought back by that.
  const off = new Set(copy.off);
  const dropped = new Set(found.flatMap((row) => (off.has(row.id) || off.has(row.import_ref ?? '') ? [row.id] : [])));
  for (const block of base.doc.blocks) if (block.type === 'question') dropped.delete(block.item_id);
  const theirs = { ...core.state.doc, blocks: core.state.doc.blocks.filter((block) => block.type !== 'question' || !dropped.has(block.item_id)) };
  const { doc } = mergePages(base.doc, mine.doc, theirs);
  let changed = !sameValue(doc, core.state.doc);
  for (const block of doc.blocks) {
    const words = mine.words.get(block.id);
    if (!words || core.rows.has(block.id)) continue;
    changed ||= !sameValue(core.drafts.get(block.id), words);
    core.drafts.set(block.id, words);
  }
  const blockOf = blocksByRow(core);
  const over = (id: string, edit: QuestionEdit, was: SheetDraft | null, tried: SheetDraft | null) => {
    const row = core.rows.get(id);
    if (!row || (sameQuestion(edit.draft, core.drafts.get(id)!) && !core.holds.has(id))) return;
    changed = true;
    core.drop(id);
    if (!was) { takeEdit(core, id, edit); return; }
    // Sent, and the tab was closed before the answer: the row may hold these very words already.
    const met = rebase(tried && sameQuestion(tried, row.draft) ? tried : was, edit.draft, row.draft);
    takeEdit(core, id, { ...edit, draft: met.draft, base: met.clash ? edit.base : row.item.content_rev });
  };
  if (dropEdits(core, from.drafts.edits, drafts.edits).length) changed = true;
  for (const [rowId, edit] of Object.entries(drafts.edits)) {
    const was = copy.was[rowId];
    over(blockOf.get(rowId) ?? '', edit, readDraft(was?.draft), readDraft(was?.sent));
  }
  // New questions that have become rows since: this very tab had sent them, or another one had finished them.
  const known = new Map(from.drafts.parts.map((part) => [part.id, part.block]));
  for (const { id, block } of drafts.parts) {
    if (block.type !== 'question' || !core.rows.has(id)) continue;
    const saved = known.get(id);
    over(id, { base: -1, draft: block.draft }, readDraft(copy.was[newRef(id)]?.sent) ?? (saved?.type === 'question' ? saved.draft : block.draft), null);
  }
  if (!changed) return;
  core.steps.record(() => before, Date.now());
  core.pageNow();
  core.publish(core.drafts.keys(), { doc });
}

// ─────────────────────────────────────────────── another tab

/**
 * The page was saved by someone else since: another tab, or this very one whose answer was lost. `tried`: what was being
 * sent. Afterwards the page here is both, and goes to the server as an ordinary save; or it is `stale`, when one part of
 * it was changed on both sides. `theirsWin`: the author has seen that and wants the other tab's.
 */
export async function meet(core: Core, tried: Omit<Saved, 'rev'>, theirsWin = false): Promise<void> {
  const { server, meta, saved, rows } = core;
  const stored = await server.page();
  const found = await server.rows();
  const mine = new Set([...rows.values()].map((row) => row.item.id));
  const read = readPage(stored, found, meta, mine);
  if (sameValue(read.page, normalizeDoc(tried.doc).doc) && storedText(read.drafts) === storedText(readDrafts(JSON.parse(storedText(tried.drafts))))) {
    Object.assign(saved, tried, { rev: read.rev });
    core.wire.stale = false;
    return;
  }
  const { doc: merged, clash } = mergePages(saved.view, core.state.doc, read.doc, { sent: tried.view, theirsWin });
  if (clash && !theirsWin) {
    core.wire.stale = true;
    return;
  }
  core.batch(() => {
    if (theirsWin) core.record();
    const byId = new Map(found.map((row) => [row.id, row]));
    const changed = new Set<string>();
    let doc = merged;
    for (const [id, row] of [...rows]) {
      const now = byId.get(row.item.id);
      const there = doc.blocks.some((block) => block.id === id);
      if (now && now.content_rev !== row.item.content_rev) meetRow(core, id, now);
      // Taken off the page there, but not deleted: not this tab's to delete either.
      else if (now && !there && core.onPage(id)) rows.delete(id);
      else if (now) continue;
      else {
        core.origins.set(id, originOf(row.item, row.item.subject_id));
        rows.delete(id);
        core.drop(id);
        const written = core.unsent.delete(id) || core.typing.has(id);
        if (written && core.onPage(id)) {
          // Deleted there, written in here: the words stay, as a new question at the same place.
          core.rememberPlace(id);
          doc = core.putBackBlock(doc, id);
        } else if (there) doc = { ...doc, blocks: doc.blocks.filter((block) => block.id !== id) };
      }
      changed.add(id);
    }
    const here = new Set(doc.blocks.map((block) => block.id));
    for (const block of read.doc.blocks) {
      if (block.type !== 'question' || mine.has(block.item_id) || !here.has(block.id)) continue;
      changed.add(block.id);
      const item = byId.get(block.item_id);
      const own = core.drafts.get(block.id);
      const theirs = item ? rowOf(item, own) : null;
      const words = theirs?.draft ?? read.words.get(block.id);
      if (!words) continue;
      if (theirs) rows.set(block.id, theirs);
      // A new question of both tabs: written in on one side only, or on both.
      const met = own ? rebase(saved.words.get(block.id) ?? own, own, words) : { draft: words, clash: false };
      if (met.clash) holdChanged(core, block.id, words, item && item.content_rev - 1);
      else core.drafts.set(block.id, met.draft);
      if (theirs && own) {
        core.unsent.add(block.id);
        if (!core.typing.has(block.id)) core.due.add(block.id);
      }
    }
    for (const id of dropEdits(core, saved.drafts.edits, read.drafts.edits)) changed.add(id);
    const blockOf = blocksByRow(core);
    for (const [rowId, edit] of Object.entries(read.drafts.edits)) {
      const id = blockOf.get(rowId);
      const put = saved.drafts.edits[rowId]?.draft;
      if (id === undefined || (put && sameQuestion(put, edit.draft))) continue;
      changed.add(id);
      const own = core.drafts.get(id)!;
      if (!core.unsent.has(id)) { takeEdit(core, id, edit); continue; }
      const met = rebase(put ?? rows.get(id)!.draft, own, edit.draft);
      if (met.clash) holdChanged(core, id, edit.draft);
      else if (met.draft !== own) core.setDraft(id, met.draft);
    }
    const pages = new Map<TestDoc, TestDoc>();
    core.steps.amend((step) => {
      let page = pages.get(step.doc);
      if (!page) pages.set(step.doc, (page = mergePages(saved.view, step.doc, read.doc).doc));
      const drafts = new Map(step.drafts);
      for (const block of page.blocks) if (!drafts.has(block.id) && core.drafts.has(block.id)) drafts.set(block.id, core.drafts.get(block.id)!);
      return { doc: page, drafts };
    });
    Object.assign(saved, savedOf(read));
    core.wire.stale = false;
    core.pageNow();
    core.publish(changed, { doc: oneBlockARow(doc, rows) });
  });
}

/** A question stands on the page once: two tabs may have put the same row there under blocks of their own. */
function oneBlockARow(doc: TestDoc, rows: ReadonlyMap<string, Row>): TestDoc {
  const seen = new Set<string>();
  const blocks = doc.blocks.filter((block) => {
    const row = rows.get(block.id)?.item.id;
    if (row === undefined) return true;
    if (seen.has(row)) return false;
    seen.add(row);
    return true;
  });
  return blocks.length === doc.blocks.length ? doc : { ...doc, blocks };
}
