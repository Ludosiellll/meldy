/**
 * The questions and the page of the sheet as pure functions (konstr/DESIGN.md §2): empty questions, a kind changed there
 * and back, what is missing, what is sent. The data, its fake, the sheet and the check read them from here, so that
 * «не дописан» means one thing everywhere. The draft itself is the editor's (components/containers/keys/editorModel.ts).
 */
import type { QuestionType } from '../../components/studio/copyStudio';
import { draftOf, draftProblems, emptyDraft, fieldText, rightItems, stemText, typedDraft, type Draft, type DraftOption, type FieldPath } from '../../components/containers/keys/editorModel';
import { typeOf } from '../../components/test/buildModel';
import { BUILD } from '../../components/test/copyTest';
import type { TestItem } from '../../types/container';
import type { ItemPeople } from '../../types/itemRule';
import type { KindFamily, KindWords, Lack, MayWhat, SheetDraft, SheetField, SheetHead, SheetHold } from '../../types/sheet';
import { DOC_PAGE_BLOCKS, type CoverBlock, type DocBlock, type DocBlockType, type QuestionBlock, type TestDoc } from '../../types/testDoc';
import { gapCount } from '../kinds/cloze';
import { canonicalNumber } from '../kinds/number';
import { newBlock } from './doc';
import { pageRanges, type PageRange } from './pages';

// ─────────────────────────────────────────────── the kind

export function sheetKind(draft: SheetDraft): QuestionType {
  if (draft.kind) return draft.kind;
  if (draft.short) return 'short';
  if (draft.trueFalse) return 'truefalse';
  return draft.multiple || draft.correct.length > 1 ? 'multiple' : 'single';
}
export const familyOf = (kind: QuestionType): KindFamily => (kind === 'single' || kind === 'multiple' ? 'choice' : kind);

/** The question of a row, ready to be written in. */
export function sheetDraft(item: TestItem): SheetDraft {
  return typeOf(item) === 'truefalse' ? { ...draftOf(item), trueFalse: true } : draftOf(item);
}

const line = (text = ''): DraftOption => ({ text, pictures: [] });
const lines = (n: number) => Array.from({ length: n }, () => line());
/** …and what every kind has. */
export const sharedOf = (draft: Draft) => ({ stem: draft.stem, stemPictures: draft.stemPictures, code: draft.code, explanation: draft.explanation, points: draft.points });

/** The empty fields of a kind. No sample words: a field's hint is the page's, never the question's. */
function emptyWords(kind: QuestionType): KindWords {
  const base: KindWords = { keepOrder: false, short: false, options: [], correct: [], multiple: false, forms: '', partial: false };
  switch (kind) {
    case 'single': return { ...base, options: lines(4) };
    case 'multiple': return { ...base, options: lines(4), multiple: true };
    case 'truefalse': return { ...base, options: [line(BUILD.trueWord), line(BUILD.falseWord)], keepOrder: true, trueFalse: true };
    case 'short': return { ...base, short: true };
    case 'number': return { ...base, kind, numbers: '', tolerance: '', unit: '' };
    case 'order': return { ...base, kind, options: lines(3) };
    case 'match': return { ...base, kind, options: lines(2), rights: ['', ''], extras: [] };
    case 'cloze': return { ...base, kind, gaps: [] };
    case 'essay': return { ...base, kind, materialIds: [] };
  }
}
/** A new question: nothing in it but its fields. */
export const blankDraft = (kind: QuestionType): SheetDraft => ({ ...sharedOf(emptyDraft()), ...emptyWords(kind) });

const KIND_FIELDS = ['keepOrder', 'short', 'options', 'correct', 'multiple', 'forms', 'kind', 'numbers', 'tolerance', 'unit', 'rights', 'extras', 'gaps', 'materialIds', 'partial', 'trueFalse'] as const satisfies ReadonlyArray<keyof KindWords>;
/** What is the kind's own in a question… */
export const wordsOf = (draft: SheetDraft): KindWords => Object.fromEntries(KIND_FIELDS.filter((field) => draft[field] !== undefined).map((field) => [field, draft[field]])) as unknown as KindWords;

/** What a kind seen for the first time takes from the words already there: options become items, a right one the answer. */
function carried(kind: QuestionType, from: SheetDraft): KindWords {
  const made = emptyWords(kind);
  const choice = familyOf(sheetKind(from)) === 'choice' ? from : from.aside?.choice;
  const words = (choice?.options ?? []).map((option) => option.text).filter((text) => text.trim());
  const right = (choice?.correct ?? []).map((at) => choice?.options[at]?.text ?? '').filter((text) => text.trim());
  switch (kind) {
    case 'short': return { ...made, forms: joinForms(right) };
    case 'number': return right[0] && canonicalNumber(right[0]) !== null ? { ...made, numbers: right[0] } : made;
    case 'order': return words.length ? { ...made, options: words.map(line) } : made;
    case 'match': return words.length ? { ...made, options: words.map(line), rights: words.map(() => '') } : made;
    case 'single':
    case 'multiple': {
      const said = from.kind === 'order' ? from.options.map((option) => option.text) : from.short ? formList(from) : from.kind === 'number' ? [from.numbers ?? ''] : [];
      const kept = said.filter((text) => text.trim());
      if (!kept.length) return made;
      return { ...made, options: [...kept.map(line), ...lines(Math.max(0, 4 - kept.length))].slice(0, Math.max(4, kept.length)), correct: from.kind === 'order' ? [] : [0] };
    }
    default: return made;
  }
}

/** The same question of another kind: its words stay, and the kind left behind is kept whole for the way back. */
export function turnKind(draft: SheetDraft, to: QuestionType): SheetDraft {
  const from = sheetKind(draft);
  if (from === to) return draft;
  if (familyOf(from) === 'choice' && familyOf(to) === 'choice') {
    if (to === 'single') return { ...draft, multiple: false, partial: false, correct: draft.correct.slice(0, 1), aside: { ...draft.aside, choice: wordsOf(draft) } };
    // The other marks come back only to the same options: after a change of the list they would mark other lines.
    const before = draft.aside?.choice;
    const same = before?.multiple && JSON.stringify(before.options) === JSON.stringify(draft.options) && draft.correct.every((at) => before.correct.includes(at));
    return { ...draft, multiple: true, ...(same ? { correct: before.correct, partial: before.partial } : {}) };
  }
  const aside = { ...draft.aside, [familyOf(from)]: wordsOf(draft) };
  const kept = aside[familyOf(to)];
  const next: SheetDraft = { ...sharedOf(draft), ...(kept ?? carried(to, draft)), aside };
  if (to === 'single' || to === 'multiple') return { ...next, multiple: to === 'multiple', correct: to === 'single' ? next.correct.slice(0, 1) : next.correct };
  return next;
}

// ─────────────────────────────────────────────── the fields

/** The accepted words of a short answer, one a field; an empty last one is a field just added. */
export const formList = (draft: Pick<Draft, 'forms'>): string[] => draft.forms.split(/; ?/);
/** «;» parts the words in the draft, so one typed inside a word becomes a comma. */
export const joinForms = (forms: readonly string[]): string => forms.map((form) => form.replace(/;/g, ',')).join('; ');

const PATHS: Partial<Record<string, FieldPath>> = { stem: 'stem', why: 'explanation', num: 'numbers', tol: 'tolerance', unit: 'unit' };
const NAMES: Partial<Record<string, string>> = { opt: 'option', item: 'option', left: 'option', right: 'right', extra: 'extra', gap: 'gap' };
function pathOf(field: SheetField): FieldPath | null {
  const [name, at] = field.split(':');
  if (at === undefined) return PATHS[name] ?? null;
  return NAMES[name] ? (`${NAMES[name]}:${at}` as FieldPath) : null;
}
const formAt = (field: SheetField): number | null => (field.startsWith('form:') ? Number(field.slice(5)) : null);

/** The words a field of a question shows. */
export function fieldWords(draft: SheetDraft, field: SheetField): string {
  const form = formAt(field);
  if (form !== null) return formList(draft)[form] ?? '';
  const path = pathOf(field);
  return path ? fieldText(draft, path) : '';
}
/** The question after `text` was typed into the field. */
export function typed(draft: SheetDraft, field: SheetField, text: string): SheetDraft {
  const form = formAt(field);
  if (form !== null) return { ...draft, forms: joinForms(formList(draft).map((was, at) => (at === form ? text : was))) };
  const path = pathOf(field);
  return path ? { ...draft, ...typedDraft(draft, path, text) } : draft;
}

// ─────────────────────────────────────────────── what is sent, what is missing

const filled = (option: DraftOption) => option.text.trim() !== '' || option.pictures.length > 0;
const some = (list: readonly string[] | undefined) => (list ?? []).filter((text) => text.trim());

/** The question without its empty lines and without the memory of other kinds: what goes to the server. */
export function cleanDraft(draft: SheetDraft): SheetDraft {
  const { aside: _aside, ...own } = draft;
  switch (sheetKind(draft)) {
    case 'single':
    case 'multiple': {
      const kept = draft.options.map((option, at) => (filled(option) ? at : -1)).filter((at) => at >= 0);
      if (kept.length === draft.options.length) return own;
      return { ...own, options: kept.map((at) => draft.options[at]), correct: draft.correct.map((at) => kept.indexOf(at)).filter((at) => at >= 0) };
    }
    case 'short': return { ...own, forms: joinForms(some(formList(draft))) };
    case 'order': return { ...own, options: draft.options.filter(filled) };
    case 'match': {
      const kept = draft.options.map((option, at) => (filled(option) || (draft.rights?.[at] ?? '').trim() ? at : -1)).filter((at) => at >= 0);
      return { ...own, options: kept.map((at) => draft.options[at]), rights: kept.map((at) => draft.rights?.[at] ?? ''), extras: some(draft.extras) };
    }
    case 'cloze': return { ...own, gaps: Array.from({ length: gapCount(draft.stem) }, (_, at) => draft.gaps?.[at] ?? '') };
    default: return own;
  }
}

/** A question that was left: its empty lines go once enough written ones remain. The memory of other kinds stays. */
export function tidyDraft(draft: SheetDraft): SheetDraft {
  const clean = cleanDraft(draft);
  const kind = sheetKind(draft);
  const enough = kind === 'short' || clean.options.length >= 2 || !['single', 'multiple', 'order', 'match'].includes(kind);
  if (!enough) return draft;
  const same = (['options', 'forms', 'extras'] as const).every((field) => JSON.stringify(clean[field]) === JSON.stringify(draft[field]));
  return same ? draft : { ...draft, options: clean.options, correct: clean.correct, forms: clean.forms, rights: clean.rights, extras: clean.extras };
}

const written = (draft: SheetDraft): boolean =>
  [draft.stem, draft.explanation, draft.forms, draft.numbers ?? '', ...draft.options.map((option) => option.text), ...(draft.rights ?? []), ...(draft.extras ?? []), ...(draft.gaps ?? [])].some((words) => words.trim() !== '');
/** Something has been written in the test: a name, a word, a picture. Empty questions and parts alone are not a test yet. */
export const begun = (doc: TestDoc, drafts: ReadonlyMap<string, SheetDraft>): boolean =>
  doc.title.trim() !== ''
  || doc.blocks.some((block) => {
    const draft = block.type === 'question' ? drafts.get(block.id) : undefined;
    if (draft) return written({ ...draft, options: sheetKind(draft) === 'truefalse' ? [] : draft.options });
    return Object.entries(block).some(([key, value]) => ['text', 'title', 'url', 'path', 'caption', 'subtitle'].includes(key) && typeof value === 'string' && value.trim() !== '');
  });

/** What the question still lacks, the first thing first; null: the server can take it. */
export function lackOf(draft: SheetDraft): Lack | null {
  const kind = sheetKind(draft);
  const now = cleanDraft(draft);
  if (!stemText(now).trim()) return kind === 'truefalse' ? 'statement' : 'stem';
  switch (kind) {
    case 'single':
    case 'multiple':
      if (now.options.length < 2) return 'options';
      if (!now.correct.length) return 'answer';
      break;
    case 'truefalse':
      if (!now.correct.length) return 'answer';
      break;
    case 'short':
      if (!now.forms) return 'answer';
      break;
    case 'number':
      if (!(now.numbers ?? '').trim() || (now.numbers ?? '').split(';').some((part) => part.trim() && canonicalNumber(part) === null)) return 'number';
      break;
    case 'order':
      if (now.options.length < 2) return 'items';
      break;
    case 'match':
      if (now.options.length < 2) return 'pairs';
      if (now.options.some((option, at) => !filled(option) || !(now.rights?.[at] ?? '').trim())) return 'pair';
      break;
    case 'cloze': {
      const gaps = now.gaps ?? [];
      if (!gaps.length) return 'gaps';
      const empty = gaps.findIndex((gap) => !gap.replace(/;/g, '').trim());
      if (empty >= 0) return `gap:${empty}`;
      break;
    }
    case 'essay':
      break;
  }
  const refused = draftProblems(now)[0];
  return refused ? `refused:${refused}` : null;
}

/** «от 97,9 до 98,1»: the numbers a tolerance lets in; null without one, or while the number is not a number. */
export function numberRange(draft: Pick<Draft, 'numbers' | 'tolerance' | 'unit'>): { from: string; to: string; unit: string } | null {
  const n = canonicalNumber(draft.numbers ?? '');
  const by = Number(canonicalNumber(draft.tolerance ?? '') ?? 0);
  if (n === null || !(by > 0)) return null;
  const show = (value: number) => String(Number(value.toFixed(6))).replace('.', ',').replace('-', '−');
  return { from: show(Number(n) - by), to: show(Number(n) + by), unit: (draft.unit ?? '').trim() };
}

/** The right side of a match as a person reads it: pairs, then the answers without one. */
export const rightsOf = (draft: SheetDraft): string[] => rightItems(cleanDraft(draft));

// ─────────────────────────────────────────────── the rule, known in advance

/**
 * Why a press would be refused, from the people the page last read of; null: ask the server. It is a kindness, not the
 * rule: whether an option was chosen, only the server knows.
 */
export function refusal(people: ItemPeople, what: MayWhat): Extract<SheetHold, { status: 'closed' }> | null {
  const closed = people.writing > 0 || (people.answered > 0 && (what === 'kind' || what === 'count'));
  return closed ? { status: 'closed', what, chosen: 0, ...people } : null;
}

// ─────────────────────────────────────────────── the page

/** A new part with nothing written in it: the hint is the field's. */
export function blankPart(type: Exclude<DocBlockType, 'question' | 'cover'>): Exclude<DocBlock, QuestionBlock> {
  const block = newBlock(type) as Exclude<DocBlock, QuestionBlock>;
  return block.type === 'heading' || block.type === 'text' || block.type === 'note' ? { ...block, text: '' } : block;
}

const coverOfHead = (doc: TestDoc): CoverBlock | null => {
  const first = doc.blocks[0];
  return first?.type === 'cover' && first.title.trim() === doc.title.trim() ? first : null;
};
/** The head of the sheet. A cover that stands first under the same name is the head; any other stays a part of the page. */
export function headOf(doc: TestDoc): SheetHead {
  const cover = coverOfHead(doc);
  return { title: doc.title, sub: cover?.subtitle ?? '', image: cover?.image ?? null, cover };
}
/** The page after its head was written in: a line or a picture needs a cover, and a cover that lost both is not kept. */
export function withHead(doc: TestDoc, patch: Partial<Pick<SheetHead, 'title' | 'sub' | 'image'>>): TestDoc {
  const { cover, sub, image } = headOf(doc);
  const title = patch.title ?? doc.title;
  const next = { sub: patch.sub ?? sub, image: patch.image === undefined ? image : patch.image };
  const rest = cover ? doc.blocks.slice(1) : doc.blocks;
  const emptied = !next.sub && !next.image && (patch.sub !== undefined || patch.image !== undefined);
  if (emptied || (!cover && !next.sub && !next.image)) return { ...doc, title, blocks: cover ? rest : doc.blocks };
  return { ...doc, title, blocks: [{ ...(cover ?? newBlock('cover')), title, subtitle: next.sub, image: next.image }, ...rest] };
}

/** The number of every question by its block's id. */
export function numbersIn(doc: Pick<TestDoc, 'blocks'>): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const block of doc.blocks) if (block.type === 'question') numbers.set(block.id, numbers.size + 1);
  return numbers;
}

/** One sheet up to 400 parts, then a page of the test at a time. */
export function sheetPages(doc: Pick<TestDoc, 'blocks'>): { paged: boolean; ranges: PageRange[] } {
  return doc.blocks.length > DOC_PAGE_BLOCKS ? { paged: true, ranges: pageRanges(doc.blocks) } : { paged: false, ranges: [{ start: 0, end: doc.blocks.length }] };
}
/** The page of the sheet that shows this block (0 when the whole test is one sheet). */
export function sheetPageOf(doc: Pick<TestDoc, 'blocks'>, id: string): number {
  const at = doc.blocks.findIndex((block) => block.id === id);
  return Math.max(0, sheetPages(doc).ranges.findIndex((range) => at >= range.start && at < range.end));
}
