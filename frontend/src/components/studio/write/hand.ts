/**
 * The hand on the sheet: presses, pastes and dropped files. They are heard once, at the sheet, so four hundred questions
 * carry no listeners of their own.
 */
import type { DragEvent, MouseEvent } from 'react';
import type { SheetField, SheetPictureTarget } from '../../../types/sheet';
import { putPasted, readPaste } from '../frame/readPaste';
import { firstField, isEmptyQuestion } from './acts';
import { readPiece } from './pastePieces';
import type { Room } from './room';
import { caretUnder } from './view';

const CONTROLS = 'button, textarea, input, label, a';

/** What must not take the focus from the line being written: a letter, a gap, the answers of a hold. */
export function keepCaret(event: MouseEvent): void {
  if ((event.target as Element).closest('[data-mark], [data-keep]')) event.preventDefault();
}

export function pressSheet(event: MouseEvent, room: Room): void {
  const { data, place, acts } = room;
  const target = event.target as HTMLElement;
  const node = target.closest<HTMLElement>('[data-id]');
  if (!node) {
    if (place.get().open && !target.closest(CONTROLS)) place.open(null);
    return;
  }
  const id = node.dataset.id!;
  // As it was when it was pressed: its own button («Копия», «+ Вопрос») may have opened another one a moment ago.
  const open = node.dataset.open !== undefined;
  const question = data.get().questions.get(id);
  if (target.closest('[data-held]')) { place.ask(id); return; }

  const letter = target.closest<HTMLElement>('[data-mark]');
  if (letter && question) {
    const at = Number(letter.dataset.mark);
    // One stray press never changes an answer: on a question at rest a letter marks only while there is none.
    if (!open && question.draft.correct.length) { place.open(id, question.kind === 'truefalse' ? 'stem' : `opt:${at}`); return; }
    acts.mark(id, at);
    // Its other right ones are marked next.
    if (!open && question.kind === 'multiple') place.open(id);
    return;
  }
  if (open) {
    // A press on the ground of the open question goes to its first line.
    if (question && !target.closest(`${CONTROLS}, [data-hold]`)) place.open(id, 'stem');
    return;
  }
  if (target.closest('[data-keep]')) return;
  if (target.closest(`[data-drag], ${CONTROLS}`)) { if (!target.closest('a')) place.open(id); return; }
  if (String(window.getSelection())) return;
  const words = target.closest<HTMLElement>('[data-to]');
  const block = data.get().doc.blocks.find((one) => one.id === id);
  const field = (words?.dataset.to as SheetField | undefined) ?? (block && firstField(block));
  // The caret stands where the words were pressed, unless what is printed there is not what is written (a formula).
  const plain = words && words.childElementCount === 0 && words.childNodes.length === 1;
  place.open(id, field, (plain ? caretUnder(event.clientX, event.clientY) : null) ?? 'end');
}

// ─────────────────────────────────────────────── a file

const isPicture = (file: File) => file.type.startsWith('image/');
/** Where a picture dropped or pasted here belongs. */
function pictureTarget(at: Element | null, room: Room): SheetPictureTarget | null {
  const node = at?.closest<HTMLElement>('[data-id]');
  const id = node?.dataset.id;
  if (!id) return null;
  if (!room.data.get().questions.has(id)) return node.querySelector('.kw-imgb') ? { kind: 'image', blockId: id } : null;
  const line = at!.closest('.kw-o')?.querySelector<HTMLElement>('[data-mark]');
  return line ? { kind: 'option', blockId: id, index: Number(line.dataset.mark) } : { kind: 'stem', blockId: id };
}
function takeFile(file: File, at: Element | null, room: Room): void {
  const target = pictureTarget(at, room);
  if (target) { room.pictures.take(target, file); return; }
  const id = at?.closest<HTMLElement>('[data-id]')?.dataset.id;
  const made = room.acts.addPart('image', id ? room.acts.indexOf(id) + 1 : room.acts.endOfPage());
  if (made) room.pictures.take({ kind: 'image', blockId: made }, file);
}

const hasFiles = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');
let under: Element | null = null;
const light = (node: Element | null) => {
  if (node === under) return;
  under?.removeAttribute('data-over');
  node?.setAttribute('data-over', '');
  under = node;
};
export function dragFile(event: DragEvent): void {
  if (!hasFiles(event)) return;
  event.preventDefault();
  const target = event.target as Element;
  light(target.closest('.kw-o') ?? target.closest('[data-id]'));
}
export function dragFileOut(event: DragEvent): void {
  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) light(null);
}
export function dropFile(event: DragEvent, room: Room): void {
  light(null);
  const [file] = event.dataTransfer.files;
  if (!file) return;
  event.preventDefault();
  takeFile(file, event.target as Element, room);
}

// ─────────────────────────────────────────────── a text

/** Ready questions, read by the server and put here; without a network their text goes to the window made for it. */
async function takeQuestions(text: string, room: Room, id: string | null): Promise<void> {
  const { data, place, acts, words } = room;
  data.tell(words.paste.reading, { stay: true });
  try {
    const read = await readPaste(text);
    if (!read.made.length) { data.hush(); room.tools.openPaste(text); return; }
    const draft = id ? data.get().questions.get(id)?.draft : undefined;
    const instead = id && draft && isEmptyQuestion(draft) ? id : null;
    const at = id ? acts.indexOf(id) : -1;
    // No room in the test: that is said over the sheet, and nothing is being read any more.
    if (!putPasted(data, place, read, at < 0 ? acts.endOfPage() : instead ? at : at + 1, instead)) data.hush();
  } catch {
    data.tell(words.paste.offlineKept);
    room.tools.openPaste(text);
  }
}

/**
 * A picture goes where it was pasted; a piece of a test is laid out into lines; a ready test becomes questions. Anything
 * else is the author's own text and goes into the field as it is.
 */
export function pasteOnSheet(event: ClipboardEvent, room: Room): void {
  const { data, acts, words } = room;
  const from = event.clipboardData;
  if (!from) return;
  const at = event.target as HTMLElement;
  const file = [...from.files].find(isPicture);
  if (file) { event.preventDefault(); takeFile(file, at, room); return; }

  const text = from.getData('text/plain');
  if (!/\n/.test(text.trim())) return;
  const id = at.closest<HTMLElement>('[data-id]')?.dataset.id ?? null;
  const draft = id ? data.get().questions.get(id)?.draft : undefined;
  const [field, n] = (at.dataset.f ?? '').split(':');
  if (field && id && !draft) return; // a text or a note is prose, even when it is numbered
  if (['why', 'form', 'gap', 'num', 'tol', 'unit', 'right', 'extra'].includes(field) || (field === 'stem' && draft?.kind === 'essay')) return;

  const piece = readPiece(text);
  if (piece?.kind === 'one' && id && draft && isEmptyQuestion(draft)) { event.preventDefault(); acts.takeOne(id, piece); return; }
  if (piece?.kind === 'lines' && id && (field === 'opt' || field === 'item' || field === 'left')) {
    event.preventDefault();
    if (acts.takeLines(id, field, Number(n), piece.lines)) data.say(words.toast.optionsAdded(piece.lines.length));
    return;
  }
  // With the caret in a line only what is surely a test leaves it; with no line at all there is nowhere else to go.
  if (field && (!piece || piece.kind === 'lines')) return;
  event.preventDefault();
  void takeQuestions(text, room, id);
}
