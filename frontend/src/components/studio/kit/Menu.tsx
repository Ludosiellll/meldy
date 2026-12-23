import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { opensUp } from '../../ui/MoreMenu';
import { UiIcon } from '../icons';
import './kit.css';

export interface MenuItem {
  key: string;
  words: string;
  note?: string;
  icon?: ReactNode;
  /** The keys that do the same: «Ctrl D». */
  keys?: string;
  off?: boolean;
  /** One of several, this one is now (`true`) or not (`false`): the kinds of a question. */
  chosen?: boolean;
  /** A switch: it stays open after the press. */
  on?: boolean;
  act: () => void;
}
interface MenuProps {
  /** The button that opened it: the menu stands under it (above it when there is no room) and gives it the focus back. */
  anchor: HTMLElement;
  title: string;
  /** Parts with a line between them. A part of its own markup (the number of a question to move to) is drawn as it is. */
  parts: ReadonlyArray<readonly MenuItem[] | ReactNode>;
  /** Two columns: the kinds and the parts of the page. */
  wide?: boolean;
  /** A sheet at the bottom of the screen. */
  phone: boolean;
  onClose: () => void;
}

const EDGE = 12;
const ITEMS = '[role^="menuitem"]:not(:disabled)';
const isItems = (part: readonly MenuItem[] | ReactNode): part is readonly MenuItem[] => Array.isArray(part) && part.every((item) => item && typeof item === 'object' && 'act' in item);

/**
 * The one menu of the constructor: «Ещё» of the bar and of a question, the kinds, «Что добавить». While it is open it
 * takes the keys: arrows, Home and End go over the items, Escape and Tab close it.
 */
export function Menu({ anchor, title, parts, wide = false, phone, onClose }: MenuProps) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  // Measured before the first paint, so it never jumps.
  useLayoutEffect(() => {
    const menu = box.current;
    if (phone || !menu) return;
    const button = anchor.getBoundingClientRect();
    const height = window.visualViewport?.height ?? window.innerHeight;
    const top = opensUp(button, menu.offsetHeight, height) ? button.top - menu.offsetHeight - 8 : button.bottom + 8;
    setAt({ left: Math.max(EDGE, Math.min(button.left, window.innerWidth - menu.offsetWidth - EDGE)), top: Math.max(EDGE, Math.min(top, height - menu.offsetHeight - EDGE)) });
  }, [anchor, phone]);
  // Not before it has its place: what is still unseen takes no focus.
  const drawn = phone || at !== null;
  useEffect(() => {
    const menu = box.current;
    if (drawn) (menu?.querySelector<HTMLElement>('[aria-checked="true"][role="menuitemradio"]') ?? menu?.querySelector<HTMLElement>(ITEMS))?.focus({ preventScroll: true });
  }, [drawn]);

  const close = (back: boolean) => {
    onClose();
    if (back) anchor.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === 'Escape' || (event.key === 'Tab' && !typing)) {
      event.preventDefault();
      close(true);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' }[event.key];
    if (step === undefined || (typing && typeof step === 'string')) return;
    event.preventDefault();
    const items = [...(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const now = items.indexOf(document.activeElement as HTMLElement);
    const next = step === 'first' ? 0 : step === 'last' ? items.length - 1 : (now + (step as number) + items.length) % items.length;
    items[next]?.focus();
  };
  const row = (item: MenuItem) => (
    <button
      key={item.key}
      type="button"
      className="sh-item"
      data-key={item.key}
      role={item.on !== undefined ? 'menuitemcheckbox' : item.chosen !== undefined ? 'menuitemradio' : 'menuitem'}
      aria-checked={item.on ?? item.chosen}
      disabled={item.off}
      onClick={() => {
        // The focus goes back first: the act may send it further (to a new question).
        if (item.on === undefined) close(true);
        item.act();
      }}
    >
      {item.icon}
      <span className="sh-item-words">
        {item.words}
        {item.note ? <small>{item.note}</small> : null}
      </span>
      {item.keys ? <kbd>{item.keys}</kbd> : null}
      {item.on !== undefined ? <i className="sh-knob" aria-hidden="true" /> : item.chosen ? <UiIcon name="check" /> : null}
    </button>
  );
  return createPortal(
    <div className="sh-menu-wrap" data-phone={phone || undefined} onPointerDown={(event) => event.target === event.currentTarget && close(true)}>
      <div ref={box} className="sh-menu" data-wide={wide || undefined} role="menu" aria-label={title} style={phone ? undefined : (at ?? { visibility: 'hidden' })} onKeyDown={onKeyDown}>
        <p className="sh-menu-title">{title}</p>
        {parts.map((part, index) => (
          <div key={index} className="sh-menu-part" data-two={(wide && isItems(part)) || undefined} role="group">
            {isItems(part) ? part.map(row) : part}
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
