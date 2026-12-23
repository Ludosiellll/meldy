import { memo, useLayoutEffect, useRef } from 'react';
import type { SheetField } from '../../../types/sheet';
import { useRoom } from './room';

export interface FieldProps {
  /** The block it belongs to; null: the head of the sheet. */
  id: string | null;
  name: SheetField;
  value: string;
  /** What the field is, read out. */
  label: string;
  /** The pale words of an empty field; they are never data. */
  hint?: string;
  max: number;
  className?: string;
  mode?: 'decimal' | 'url';
  /** Enter breaks the line here instead of going on. */
  long?: boolean;
}

/** The browser makes the field as high as its words itself; where it cannot yet, the height is set. */
const SIZES_ITSELF = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');
/** A field for a couple of words says nothing about its limit. */
const SAYS_LIMIT_FROM = 60;

/**
 * One line of the sheet. It is always a textarea, so a long question wraps where it will wrap for a pupil. The words
 * live in the data: a key typed goes there and comes back in the same step, and only this field is drawn again.
 */
export const Field = memo(function Field({ id, name, value, label, hint, max, className = '', mode, long = false }: FieldProps) {
  const { acts, words } = useRoom();
  const area = useRef<HTMLTextAreaElement>(null);
  /** Where the caret stood after the last key: words the data took cleaned (a «;» of an answer) must not move it. */
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const field = area.current;
    if (!field) return;
    if (!SIZES_ITSELF) {
      field.style.height = 'auto';
      if (field.scrollHeight) field.style.height = `${field.scrollHeight}px`;
    }
    if (caret.current !== null && document.activeElement === field && field.selectionStart !== caret.current) field.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const left = max - value.length;
  const near = max >= SAYS_LIMIT_FROM && left <= Math.max(10, max * 0.12);
  return (
    <>
      <textarea
        ref={area} className={`kw-f ${className}`} data-f={name} rows={1} value={value} placeholder={hint} aria-label={label} maxLength={Math.max(max, value.length)}
        inputMode={mode} enterKeyHint={long ? undefined : 'next'} autoComplete="off" spellCheck={mode ? false : undefined}
        onChange={(event) => { caret.current = event.target.selectionStart; acts.write(id, name, event.target.value); }}
      />
      {near ? <span className="kw-left" role="status">{left > 0 ? words.question.left20(left) : words.question.noRoom}</span> : null}
    </>
  );
});
