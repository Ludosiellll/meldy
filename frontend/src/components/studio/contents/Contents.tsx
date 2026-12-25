/**
 * «Содержание» (konstr/DESIGN.md §3, §4): the column of a test of ten questions and more, or its button while the
 * column is away. Beside the sheet in a wide window, over it in a narrow one, the whole screen on a phone.
 */
import { useEffect, useRef } from 'react';
import type { ContentsProps } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { Column } from './Column';
import { CONTENTS_FROM } from './rows';
import './contents.css';

export default function Contents({ data, place, size }: ContentsProps) {
  const count = useSheet(data, (now) => now.numbers.size);
  const exam = useSheet(data, (now) => now.exam);
  const asked = useSheet(place, (now) => now.contents);
  const show = useRef<HTMLButtonElement>(null);
  const focusBack = useRef(false);
  const open = asked ?? size.wide;
  // Closed by its own cross, the column hands the focus to the button that brings it back.
  useEffect(() => {
    if (!open && focusBack.current) show.current?.focus({ preventScroll: true });
    focusBack.current = false;
  }, [open]);

  if (count < CONTENTS_FROM) return null;
  const words = sheetWords(exam).contents;
  const beside = open && size.wide;
  const close = () => {
    focusBack.current = true;
    place.contents(false);
  };
  return (
    <div className="kc-root" data-beside={beside || undefined}>
      {beside ? null : (
        <button ref={show} type="button" className="sh-line kc-show" aria-label={words.show} title={words.show} aria-expanded={open} onClick={() => place.contents(true)}>
          <UiIcon name="list" />
          {words.title}
        </button>
      )}
      {open ? <Column data={data} place={place} size={size} pressed={asked === true} onClose={close} /> : null}
    </div>
  );
}
