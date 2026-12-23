/**
 * How a change of a question reaches its row (konstr/server.md §2). The server knows an option by its words, so it can
 * follow a pupil's answer only while one call does one thing: first the words at their old places, then a new option,
 * then what was taken away and the new order. Here is the next such call, worked out from the row as it is and the
 * question as it should be; asked again after every answer, it ends when there is nothing left to send. Pure, but for
 * one mark: which option is which is remembered beside the option itself, because «г» written after «в» was removed and
 * «в» corrected to «г» read the same.
 */
import { AI_KEY } from '../../components/containers/aiKey';
import { draftProblems, formsOf, patchOf, type DraftOption } from '../../components/containers/keys/editorModel';
import { BUILD } from '../../components/test/copyTest';
import type { ItemChangeSaved, SeenItem } from '../../types/itemRule';
import { PARTIAL_KINDS, type ItemImages, type ItemPatch, type TestItem } from '../../types/container';
import type { SheetDraft } from '../../types/sheet';
import { gapCount } from '../kinds/cloze';
import { putBack, putBackShape } from './changeRule';
import { sameValue } from './doc';
import { cleanDraft, familyOf, lackOf, sharedOf, sheetDraft, sheetKind, wordsOf } from './sheetModel';

// ─────────────────────────────────────────────── which option is which

type Line = number;
const lines = new WeakMap<DraftOption, Line>();
let lastLine = 0;
export function lineOf(option: DraftOption): Line {
  let line = lines.get(option);
  if (line === undefined) lines.set(option, (line = lastLine += 1));
  return line;
}
/** The option is not in the row yet: what is done with it is nobody's affair but the author's. */
export const isNewLine = (row: SheetDraft, option: DraftOption): boolean => !row.options.some((own) => lineOf(own) === lineOf(option));
const linesIn = (draft: SheetDraft): Line[] => draft.options.map(lineOf);
const sameLine = (a: DraftOption, b: DraftOption) => a.text.trim() === b.text.trim() && sameValue(a.pictures, b.pictures);

/**
 * The options of a changed question keep who they are: the same object, else the same words (their own place first),
 * else — in a list as long as it was — the same place: that is typing. The rest are new. `known`: options of before.
 */
export function followLines(known: readonly DraftOption[], next: readonly DraftOption[]): void {
  if (known === next) return;
  const free = new Map(known.map((option, at) => [lineOf(option), at]));
  const strangers: number[] = [];
  next.forEach((option, at) => {
    const line = lines.get(option);
    if (line === undefined) strangers.push(at);
    else free.delete(line);
  });
  const take = (at: number, from: number) => {
    const line = lineOf(known[from]);
    lines.set(next[at], line);
    free.delete(line);
  };
  const lost = strangers.filter((at) => {
    const places = [...free.values()].filter((from) => sameLine(known[from], next[at]));
    if (!places.length) return true;
    take(at, places.includes(at) ? at : places[0]);
    return false;
  });
  if (known.length === next.length) for (const at of lost) if (free.has(lineOf(known[at]))) take(at, at);
}
/** Where each option stands in the row, null for a new one; undefined while all stand where they stood. */
export function placesOf(row: SheetDraft, draft: SheetDraft): Array<number | null> | undefined {
  const at = linesIn(row);
  const places = draft.options.map((option) => { const place = at.indexOf(lineOf(option)); return place < 0 ? null : place; });
  return places.length === at.length && places.every((place, i) => place === i) ? undefined : places;
}
/** The other way: a draft read back from the store takes its options' places in the row. */
export function rememberPlaces(row: SheetDraft, draft: SheetDraft, places: ReadonlyArray<number | null> | undefined): void {
  draft.options.forEach((option, at) => {
    const from = row.options[places ? (places[at] ?? -1) : at];
    if (from) lines.set(option, lineOf(from));
  });
}

// ─────────────────────────────────────────────── the row

/** A question as the server has it: the row, and the same as a draft whose options are known by name. */
export interface Row {
  item: SeenItem;
  draft: SheetDraft;
}
/** `before`: the same row as it was, so that its options go on being themselves. */
export function rowOf(item: SeenItem, before?: SheetDraft): Row {
  const draft = sheetDraft(item);
  if (before) followLines(before.options, draft.options);
  return { item, draft };
}

/** The fields a patch and a row hold alike: saved as sent, so kept as sent. */
const KEPT_AS_SENT = [
  'stem', 'options', 'correct', 'answers', 'kind', 'file_no', 'topic', 'code', 'keep_order', 'images', 'explanation', 'tolerance', 'unit', 'partial', 'material_ids', 'points',
] as const satisfies ReadonlyArray<keyof ItemPatch & keyof TestItem>;

/**
 * The local copy of a row after container_item_update. It must hold every field the patch sent: a question is saved when
 * nothing in its draft differs from this row, so a field left out keeps it «не сохранён» for ever. A new kind takes away
 * what only the old one had, and a new key becomes the author's own, as the server does both.
 */
export function patchedRow(patch: ItemPatch, rev: number): Partial<TestItem> {
  const local: Partial<TestItem> = { rev };
  if (patch.kind !== undefined) {
    if (patch.kind !== 'number') Object.assign(local, { tolerance: null, unit: null });
    if (!PARTIAL_KINDS.includes(patch.kind)) local.partial = false;
    if (patch.kind !== 'essay') local.material_ids = [];
  }
  for (const field of KEPT_AS_SENT) if (patch[field] !== undefined) Object.assign(local, { [field]: patch[field] });
  const newKey = patch.correct !== undefined || patch.answers !== undefined || patch.tolerance !== undefined || patch.unit !== undefined;
  if (patch.key_source !== undefined) local.key_source = patch.key_source;
  else if (newKey) local.key_source = 'manual';
  return local;
}
/** The row after its server said «saved»: with the numbers of the answer, never counted here. */
export function rowAfter(row: Row, stage: Stage, answer: ItemChangeSaved): Row {
  const flags = answer.ai_key ? row.item.flags : row.item.flags.filter((flag) => flag !== AI_KEY);
  const item: SeenItem = { ...row.item, ...patchedRow(stage.patch, answer.rev), flags, content_rev: answer.content_rev };
  const draft = sheetDraft(item);
  draft.options.forEach((option, at) => { const sent = stage.draft.options[at]; if (sent) lines.set(option, lineOf(sent)); });
  return { item, draft };
}

// ─────────────────────────────────────────────── what the server takes

/** 'whole': pupils get it; 'bare': the server keeps it, but without a right answer nobody gets it; null: not yet. */
export function readiness(draft: SheetDraft): 'whole' | 'bare' | null {
  const lack = lackOf(draft);
  if (!lack) return 'whole';
  const chosen = ['single', 'multiple', 'truefalse'].includes(sheetKind(draft));
  return lack === 'answer' && chosen && !draft.sampleKey && draftProblems(cleanDraft(draft)).length === 0 ? 'bare' : null;
}
/** A finished question never loses its right answer in the row: pupils keep its last whole version instead. */
export const rowTakes = (row: Row, draft: SheetDraft): boolean => {
  const ready = readiness(draft);
  return ready === 'whole' || (ready === 'bare' && lackOf(row.draft) !== null);
};

// ─────────────────────────────────────────────── the next call

export interface Stage {
  draft: SheetDraft;
  patch: ItemPatch;
}
/** The kinds that keep a list of lines, by what the server compares them with. */
function listOf(draft: SheetDraft): 'choice' | 'order' | 'match' | null {
  const family = familyOf(sheetKind(draft));
  return family === 'choice' || family === 'truefalse' ? 'choice' : family === 'order' || family === 'match' ? family : null;
}
/** The new words on the row's own lines: nothing moves, nothing is added, the right answer is the row's. */
function wordsFirst(row: SheetDraft, target: SheetDraft): SheetDraft | null {
  const gaps = (draft: SheetDraft) => (draft.kind === 'cloze' ? gapCount(draft.stem) : 0);
  if (gaps(row) !== gaps(target)) return null;
  const next: SheetDraft = { ...sharedOf(target), ...wordsOf(row), ...(row.sampleKey ? { sampleKey: true } : {}) };
  if (sheetKind(row) === sheetKind(target)) next.keepOrder = target.keepOrder;
  if (target.kind === 'essay' && row.kind === 'essay') next.materialIds = target.materialIds;
  if (!listOf(row) || listOf(row) !== listOf(target)) return next;
  const now = new Map(target.options.map((option, at) => [lineOf(option), at]));
  const places = row.options.map((option) => now.get(lineOf(option)));
  next.options = row.options.map((option, i) => { const at = places[i]; return at === undefined ? option : target.options[at]; });
  if (row.kind === 'match') {
    next.rights = (row.rights ?? []).map((right, i) => { const at = places[i]; return at === undefined ? right : target.rights?.[at] ?? right; });
    if (row.extras?.length === target.extras?.length) next.extras = target.extras;
  }
  return next;
}
/** The new lines beside those that are to go: a line put in and a line taken out are never one call. */
function bothLines(row: SheetDraft, target: SheetDraft): SheetDraft | null {
  if (!listOf(row) || listOf(row) !== listOf(target)) return null;
  const now = linesIn(target);
  const was = linesIn(row);
  const fresh = now.flatMap((line, at) => (was.includes(line) ? [] : [at]));
  if (!fresh.length || was.every((line) => now.includes(line))) return null;
  const words = wordsFirst(row, target);
  if (!words) return null;
  const order = [...was, ...fresh.map((at) => now[at])];
  const options = [...words.options, ...fresh.map((at) => target.options[at])];
  return {
    ...words, ...(listOf(row) === 'choice' ? { multiple: target.multiple, partial: target.partial, trueFalse: undefined, correct: target.correct.map((at) => order.indexOf(now[at])).sort((a, b) => a - b) } : {}),
    options,
    ...(row.kind === 'match' ? { rights: [...(words.rights ?? []), ...fresh.map((at) => target.rights?.[at] ?? '')] } : {}),
  };
}

/** Pictures by what is seen: a short answer that was a choice once keeps its options in the row, and an empty list for each. */
function seen(images: ItemImages | null | undefined): Required<ItemImages> {
  const options = [...(images?.options ?? [])];
  while (options.length && !options[options.length - 1].length) options.pop();
  return { stem: images?.stem ?? [], options };
}
/** What differs; pictures that only lie otherwise do not, or the same call would go for ever. */
function patchTo(item: SeenItem, draft: SheetDraft): ItemPatch | null {
  const patch = patchOf(item, draft);
  if (!patch?.images || !sameValue(seen(patch.images), seen(item.images))) return patch;
  const { images: _same, ...rest } = patch;
  return Object.keys(rest).length ? rest : null;
}

/** The next call that brings the row to the question on the sheet; null: it is there. */
export function nextStage(row: Row, draft: SheetDraft): Stage | null {
  // The points of a question stand on the page, not in its row.
  const { sampleKey, points: _points, ...words } = cleanDraft(draft);
  // Once the row has an answer of the author's, the draft's memory of the palette's sample is over.
  const target: SheetDraft = sampleKey && row.draft.sampleKey ? { ...words, sampleKey } : words;
  const whole = patchTo(row.item, target);
  if (!whole) return null;
  for (const stage of [wordsFirst(row.draft, target), bothLines(row.draft, target)]) {
    // Half of a change may be no question at all (two pairs alike for a moment): then it goes with the other half.
    if (!stage || !rowTakes(row, stage)) continue;
    const patch = patchTo(row.item, stage);
    if (patch) return { draft: stage, patch };
  }
  return { draft: target, patch: whole };
}

// ─────────────────────────────────────────────── a change that was refused

/**
 * The question after the server closed a change of its make: the lines, the kind and the marks of the row again, with
 * every word that was written on them, and the lines that were added since the call. The refused kind keeps its words.
 */
export function takeBack(now: SheetDraft, sent: SheetDraft, row: SheetDraft): SheetDraft {
  const kindBack = familyOf(sheetKind(now)) !== familyOf(sheetKind(row));
  const next: SheetDraft = { ...sharedOf(now), ...wordsOf(row), aside: kindBack ? { ...now.aside, [familyOf(sheetKind(now))]: wordsOf(now) } : now.aside };
  // The gaps stand in the text: with another number of them the text goes back too.
  if (row.kind === 'cloze' && gapCount(now.stem) !== gapCount(row.stem)) return { ...next, stem: row.stem };
  if (kindBack || !listOf(row)) return next;
  const at = new Map(now.options.map((option, i) => [lineOf(option), i]));
  const [was, tried] = [linesIn(row), linesIn(sent)];
  const since = now.options.flatMap((option, i) => (was.includes(lineOf(option)) || tried.includes(lineOf(option)) || !(option.text.trim() || option.pictures.length) ? [] : [i]));
  const here = was.map((line) => at.get(line));
  next.options = [...row.options.map((option, i) => { const from = here[i]; return from === undefined ? option : now.options[from]; }), ...since.map((i) => now.options[i])];
  if (row.kind === 'match') {
    next.rights = [...row.options.map((_, i) => { const from = here[i]; return (from === undefined ? row.rights?.[i] : now.rights?.[from]) ?? ''; }), ...since.map((i) => now.rights?.[i] ?? '')];
    if ((now.extras ?? []).filter((extra) => extra.trim()).length === (row.extras ?? []).length) next.extras = now.extras;
  }
  return next;
}

/** The first of these that is not what was refused just now: else the same call would be refused for ever. */
export const anotherOf = (refused: SheetDraft, ...ways: SheetDraft[]): SheetDraft => ways.find((way) => !sameQuestion(way, refused)) ?? ways[ways.length - 1];

/**
 * «Вернуть прежний ответ»: the marks go back to the options that had them. One that was removed or emptied comes
 * back to its place with its mark; one that was added keeps its words and stands unmarked. The other kinds are put back by their words.
 */
export function answerBack(now: SheetDraft, row: SheetDraft, what: 'key' | 'partial' | 'members'): SheetDraft {
  // «Верно, неверно» have their two words and no room for a third: there the whole list goes back.
  const list = familyOf(sheetKind(now)) === 'choice' && familyOf(sheetKind(row)) === 'choice';
  if (what !== 'key' || !list) return anotherOf(now, putBack(now, row, what), putBackShape(now, row));
  const options = [...now.options];
  for (const at of row.correct) {
    const own = row.options[at];
    const place = options.findIndex((option) => lineOf(option) === lineOf(own));
    if (place < 0) options.splice(Math.min(at, options.length), 0, own);
    else if (!options[place].text.trim() && !options[place].pictures.length) options[place] = own;
  }
  const right = new Set(row.correct.map((at) => lineOf(row.options[at])));
  return { ...now, options, correct: options.flatMap((option, at) => (right.has(lineOf(option)) ? [at] : [])), partial: row.partial };
}

// ─────────────────────────────────────────────── another tab

const PARTS = ['stem', 'stemPictures', 'explanation', 'code', 'words'] as const;
/** The parts of a question that two people may change side by side. A text with gaps is one with its answers. */
function partsOf(draft: SheetDraft, whole: boolean): Record<(typeof PARTS)[number], unknown> {
  const now = cleanDraft(draft);
  const options = now.options.map((option) => [option.text.trim(), option.pictures]);
  // A row does not say «верно / неверно» outright: it is read from the two words, and so it is here. Half-way from it to
  // options of the author's own (nextStage) the draft would say it still.
  const said = sheetKind(now);
  const twoWords = sameValue(options, [[BUILD.trueWord, []], [BUILD.falseWord, []]]);
  const kind = said === 'single' || said === 'truefalse' ? (twoWords ? 'truefalse' : 'single') : said;
  const partial = Boolean(now.partial);
  const own = {
    choice: [options, [...now.correct].sort((a, b) => a - b), kind === 'multiple' && partial],
    truefalse: [options, now.correct],
    short: [formsOf(now.forms)],
    number: [now.numbers?.trim() ?? '', now.tolerance?.trim() ?? '', now.unit?.trim() ?? ''],
    order: [options, partial],
    match: [options, now.rights ?? [], now.extras ?? [], partial],
    cloze: [now.gaps ?? [], partial],
    essay: [now.materialIds ?? []],
  }[familyOf(kind)];
  // Only what the kind itself has: another one left behind in the draft is not sent, so it is no difference.
  const words = [kind, now.keepOrder, own];
  return { stem: whole ? null : now.stem.trim(), stemPictures: now.stemPictures, explanation: now.explanation.trim(), code: now.code, words: whole ? [now.stem.trim(), words] : words };
}
/** The two say the same question, whatever their empty lines and the kinds they remember. */
export const sameQuestion = (a: SheetDraft, b: SheetDraft): boolean => {
  const whole = a.kind === 'cloze' || b.kind === 'cloze';
  return sameValue(partsOf(a, whole), partsOf(b, whole));
};

/**
 * What this tab wrote laid over what another one saved: each part from the side that changed it. `clash`: both changed
 * one part, each in its own way; the draft is then this tab's.
 */
export function rebase(base: SheetDraft, mine: SheetDraft, theirs: SheetDraft): { draft: SheetDraft; clash: boolean } {
  const whole = [base, mine, theirs].some((draft) => draft.kind === 'cloze');
  const [b, m, t] = [base, mine, theirs].map((draft) => partsOf(draft, whole));
  const from = Object.fromEntries(PARTS.map((part) => [part, sameValue(m[part], b[part]) && !sameValue(t[part], m[part]) ? theirs : mine])) as Record<(typeof PARTS)[number], SheetDraft>;
  const clash = PARTS.some((part) => !sameValue(m[part], b[part]) && !sameValue(t[part], b[part]) && !sameValue(m[part], t[part]));
  if (PARTS.every((part) => from[part] === mine)) return { draft: mine, clash };
  const { stem } = whole ? from.words : from.stem;
  const { sampleKey } = from.words;
  return {
    draft: {
      ...sharedOf(mine), stem, stemPictures: from.stemPictures.stemPictures, explanation: from.explanation.explanation, code: from.code.code, ...wordsOf(from.words),
      ...(sampleKey ? { sampleKey } : {}), ...(mine.aside ? { aside: mine.aside } : {}),
    },
    clash,
  };
}
