import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { pictureKey, type SheetPictures, type SheetPictureTarget } from '../../../types/sheet';
import type { SheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';
import { draggingFiles, pictureFiles, type UploadStage } from '../pictures';

/** How far a picture is: read, made smaller, on its way up. Its bytes are not counted: the network does not tell. */
const STEP: Record<UploadStage, number> = { read: 1, shrink: 2, upload: 3 };

interface PictureSpotProps {
  pictures: SheetPictures;
  target: SheetPictureTarget;
  /** The picture that stands there now. */
  path: string | null;
  words: SheetWords;
  /** The button of an empty place. */
  empty: ReactNode;
  /** Words instead of a button with a line: one of several in a card. */
  quiet?: boolean;
  onOff: () => void;
  children?: ReactNode;
}

/**
 * The place of one picture: the button, the picture on its way, the words why it did not go, the picture itself. A file
 * may be dropped on it or pasted while the focus is in it; what was there stays until the new one is up.
 */
export function PictureSpot({ pictures, target, path, words, empty, quiet = false, onOff, children }: PictureSpotProps) {
  const note = useSheet(pictures, (notes) => notes.get(pictureKey(target)));
  const url = useSheet(pictures, () => (path ? pictures.urlOf(path) : null));
  const [over, setOver] = useState(false);
  // A file passes over every child of the place: it has left when all of them are left.
  const depth = useRef(0);
  const failed = note && 'failed' in note ? note : null;
  const going = note && 'stage' in note ? note : null;

  const files = (event: DragEvent) => {
    if (!draggingFiles(event.dataTransfer)) return false;
    event.preventDefault();
    return true;
  };
  const shown = going?.url ?? url;
  return (
    <div
      className="kl-spot"
      data-over={over || undefined}
      onDragEnter={(event) => { if (files(event)) { depth.current += 1; setOver(true); } }}
      onDragOver={(event) => { if (files(event)) event.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(event) => { if (files(event) && (depth.current -= 1) <= 0) { depth.current = 0; setOver(false); } }}
      onDrop={(event) => {
        if (!files(event)) return;
        event.stopPropagation();
        depth.current = 0;
        setOver(false);
        // A file that is no picture goes too: the place says why it is not taken.
        const file = pictureFiles(event.dataTransfer.files)[0] ?? event.dataTransfer.files[0];
        if (file) pictures.take(target, file);
      }}
      onPaste={(event) => {
        const file = pictureFiles(event.clipboardData.files)[0];
        if (!file) return;
        event.preventDefault();
        event.stopPropagation();
        pictures.take(target, file);
      }}
    >
      {going || path ? (
        <div className="kl-pic" data-going={going ? '' : undefined}>
          {shown ? <img src={shown} alt="" /> : <span className="kl-pic-wait" />}
          {going ? <span className="kl-pic-line"><progress max={4} value={STEP[going.stage]} aria-label={words.picture.loading} />{words.picture.loading}</span> : (
            <>
              <button type="button" className="sh-words" onClick={() => pictures.pick(target)}>{words.look.replace}</button>
              <button type="button" className="sh-words" onClick={onOff}>{words.look.off}</button>
            </>
          )}
        </div>
      ) : (
        <button type="button" className={quiet ? 'sh-words kl-start' : 'sh-line kl-start'} data-quiet={quiet ? '' : undefined} onClick={() => pictures.pick(target)}>{empty}</button>
      )}
      <p className="kl-pic-said" role="status" data-bad={failed ? '' : undefined}>
        {failed ? failed.failed : null}
        {failed ? <button type="button" className="sh-link" onClick={failed.again}>{failed.url && failed.failed === words.picture.failed ? words.picture.again : words.picture.other}</button> : null}
      </p>
      {children}
    </div>
  );
}
