/**
 * Where unfinished work lives (konstr/DESIGN.md §8.2, konstr/server.md §4). The sheet shows one page; the server keeps it
 * in two pieces under one revision: the document that pupils may get, with only what is whole, and the author's own
 * drafts — new questions without a row, a heading without words, a video without its link, a finished question that is
 * being written anew. `splitWork` cuts the page of the sheet so, `joinWork` puts it together again, and `mergePages`
 * brings two tabs' pages together block by block. All pure.
 */
import type { StoredDrafts } from '../../api/testDocs';
import { NEW_KIND_LIST, type DraftOption, type NewKind } from '../../components/containers/keys/editorModel';
import { newRef, type KindFamily, type KindWords, type SheetDraft } from '../../types/sheet';
import { BLOCK_ID_RE, type DocBlock, type DocResults, type QuestionBlock, type TestDoc } from '../../types/testDoc';
import { DEFAULT_TITLE, docProblems, emptyDoc, isObj, normalizeDoc, sameValue } from './doc';

/** A finished question that is being written anew. `base`: the content_rev it was written over. */
export interface QuestionEdit {
  base: number;
  draft: SheetDraft;
  /** Where each option stood in the row, null for a new one; left out while all stand where they stood. */
  lines?: Array<number | null>;
}
type Bare<T> = T extends DocBlock ? Omit<T, 'id'> : never;
export type OtherBlock = Exclude<DocBlock, QuestionBlock>;
/** What the document does not hold yet, with the block it stands after (null: the first). */
export interface DraftPart {
  id: string;
  after: string | null;
  block: { type: 'question'; points: number; required: boolean; draft: SheetDraft } | Bare<OtherBlock>;
}
export interface Drafts {
  v: 1;
  /** The test has no name yet: the document says «Новый тест». */
  title?: '';
  parts: DraftPart[];
  /** By the row's id. */
  edits: Record<string, QuestionEdit>;
  /** The words after the test while they are not whole. */
  results?: DocResults;
}
/** Well under the server's limit (api/testDocs.ts DRAFTS_MAX_BYTES), so that the next letter still fits. */
export const DRAFTS_STOP_BYTES = 240_000;

// ─────────────────────────────────────────────── reading what was stored

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
const FAMILIES: readonly KindFamily[] = ['choice', 'truefalse', 'short', ...NEW_KIND_LIST];

function readWords(raw: Record<string, unknown>): KindWords {
  const options = (Array.isArray(raw.options) ? raw.options : []).filter(isObj).map((option): DraftOption => ({ text: text(option.text), pictures: texts(option.pictures) }));
  const marks = Array.isArray(raw.correct) ? raw.correct : [];
  const words: KindWords = {
    keepOrder: raw.keepOrder === true,
    short: raw.short === true,
    options,
    correct: marks.filter((at): at is number => Number.isInteger(at) && (at as number) >= 0 && (at as number) < options.length),
    forms: text(raw.forms),
  };
  if (typeof raw.multiple === 'boolean') words.multiple = raw.multiple;
  if (typeof raw.partial === 'boolean') words.partial = raw.partial;
  if (raw.trueFalse === true) words.trueFalse = true;
  if (NEW_KIND_LIST.includes(raw.kind as NewKind)) words.kind = raw.kind as NewKind;
  for (const name of ['numbers', 'tolerance', 'unit'] as const) if (typeof raw[name] === 'string') words[name] = raw[name] as string;
  for (const name of ['rights', 'extras', 'gaps', 'materialIds'] as const) if (Array.isArray(raw[name])) words[name] = texts(raw[name]);
  return words;
}

/** A question as it was stored, every field of its own type; null when it is not one. */
export function readDraft(raw: unknown): SheetDraft | null {
  if (!isObj(raw)) return null;
  const draft: SheetDraft = { stem: text(raw.stem), stemPictures: texts(raw.stemPictures), code: raw.code === true, explanation: text(raw.explanation), ...readWords(raw) };
  if (typeof raw.points === 'string') draft.points = raw.points;
  if (raw.sampleKey === true) draft.sampleKey = true;
  if (isObj(raw.aside)) {
    const aside: NonNullable<SheetDraft['aside']> = {};
    for (const family of FAMILIES) if (isObj(raw.aside[family])) aside[family] = readWords(raw.aside[family] as Record<string, unknown>);
    draft.aside = aside;
  }
  return draft;
}

/** Another part as it was stored, its words allowed to be missing: the shape comes from the same block with sample words. */
function readOther(raw: Record<string, unknown>, id: string): OtherBlock | null {
  const empty: Record<string, Record<string, string>> = { heading: { text: 'x' }, text: { text: 'x' }, note: { text: 'x' }, image: { path: `${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}/${'0'.repeat(64)}.png` }, video: { url: 'https://youtu.be/00000000000' } };
  const needs = empty[text(raw.type)] ?? {};
  const whole = normalizeDoc({ blocks: [{ ...raw, ...needs, id }] }).doc.blocks[0];
  if (!whole || whole.type === 'question') return null;
  return { ...whole, ...Object.fromEntries(Object.keys(needs).map((name) => [name, text(raw[name])])) } as OtherBlock;
}

function readPart(raw: unknown): DraftPart | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !BLOCK_ID_RE.test(raw.id) || !isObj(raw.block)) return null;
  const place = { id: raw.id, after: typeof raw.after === 'string' ? raw.after : null };
  if (raw.block.type !== 'question') {
    const other = readOther(raw.block, raw.id);
    if (!other) return null;
    const { id: _id, ...block } = other;
    return { ...place, block: block as Bare<OtherBlock> };
  }
  const draft = readDraft(raw.block.draft);
  if (!draft) return null;
  const points = Number(raw.block.points);
  return { ...place, block: { type: 'question', points: Number.isInteger(points) && points >= 1 && points <= 100 ? points : 1, required: raw.block.required === true, draft } };
}

function readResults(raw: unknown): DocResults | null {
  if (!isObj(raw)) return null;
  const bands = (Array.isArray(raw.bands) ? raw.bands : []).filter(isObj).map((band) => ({
    from: Number(band.from) || 0, to: Number(band.to) || 0, title: text(band.title), text: text(band.text), image: typeof band.image === 'string' ? band.image : null,
  }));
  return { bands, cta: isObj(raw.cta) ? { label: text(raw.cta.label), url: text(raw.cta.url) } : null };
}

/** The stored drafts made safe. The server does not look inside them, so nothing in them is taken on trust. */
export function readDrafts(raw: unknown): Drafts {
  const drafts: Drafts = { v: 1, parts: [], edits: {} };
  if (!isObj(raw) || raw.v !== 1) return drafts;
  if (raw.title === '') drafts.title = '';
  const ids = new Set<string>();
  for (const entry of Array.isArray(raw.parts) ? raw.parts : []) {
    const part = readPart(entry);
    if (!part || ids.has(part.id)) continue;
    ids.add(part.id);
    drafts.parts.push(part);
  }
  const edits = isObj(raw.edits) ? raw.edits : {};
  // jsonb gives the keys back in an order of its own: sorted, two readings of the same drafts are the same text.
  for (const id of Object.keys(edits).sort()) {
    const entry = edits[id];
    const draft = isObj(entry) ? readDraft(entry.draft) : null;
    if (!isObj(entry) || !draft || !Number.isInteger(entry.base)) continue;
    drafts.edits[id] = { base: entry.base as number, draft, ...(Array.isArray(entry.lines) ? { lines: entry.lines.map((at) => (Number.isInteger(at) ? (at as number) : null)) } : {}) };
  }
  const results = readResults(raw.results);
  if (results) drafts.results = results;
  return drafts;
}
/** What a save sends: `{}` for nothing unfinished. */
export const draftsToStore = (drafts: Drafts): StoredDrafts =>
  drafts.title === undefined && !drafts.parts.length && !Object.keys(drafts.edits).length && !drafts.results ? {} : ({ ...drafts } as StoredDrafts);

// ─────────────────────────────────────────────── the page cut in two, and whole again

const kept = new WeakMap<DocBlock, boolean>();
/** The server takes this part as it is. Asked once of a block: a save looks at all of them. */
export function wholeBlock(block: OtherBlock, containerId: string): boolean {
  let whole = kept.get(block);
  if (whole === undefined) {
    whole = docProblems({ ...emptyDoc('x'), blocks: [block] }, [], containerId).length === 0;
    kept.set(block, whole);
  }
  return whole;
}

export interface Work {
  doc: TestDoc;
  drafts: Drafts;
}
/** The page of the sheet as the server keeps it. `hasRow`: the question is a row already; `draftOf`: its words. */
export function splitWork(page: TestDoc, hasRow: (blockId: string) => boolean, draftOf: (blockId: string) => SheetDraft, edits: Drafts['edits'], containerId: string): Work {
  const drafts: Drafts = { v: 1, parts: [], edits };
  const named = page.title.trim() !== '';
  if (!named) drafts.title = '';
  const title = named ? page.title : DEFAULT_TITLE;
  const blocks: DocBlock[] = [];
  let after: string | null = null;
  for (const block of page.blocks) {
    // The cover carries the name of the test, so it goes without one just as the test does.
    const sent = block.type === 'cover' && !block.title.trim() ? { ...block, title } : block;
    if (sent.type === 'question') {
      if (hasRow(sent.id)) blocks.push(sent);
      else drafts.parts.push({ id: sent.id, after, block: { type: 'question', points: sent.points, required: sent.required, draft: draftOf(sent.id) } });
    } else if (wholeBlock(sent, containerId)) blocks.push(sent);
    else {
      const { id, ...body } = sent;
      drafts.parts.push({ id, after, block: body as Bare<OtherBlock> });
    }
    after = block.id;
  }
  let { results } = page;
  if (docProblems({ ...emptyDoc('x'), results }, [], containerId).length) {
    drafts.results = results;
    results = normalizeDoc({ results }).doc.results;
  }
  return { doc: { ...page, title, blocks, results }, drafts };
}

export interface Joined {
  /** The page of the sheet; a question without a row holds newRef(id). */
  doc: TestDoc;
  /** The words of the questions that have no row yet, by block. */
  words: Map<string, SheetDraft>;
}
/**
 * The page of the sheet out of what is stored. `rowOf`: the row made for a new question whose page was not saved any
 * more (the tab was closed between the two): the question takes it and is not made twice. A block whose row is gone is
 * no longer on the page; with `revive` it stays as a new question when words were written in it.
 */
export function joinWork(stored: TestDoc, drafts: Drafts, rowIds: ReadonlySet<string>, rowOf: (blockId: string) => string | undefined, revive = false): Joined {
  const words = new Map<string, SheetDraft>();
  let blocks = stored.blocks.flatMap((block): DocBlock[] => {
    if (block.type !== 'question' || rowIds.has(block.item_id)) return [block];
    const edit = revive ? drafts.edits[block.item_id] : undefined;
    if (!edit) return [];
    words.set(block.id, edit.draft);
    return [{ ...block, item_id: newRef(block.id) }];
  });
  const here = new Set(blocks.map((block) => block.id));
  const taken = new Set(blocks.flatMap((block) => (block.type === 'question' ? [block.item_id] : [])));
  for (const { id, after, block } of drafts.parts) {
    if (here.has(id)) continue;
    let made: DocBlock;
    if (block.type === 'question') {
      const row = rowOf(id);
      if (row !== undefined && taken.has(row)) continue;
      if (row === undefined) words.set(id, block.draft);
      made = { type: 'question', id, item_id: row ?? newRef(id), points: block.points, required: block.required };
    } else made = { ...block, id } as DocBlock;
    const at = after === null ? 0 : blocks.findIndex((entry) => entry.id === after) + 1;
    blocks = after !== null && at === 0 ? [...blocks, made] : [...blocks.slice(0, at), made, ...blocks.slice(at)];
    here.add(id);
  }
  const unnamed = drafts.title === '';
  if (unnamed) blocks = blocks.map((block) => (block.type === 'cover' && block.title === stored.title ? { ...block, title: '' } : block));
  return { doc: { ...stored, title: unnamed ? '' : stored.title, blocks, results: drafts.results ?? stored.results }, words };
}

// ─────────────────────────────────────────────── two tabs, one page

/** A question on the page is its place and its points; its words are the row's affair. */
const stamp = (block: DocBlock): unknown => (block.type === 'question' ? [block.points, block.required] : block);

export interface Merged {
  doc: TestDoc;
  /** Both changed one part of the page, each in its own way: only a person can say which stays. */
  clash: boolean;
}
/**
 * Two pages made from one. What only one side touched is taken from that side; new blocks of both stay, each behind the
 * block it was put after. `sent`: what this tab had sent without hearing an answer, so its own words do not look like
 * someone else's. `theirsWin`: at a clash their side stays (the author pressed «Обновить»), else this tab's.
 */
export function mergePages(base: TestDoc, mine: TestDoc, theirs: TestDoc, { sent = base, theirsWin = false }: { sent?: TestDoc; theirsWin?: boolean } = {}): Merged {
  let clash = false;
  const theirsOf = (b: unknown, m: unknown, t: unknown, s: unknown): boolean => {
    if (sameValue(m, b)) return true;
    if (sameValue(t, b) || sameValue(t, s) || sameValue(t, m)) return false;
    clash = true;
    return theirsWin;
  };
  const page: TestDoc = { ...mine, theme: { ...mine.theme } };
  for (const field of ['title', 'layout', 'results'] as const) if (theirsOf(base[field], mine[field], theirs[field], sent[field])) Object.assign(page, { [field]: theirs[field] });
  for (const field of Object.keys(mine.theme) as Array<keyof TestDoc['theme']>) {
    if (theirsOf(base.theme[field], mine.theme[field], theirs.theme[field], sent.theme[field])) Object.assign(page.theme, { [field]: theirs.theme[field] });
  }

  const [inBase, inMine, inTheirs, inSent] = [base, mine, theirs, sent].map((doc) => new Map(doc.blocks.map((block) => [block.id, block])));
  const of = (blocks: Map<string, DocBlock>, id: string) => { const block = blocks.get(id); return block && stamp(block); };
  const stays = new Map<string, DocBlock>();
  for (const id of new Set([...inMine.keys(), ...inTheirs.keys()])) {
    const [m, t] = [inMine.get(id), inTheirs.get(id)];
    const b = of(inBase, id);
    if (m && t) stays.set(id, theirsOf(b, stamp(m), stamp(t), of(inSent, id)) ? t : m);
    // Gone on one side: it stays only when it is new on the other, or was written in there since.
    else if (m && (!b || !sameValue(stamp(m), b))) stays.set(id, m);
    else if (t && (!b || !sameValue(stamp(t), b))) stays.set(id, t);
  }
  const common = (doc: TestDoc) => doc.blocks.map((block) => block.id).filter((id) => inBase.has(id) && inMine.has(id) && inTheirs.has(id));
  const moved = (doc: TestDoc) => !sameValue(common(doc), common(base));
  const [first, second] = moved(mine) || !moved(theirs) ? [mine, theirs] : [theirs, mine];
  const order = first.blocks.map((block) => block.id).filter((id) => stays.has(id));
  const placed = new Set(order);
  let before: string | null = null;
  for (const { id } of second.blocks) {
    if (stays.has(id) && !placed.has(id)) {
      order.splice(before === null ? 0 : order.indexOf(before) + 1, 0, id);
      placed.add(id);
    }
    if (placed.has(id)) before = id;
  }
  page.blocks = order.map((id) => stays.get(id)!);
  return { doc: page, clash };
}

// ─────────────────────────────────────────────── for the earlier view

/** The unfinished questions as plain words, for a page that cannot open them (`?old=1`): everything that was written in each. */
export function unfinishedWords(raw: unknown): string[] {
  const drafts = readDrafts(raw);
  const asked = [...drafts.parts.flatMap(({ block }) => (block.type === 'question' ? [block.draft] : [])), ...Object.values(drafts.edits).map((edit) => edit.draft)];
  const said = ({ stem, options, rights = [], extras = [], gaps = [], forms, numbers = '', explanation }: SheetDraft) =>
    [stem, ...options.map(({ text }, at) => [text.trim(), rights[at]?.trim()].filter(Boolean).join(' — ')), ...extras, ...gaps, forms, numbers, explanation];
  return asked.map((draft) => said(draft).map((line) => line.trim()).filter(Boolean).join('\n')).filter(Boolean);
}
