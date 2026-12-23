/**
 * The keyboard of the sheet (konstr/DESIGN.md §5). Heard once, at the sheet; the frame hears only what works on every
 * tab (Ctrl+S, Ctrl+Z). Letters are read by their key's place where a Russian layout would change them.
 */
import type { KeyboardEvent } from 'react';
import { formList } from '../../../lib/studio/sheetModel';
import { LIMITS } from '../../containers/keys/editorModel';
import { firstField, LINE_MAX, type LineSort } from './acts';
import type { Room } from './room';
import { bringLine, linesOf } from './view';

/** The caret in a line, and the line in sight. */
function goInto(line: HTMLTextAreaElement | undefined, at: 'start' | 'end', phone: boolean): boolean {
  if (!line) return false;
  line.focus({ preventScroll: true });
  const caret = at === 'start' ? 0 : line.value.length;
  line.setSelectionRange(caret, caret);
  bringLine(line, phone);
  return true;
}
/** What stands in one line with the caret: its letter, the words, its small buttons. */
const inOneLine = '.kw-o, .kw-line, .kw-fw';
const SORTS: Partial<Record<string, LineSort>> = { opt: 'opt', item: 'item', form: 'form', extra: 'extra' };

export function sheetKey(event: KeyboardEvent<HTMLElement>, room: Room): void {
  if (event.nativeEvent.isComposing || event.defaultPrevented) return;
  const { data, place, acts, size } = room;
  const target = event.target as HTMLElement;
  const { key } = event;
  const mod = event.ctrlKey || event.metaKey;
  const line = target instanceof HTMLTextAreaElement && target.dataset.f ? target : null;
  const node = target.closest<HTMLElement>('[data-id]');
  const take = (act: () => void) => { event.preventDefault(); act(); };

  if (!node) {
    // The head: on to the first question. In an empty test, to the tiles: Enter makes nothing by itself.
    if (!line || key !== 'Enter' || event.shiftKey) return;
    take(() => {
      const [first] = data.get().doc.blocks.filter((block) => block.type !== 'cover');
      const lines = linesOf(event.currentTarget.querySelector('.kw-head') ?? event.currentTarget);
      if (!first) event.currentTarget.querySelector<HTMLElement>('[data-tile]')?.focus();
      else if (!goInto(lines[lines.indexOf(line) + 1], 'end', size.phone)) {
        const shown = event.currentTarget.querySelector<HTMLElement>('[data-id]')?.dataset.id ?? first.id;
        const block = data.get().doc.blocks.find((one) => one.id === shown)!;
        place.open(shown, firstField(block));
      }
    });
    return;
  }

  const id = node.dataset.id!;
  const draft = data.get().questions.get(id)?.draft;
  const [name, number] = (line?.dataset.f ?? '').split(':');
  const n = Number(number);

  if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
    const by = key === 'ArrowUp' ? -1 : 1;
    take(() => (name === 'item' ? acts.moveItem(id, n, n + by) : acts.step(id, by)));
    return;
  }
  if (mod && !event.shiftKey && event.code === 'KeyD') { take(() => acts.copy(id)); return; }
  if (mod && key === 'Enter') { take(() => acts.next(id, true)); return; }
  if (key === 'Escape') { take(() => (target === node ? place.open(null) : place.open(id))); return; }
  if (event.altKey && key === 'Enter') { if (name === 'opt') take(() => acts.mark(id, n)); return; }

  // → at the end of a line goes to its buttons, ← at its start to its letter; Tab goes from line to line.
  const row = target.closest('.kw-o, .kw-line') ?? target.closest(inOneLine);
  if (row && !event.shiftKey && !mod && !event.altKey && (key === 'ArrowRight' || key === 'ArrowLeft')) {
    const by = key === 'ArrowRight' ? 1 : -1;
    const stops = [...row.querySelectorAll<HTMLElement>('.kw-letter, textarea, .kw-tool:not(:disabled)')];
    const edge = !line || (line.selectionStart === line.selectionEnd && line.selectionStart === (by > 0 ? line.value.length : 0));
    const next = edge ? stops[stops.indexOf(target) + by] : undefined;
    if (next) { take(() => (next instanceof HTMLTextAreaElement ? goInto(next, by > 0 ? 'start' : 'end', size.phone) : next.focus())); return; }
  }

  if (!line) {
    if (target !== node) return;
    // The question as a whole. A space or Backspace does nothing here: neither scrolls away nor deletes.
    if (key === ' ' || key === 'Backspace') take(() => undefined);
    else if (key === 'Enter') take(() => { const block = data.get().doc.blocks.find((one) => one.id === id); place.open(id, block && firstField(block)); });
    else if (key === 'Delete') take(() => acts.remove(id));
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-id]')];
      const next = all[all.indexOf(node) + (key === 'ArrowUp' ? -1 : 1)];
      take(() => { if (next) place.open(next.dataset.id!); });
    }
    return;
  }

  const lines = linesOf(node);
  const at = lines.indexOf(line);
  const go = (to: number, where: 'start' | 'end' = 'end') => goInto(lines[to], where, size.phone);

  if (key === 'Enter' && !event.shiftKey) {
    if (!draft) {
      // In a text or a note Enter is a new line; a heading, a caption or a link has only one.
      if (name !== 'text' || !node.querySelector('.kw-para')) take(() => { if (!go(at + 1)) acts.next(id); });
      return;
    }
    take(() => {
      const blank = !line.value.trim();
      const count = draft.options.length;
      if (name === 'opt' && blank && !draft.options[n]?.pictures.length) acts.next(id);
      else if ((name === 'item' || name === 'left') && blank) acts.next(id);
      else if ((name === 'opt' || name === 'item') && n === count - 1 && count < LINE_MAX) acts.addLine(id, name);
      else if (name === 'right' && n === count - 1 && count < LINE_MAX && !blank) acts.addLine(id, 'pair');
      else if (!go(at + 1)) acts.next(id);
    });
    return;
  }
  // Backspace in an empty line takes the line away, never the question.
  if (key === 'Backspace' && line.value === '' && draft) {
    const sort = SORTS[name];
    const count = name === 'form' ? formList(draft).length : name === 'extra' ? 2 : draft.options.length;
    const least = name === 'form' || name === 'extra' ? 1 : LIMITS.optionsMin;
    if (sort && count > least && !(name === 'opt' && draft.options[n]?.pictures.length)) take(() => acts.dropLine(id, sort, n));
    else if (at > 0) take(() => go(at - 1));
    return;
  }
  if (key === 'ArrowDown' && line.selectionStart === line.value.length && at + 1 < lines.length) take(() => go(at + 1, 'start'));
  else if (key === 'ArrowUp' && line.selectionEnd === 0 && at > 0) take(() => go(at - 1));
  else if (key === '/' && !mod && line.value === '' && name === 'text' && node.querySelector('.kw-text')) take(() => room.menu({ kind: 'add', index: acts.indexOf(id), instead: id, anchor: line }));
}
