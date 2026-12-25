import { memo } from 'react';
import { pictureKey, type SheetPictureTarget } from '../../../types/sheet';
import { useSheet } from '../kit/useSheet';
import { uiIcon } from '../icons';
import { useRoom } from './room';

/** A line drawing of a picture: a frame, a sun, a hill. The studio's own icons have it only as a part of the page. */
export const pictureIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="9.5" r="1.6" /><path d="M4.5 17l4.6-4.4 3.4 3 2.9-2.7 4.4 4.1" />
  </svg>
);

interface PictureProps {
  path: string;
  /** Without it the picture is only looked at. */
  onOff?: () => void;
  offLabel?: string;
}
/** A picture that is stored. Until its address is read, its place stands empty. */
export const Picture = memo(function Picture({ path, onOff, offLabel }: PictureProps) {
  const { pictures, words } = useRoom();
  const url = useSheet(pictures, () => pictures.urlOf(path));
  return (
    <span className="kw-pic" data-wait={url ? undefined : ''}>
      {url ? <img src={url} alt="" /> : null}
      {onOff ? <button type="button" className="kw-pic-off" aria-label={offLabel ?? words.picture.off} title={offLabel ?? words.picture.off} onClick={onOff}>{uiIcon('close')}</button> : null}
    </span>
  );
});

/** A picture on its way to this place: the file itself, and over it what is being done or why it did not go. */
export const PictureOnWay = memo(function PictureOnWay({ kind, id, index }: { kind: 'stem' | 'option' | 'image' | 'cover'; id: string; index?: number }) {
  const { pictures, words } = useRoom();
  const target: SheetPictureTarget = kind === 'option' ? { kind, blockId: id, index: index! } : { kind, blockId: id };
  const note = useSheet(pictures, (notes) => notes.get(pictureKey(target)));
  if (!note) return null;
  const failed = 'failed' in note;
  return (
    <span className="kw-pic" data-up={failed ? 'bad' : 'wait'} data-bare={note.url ? undefined : ''}>
      {note.url ? <img src={note.url} alt="" /> : null}
      <span className="kw-pic-s" role={failed ? 'alert' : 'status'}>
        {failed ? note.failed : words.picture.loading}
        {failed ? <button type="button" onClick={note.again}>{words.picture.again}</button> : null}
        {failed ? <button type="button" onClick={() => pictures.pick(target)}>{words.picture.other}</button> : null}
      </span>
    </span>
  );
});
