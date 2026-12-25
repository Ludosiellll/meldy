import { NEW_ID } from '../data/newTest';
import { useMemo, type ReactNode } from 'react';
import type { Place, SheetData, SheetSize } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { CONTENTS_FROM } from '../contents/rows';
import { Menu, type MenuItem } from '../kit/Menu';
import { useSheet } from '../kit/useSheet';
import { checkCount, checkList } from './checkList';

export type MoreAct = 'view' | 'check' | 'paste' | 'lecture' | 'example' | 'text' | 'sheet' | 'file' | 'home' | 'keys';
interface MoreMenuProps {
  data: SheetData;
  place: Place;
  size: SheetSize;
  anchor: HTMLElement;
  held: boolean;
  onAct: (act: MoreAct) => void;
  onClose: () => void;
}
/** «Ещё» of the bar: everything that is not needed at every question. */
export function MoreMenu({ data, place, size, anchor, held, onAct, onClose }: MoreMenuProps) {
  const exam = useSheet(data, (now) => now.exam);
  const asked = useSheet(data, (now) => now.numbers.size);
  const canUndo = useSheet(data, (now) => now.canUndo);
  const canRedo = useSheet(data, (now) => now.canRedo);
  const { tab, contents } = useSheet(place, (now) => now);
  // Once, as the menu opens: the check goes over the whole test.
  const wrong = useMemo(() => checkCount(checkList(data)), [data]);
  const { more, bar, start, contents: column } = sheetWords(exam);
  const item = (key: MoreAct, words: string, rest: Partial<MenuItem> = {}): MenuItem => ({ key, words, act: () => onAct(key), ...rest });
  const shown = contents ?? size.wide;
  const step = (words: string) => words.replace(/ \(.*/, '');
  const parts: Array<ReadonlyArray<MenuItem | null> | ReactNode> = [
    [
      size.view ? null : item('view', more.view),
      ...(size.phone ? [{ key: 'undo', words: step(bar.undo), off: held || !canUndo, act: data.undo }, { key: 'redo', words: step(bar.redo), off: held || !canRedo, act: data.redo }] : []),
    ],
    [
      item('check', more.check, { note: more.checkNote, ...(wrong ? { keys: String(wrong) } : {}) }),
      item('paste', more.paste, { note: start.pasteNote }),
      item('lecture', more.lecture, { note: more.lectureNote }),
      item('example', more.example, { note: start.exampleNote }),
    ],
    [
      tab === 'write' && asked >= CONTENTS_FROM ? { key: 'contents', words: shown ? column.hide : column.show, act: () => place.contents(!shown) } : null,
      tab === 'text' ? item('sheet', more.sheet) : item('text', more.text, { note: more.textNote }),
      item('file', more.file, { note: more.fileNote }),
      // A test that is not made yet has no page.
      data.get().testId === NEW_ID ? null : item('home', more.home, { note: more.homeNote }),
      size.phone ? null : item('keys', more.keys),
    ],
  ].map((part) => part.filter((one) => one !== null)).filter((part) => part.length);
  return <Menu anchor={anchor} title={bar.more} parts={parts as MenuItem[][]} phone={size.phone} onClose={onClose} />;
}
