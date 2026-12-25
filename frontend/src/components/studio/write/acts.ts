/**
 * What a press or a key does to the test, in one place: a button of a question, the menu and the keyboard do the same
 * thing. Each act asks the rule first (SheetData.may), changes the draft, and says where the caret goes next.
 */
import type { Place, SheetData, SheetDraft, SheetField } from '../../../types/sheet';
import type { DocBlock, DocBlockType, TestDoc } from '../../../types/testDoc';
import { formList, headOf, joinForms, sheetPages, turnKind, typed } from '../../../lib/studio/sheetModel';
import { gapCount } from '../../../lib/kinds/cloze';
import { oneLine } from '../../../lib/studio/doc';
import { LIMITS } from '../../containers/keys/editorModel';
import type { QuestionType } from '../copyStudio';
import type { Piece, PieceLine } from './pastePieces';

/** The lines a question may be given more of. */
export type LineSort = 'opt' | 'item' | 'pair' | 'extra' | 'form';
/** Options, items and pairs: a question holds eight of them (editorModel LIMITS). */
export const LINE_MAX = LIMITS.optionsMax;

const empty = () => ({ text: '', pictures: [] as string[] });
const without = <T,>(list: readonly T[], at: number): T[] => list.filter((_, i) => i !== at);
const isBlank = (draft: SheetDraft, at: number) => !draft.options[at]?.text.trim() && !draft.options[at]?.pictures.length;
const sorted = (list: readonly number[]) => [...new Set(list)].sort((a, b) => a - b);

/** Fields that hold one line: a new line pasted into them becomes a space. */
const ONE_LINE = new Set(['title', 'sub', 'ptitle', 'caption', 'url', 'num', 'tol', 'unit', 'form', 'gap']);
const PART_KEYS: Partial<Record<SheetField, string>> = { title: 'title', sub: 'subtitle', text: 'text', ptitle: 'title', caption: 'caption', url: 'url' };

/** Where the parts of the page begin: the cover, and the page a long test starts with, stand in the head, and nothing goes above it. */
export const topOf = (doc: TestDoc): number => (headOf(doc).cover || (sheetPages(doc).paged && doc.blocks[0].type === 'page') ? 1 : 0);

export function createActs(data: SheetData, place: Place) {
  const blocks = () => data.get().doc.blocks;
  const indexOf = (id: string) => blocks().findIndex((block) => block.id === id);
  const draftOf = (id: string) => data.get().questions.get(id)?.draft;

  /** The last block of the page that is shown, and where the next one goes. */
  const endOfPage = () => {
    const { ranges } = sheetPages(data.get().doc);
    return (ranges[place.get().page] ?? ranges[ranges.length - 1]).end;
  };
  /** «+ Вопрос» makes one like the one above it. */
  const kindAbove = (index: number): QuestionType => {
    const { questions } = data.get();
    for (let at = index - 1; at >= 0; at -= 1) {
      const kind = questions.get(blocks()[at]?.id)?.kind;
      if (kind) return kind;
    }
    return 'single';
  };
  /** Where the caret stands inside a block, to put it back after the block has moved. */
  const caretIn = (id: string): [SheetField | undefined, number | undefined] => {
    const now = document.activeElement;
    if (!(now instanceof HTMLTextAreaElement) || now.closest<HTMLElement>('[data-id]')?.dataset.id !== id) return [undefined, undefined];
    return [now.dataset.f as SheetField, now.selectionStart];
  };

  /** Refused by the server, a line comes back: the caret goes back to it, unless the hand has gone on meanwhile. */
  const backTo = (id: string, line: SheetField, near: SheetField) => {
    const sent = draftOf(id);
    const off = data.subscribe(() => {
      const question = data.get().questions.get(id);
      const back = question?.hold?.status === 'closed' && question.hold.what === 'removed';
      if (!back && question?.draft === sent) return;
      off();
      if (back && caretIn(id)[0] === near) place.open(id, line);
    });
  };

  const acts = {
    indexOf,
    endOfPage,

    /** Words typed into a field: of a question, of another part of the page, or of the head (`id` null). */
    write(id: string | null, field: SheetField, words: string): void {
      const text = ONE_LINE.has(field.split(':')[0]) ? oneLine(words) : words;
      if (id === null) {
        if (field === 'title' || field === 'sub') data.setHead({ [field]: text }, field);
        return;
      }
      if (data.get().questions.has(id)) {
        // «верный *» marks the option, as in a pasted test; the star itself is not kept.
        const star = field.startsWith('opt:') && /\s\*$/.test(text);
        if (star) acts.star(id, Number(field.slice(4)), text.replace(/\s\*$/, ''));
        else data.edit(id, (draft) => typed(draft, field, text), field);
        return;
      }
      const block = blocks().find((one) => one.id === id);
      const key = PART_KEYS[field];
      if (block && block.type !== 'question' && key) data.setPart({ ...block, [key]: block.type === 'heading' ? oneLine(text) : text } as Exclude<DocBlock, { type: 'question' }>, field);
    },

    /** A letter: the only answer of one, one of several, or a mark taken back. */
    mark(id: string, at: number): void {
      data.edit(id, (draft) => {
        const on = draft.correct.includes(at);
        return { ...draft, correct: on ? without(draft.correct, draft.correct.indexOf(at)) : draft.multiple ? sorted([...draft.correct, at]) : [at] };
      });
    },
    star(id: string, at: number, text: string): void {
      data.edit(id, (draft) => ({
        ...draft, options: draft.options.map((option, i) => (i === at ? { ...option, text } : option)), correct: draft.multiple ? sorted([...draft.correct, at]) : [at],
      }));
    },

    addLine(id: string, sort: LineSort): void {
      const draft = draftOf(id);
      if (!draft) return;
      if (sort === 'form') {
        const at = formList(draft).length;
        if (at >= LIMITS.forms) return;
        data.edit(id, (now) => ({ ...now, forms: joinForms([...formList(now), '']) }));
        place.open(id, `form:${at}`);
        return;
      }
      if (sort === 'extra' ? !roomForExtra(draft) : draft.options.length >= LINE_MAX) return;
      if (!data.may(id, sort === 'opt' ? 'added' : 'count')) return;
      if (sort === 'extra') {
        data.edit(id, (now) => ({ ...now, extras: [...(now.extras ?? []), ''] }));
        place.open(id, `extra:${draft.extras?.length ?? 0}`);
        return;
      }
      data.edit(id, (now) => ({ ...now, options: [...now.options, empty()], ...(sort === 'pair' ? { rights: [...(now.rights ?? []), ''] } : {}) }));
      place.open(id, `${sort === 'pair' ? 'left' : sort}:${draft.options.length}`);
    },
    /** False: people have answered with this line, so it stays and the question says why. */
    dropLine(id: string, sort: LineSort, at: number): boolean {
      if (sort !== 'form' && !data.may(id, sort === 'opt' ? 'removed' : 'count', sort === 'opt' ? at : undefined)) {
        if (sort === 'opt') place.open(id, `opt:${at}`);
        return false;
      }
      const near = Math.max(0, at - 1);
      if (sort === 'form') data.edit(id, (draft) => ({ ...draft, forms: joinForms(without(formList(draft), at)) }));
      else if (sort === 'extra') data.edit(id, (draft) => ({ ...draft, extras: without(draft.extras ?? [], at) }));
      else {
        data.edit(id, (draft) => ({
          ...draft, options: without(draft.options, at), correct: draft.correct.filter((mark) => mark !== at).map((mark) => (mark > at ? mark - 1 : mark)),
          ...(sort === 'pair' ? { rights: without(draft.rights ?? [], at) } : {}),
        }));
      }
      const left = draftOf(id);
      place.open(id, sort === 'pair' ? `left:${near}` : sort === 'extra' && !left?.extras?.length ? `right:${(left?.options.length ?? 1) - 1}` : (`${sort}:${near}` as SheetField));
      if (sort === 'opt') backTo(id, `opt:${at}`, `opt:${near}`);
      return true;
    },
    moveItem(id: string, from: number, to: number): void {
      const draft = draftOf(id);
      if (!draft || to < 0 || to >= draft.options.length || to === from || !data.may(id, 'moved')) return;
      data.edit(id, (now) => {
        const options = without(now.options, from);
        options.splice(to, 0, now.options[from]);
        return { ...now, options };
      });
      place.open(id, `item:${to}`);
    },
    /** The chosen word becomes a gap and its answer; with nothing chosen, an empty gap stands at the caret. */
    makeGap(id: string, start: number, end: number): void {
      const draft = draftOf(id);
      if (!draft || gapCount(draft.stem) >= LIMITS.gaps || !data.may(id, 'count')) return;
      const chosen = draft.stem.slice(start, end);
      const word = chosen.trim();
      const from = start + (word ? chosen.length - chosen.trimStart().length : 0);
      const to = from + word.length;
      const at = gapCount(draft.stem.slice(0, from));
      data.edit(id, (now) => {
        const gaps = Array.from({ length: gapCount(now.stem) }, (_, i) => now.gaps?.[i] ?? '');
        gaps.splice(at, 0, word);
        return { ...now, stem: `${now.stem.slice(0, from)}___${now.stem.slice(to)}`, gaps };
      });
      if (word) place.open(id, 'stem', from + 3);
      else place.open(id, `gap:${at}`);
    },

    turn(id: string, to: QuestionType): void {
      data.edit(id, (draft) => turnKind(draft, to));
      place.open(id, 'stem');
    },
    add(kind: QuestionType | null, index: number): void {
      const id = data.addQuestion(kind ?? kindAbove(index), index);
      if (id) place.goTo(id, 'stem');
    },
    /** The part, with the caret where its words go. */
    addPart(type: Exclude<DocBlockType, 'question' | 'cover'>, index: number): string | null {
      const id = data.addPart(type, index);
      if (id) place.goTo(id, type === 'page' ? 'ptitle' : type === 'video' ? 'url' : type === 'image' || type === 'divider' ? undefined : 'text');
      return id;
    },
    copy(id: string): void {
      const made = data.copy(id);
      if (made) place.goTo(made, data.get().questions.has(made) ? 'stem' : undefined);
    },
    /** Gone, or waiting for a yes under the question; the focus stays near. */
    remove(id: string): void {
      acts.maybeGone(id, () => data.remove(id));
      if (indexOf(id) >= 0) place.open(id);
    },
    /** After an act that may take the block away the focus goes to the one that came into its place. */
    maybeGone(id: string, act: () => void): void {
      const at = indexOf(id);
      act();
      if (indexOf(id) >= 0) return;
      const near = blocks()[at] ?? blocks()[at - 1];
      if (near) requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-scroller] [data-id="${near.id}"]`)?.focus({ preventScroll: true }); });
    },
    moveTo(id: string, index: number): void {
      const [field, at] = caretIn(id);
      if (index >= topOf(data.get().doc) && index < blocks().length && index !== indexOf(id) && data.move(id, index)) place.goTo(id, field, at);
    },
    step(id: string, by: 1 | -1): void {
      acts.moveTo(id, indexOf(id) + by);
    },
    /** On to the question below; past the last one, or when asked to, a new one. */
    next(id: string, make = false): void {
      const at = indexOf(id) + 1;
      const below = blocks()[at];
      if (make || !below || at >= endOfPage()) acts.add(null, at);
      else place.open(below.id, data.get().questions.has(below.id) ? 'stem' : firstField(below));
    },

    /** Lines pasted into an option, an item or a pair: they stand from here on, the written ones below stay. */
    takeLines(id: string, field: 'opt' | 'item' | 'left', at: number, lines: readonly PieceLine[]): boolean {
      const now = draftOf(id);
      if (!now || !data.may(id, field === 'opt' ? 'added' : 'count')) return false;
      const last = Math.min(LINE_MAX, at + (isBlank(now, at) ? 0 : 1) + lines.length) - 1;
      data.edit(id, (draft) => {
        const start = at + (isBlank(draft, at) ? 0 : 1);
        const below = draft.options.map((_, i) => i).filter((i) => i >= start && !isBlank(draft, i));
        const order = [...draft.options.slice(0, start).map((_, i) => i), ...lines.map((_, i) => -1 - i), ...below].slice(0, LINE_MAX);
        const marks = lines.flatMap((line, i) => (line.right ? [start + i] : [])).filter((mark) => mark < LINE_MAX);
        const kept = draft.correct.map((mark) => order.indexOf(mark)).filter((mark) => mark >= 0);
        return {
          ...draft,
          options: order.map((from) => (from >= 0 ? draft.options[from] : { text: lines[-1 - from].text, pictures: [] })),
          correct: field !== 'opt' ? draft.correct : draft.multiple ? sorted([...kept, ...marks]) : marks.length ? [marks[0]] : kept,
          ...(draft.rights ? { rights: order.map((from) => (from >= 0 ? (draft.rights?.[from] ?? '') : '')) } : {}),
        };
      });
      place.open(id, `${field}:${last}`);
      return true;
    },
    /** A whole question pasted into an empty one. */
    takeOne(id: string, piece: Extract<Piece, { kind: 'one' }>): void {
      data.edit(id, (draft) => {
        const marks = piece.lines.flatMap((line, i) => (line.right ? [i] : []));
        if (piece.lines.length) {
          const turned = turnKind(draft, marks.length > 1 ? 'multiple' : 'single');
          return { ...turned, stem: piece.stem, options: piece.lines.map((line) => ({ text: line.text, pictures: [] })), correct: marks };
        }
        const numeric = draft.kind === 'number' ? { numbers: piece.answer } : null;
        const turned = numeric ? draft : turnKind(draft, 'short');
        return { ...turned, stem: piece.stem, ...(numeric ?? { forms: joinForms(piece.answer.split(/;\s*/)) }) };
      });
      place.open(id);
    },
  };
  return acts;
}
export type Acts = ReturnType<typeof createActs>;

export const roomForExtra = (draft: Pick<SheetDraft, 'options' | 'extras'>): boolean => draft.options.length + (draft.extras?.length ?? 0) < LIMITS.rights;

/** Where the caret goes in a part of the page; undefined: the part has no words, it is taken whole. */
export function firstField(block: DocBlock): SheetField | undefined {
  switch (block.type) {
    case 'question': return 'stem';
    case 'cover': return 'title';
    case 'page': return 'ptitle';
    case 'video': return 'url';
    case 'image': return block.path ? 'caption' : undefined;
    case 'divider': return undefined;
    default: return 'text';
  }
}

/** Nothing has been written in the question yet: a pasted one may take its place. */
export function isEmptyQuestion(draft: SheetDraft): boolean {
  if (draft.stem.trim() || draft.stemPictures.length || draft.explanation.trim() || draft.forms.trim() || (draft.numbers ?? '').trim()) return false;
  if (draft.trueFalse || draft.kind === 'essay') return true;
  return draft.options.every((option) => !option.text.trim() && !option.pictures.length) && !(draft.rights ?? []).some((text) => text.trim());
}
