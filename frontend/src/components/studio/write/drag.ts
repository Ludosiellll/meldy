/**
 * Dragging a question by its number and a line of «Порядок» by its own. The line where it would stand, and what is
 * carried, are drawn straight into the page: a step of the hand redraws no question.
 */
import type { PointerEvent } from 'react';
import { PART_WORDS } from '../copySheet';
import type { Room } from './room';
import { blockNode, scrollBox } from './view';

/** A press that moved less is a press. */
const SLACK = 6;
const EDGE = 60;
const SPEED = 14;

/** Follows the pointer until it is let go; Escape puts everything back. */
function follow(event: PointerEvent, hears: { start: () => void; move: (x: number, y: number) => void; end: (dropped: boolean) => void }): void {
  const from = { x: event.clientX, y: event.clientY };
  let on = false;
  const stop = (dropped: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', drop);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', escape, true);
    if (!on) return;
    document.body.classList.remove('kw-dragging');
    hears.end(dropped);
  };
  const move = (now: globalThis.PointerEvent) => {
    if (!on) {
      if (Math.hypot(now.clientX - from.x, now.clientY - from.y) < SLACK) return;
      on = true;
      document.body.classList.add('kw-dragging');
      // The press began on a number: what was chosen on the way is not a choice of text, and the click after it is none.
      // That click comes before any timer, or not at all: the next one is a press again.
      window.addEventListener('click', swallow, true);
      window.addEventListener('pointerup', () => { window.setTimeout(hear); }, { once: true });
      window.addEventListener('pointercancel', hear, { once: true });
      hears.start();
    }
    now.preventDefault();
    hears.move(now.clientX, now.clientY);
  };
  const swallow = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault(); };
  const hear = () => window.removeEventListener('click', swallow, true);
  const drop = () => stop(true);
  const cancel = () => stop(false);
  const escape = (key: KeyboardEvent) => { if (key.key === 'Escape' && on) { key.stopPropagation(); key.preventDefault(); stop(false); } };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', escape, true);
}

const made = (className: string, words = '') => Object.assign(document.createElement('div'), { className, textContent: words });

export function dragBlock(event: PointerEvent, id: string, sheet: HTMLElement, room: Room): void {
  const { data, acts, words } = room;
  const list = sheet.querySelector<HTMLElement>('.kw-blocks');
  const node = blockNode(sheet, id);
  if (!list || !node) return;
  let nodes: HTMLElement[] = [];
  let slot = 0;
  let pointer = event.clientY;
  let timer = 0;
  const mark = made('kw-dropline');
  const ghost = made('kw-ghost');
  const place = () => {
    slot = nodes.findIndex((one) => { const { top, height } = one.getBoundingClientRect(); return pointer < top + height / 2; });
    if (slot < 0) slot = nodes.length;
    const at = slot < nodes.length ? nodes[slot].getBoundingClientRect().top - 7 : nodes[nodes.length - 1].getBoundingClientRect().bottom + 3;
    mark.style.transform = `translateY(${at - list.getBoundingClientRect().top}px)`;
  };
  follow(event, {
    start: () => {
      const state = data.get();
      const block = state.doc.blocks.find((one) => one.id === id)!;
      ghost.textContent = block.type === 'question' ? words.question.no(state.numbers.get(id)!) : PART_WORDS[block.type];
      nodes = [...list.querySelectorAll<HTMLElement>('[data-id]')];
      document.body.append(ghost);
      list.append(mark);
      node.dataset.lifted = '';
      timer = window.setInterval(() => {
        const box = scrollBox(list);
        const by = pointer < box.top + EDGE ? -SPEED : pointer > box.bottom - EDGE ? SPEED : 0;
        if (by) { box.by(by); place(); }
      }, 16);
    },
    move: (x, y) => {
      pointer = y;
      ghost.style.transform = `translate(${x + 14}px, ${y - 18}px)`;
      place();
    },
    end: (dropped) => {
      window.clearInterval(timer);
      ghost.remove();
      mark.remove();
      delete node.dataset.lifted;
      if (!dropped) return;
      const from = acts.indexOf(id);
      const to = slot < nodes.length ? acts.indexOf(nodes[slot].dataset.id!) : acts.indexOf(nodes[nodes.length - 1].dataset.id!) + 1;
      const goal = to > from ? to - 1 : to;
      if (goal !== from && data.move(id, goal) && room.place.get().open === id) room.place.goTo(id);
    },
  });
}

export function dragLine(event: PointerEvent, id: string, from: number, room: Room): void {
  const rows = [...((event.target as Element).closest('.kw-lines')?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
  let to = from;
  const paint = (on: boolean) => rows.forEach((row, at) => { row.toggleAttribute('data-over', on && at === to && to !== from); row.toggleAttribute('data-lifted', on && at === from); });
  follow(event, {
    start: () => paint(true),
    move: (_, y) => {
      const at = rows.findIndex((row) => y < row.getBoundingClientRect().bottom);
      to = at < 0 ? rows.length - 1 : at;
      paint(true);
    },
    end: (dropped) => { paint(false); if (dropped) room.acts.moveItem(id, from, to); },
  });
}
