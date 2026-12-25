import { useRef, useState } from 'react';
import { COVER_BUCKET, coverUrl, pictureFromFile, picturePath, uploadPicture } from '../../api/itemPictures';
import type { Uuid } from '../../types/container';
import { QA_SETUP } from '../quiz/copyAuthor';
import type { SendWords } from './copySend';

interface CoverProps {
  testId: Uuid;
  path: string | null;
  words: SendWords['rows']['cover'];
  disabled: boolean;
  onChange: (path: string | null) => void;
}
/** The cover of a link with the plain look: a picture of its own, uploaded as soon as it is chosen. */
export function Cover({ testId, path, words, disabled, onChange }: CoverProps) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const take = async (file: Blob) => {
    setNote(null);
    setBusy(true);
    try {
      const made = await pictureFromFile(file);
      if (typeof made === 'string') { setNote({ type: QA_SETUP.coverType, size: QA_SETUP.coverSize, heic: QA_SETUP.coverHeic }[made]); return; }
      // The bucket takes PNG, JPEG, GIF and WebP; a BMP the browser could not draw anew stays a BMP.
      const to = made.picture.type === 'image/bmp' ? null : picturePath(testId, made.id, made.picture.type);
      if (!to) setNote(QA_SETUP.coverType);
      else if ((await uploadPicture(to, made.picture, COVER_BUCKET)) === 'refused') setNote(QA_SETUP.coverRefused);
      else onChange(to);
    } catch {
      setNote(QA_SETUP.coverFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="sn-row" role="group" aria-label={words.label}>
        <span className="sn-row-l">{words.label}</span>
        <span className="sn-row-b">
          {path ? <img src={coverUrl(path)} alt="" /> : null}
          <button type="button" className="sh-words" data-cover="" disabled={disabled || busy} onClick={() => input.current?.click()}>{path ? words.replace : words.add}</button>
          {path ? <button type="button" className="sh-words" data-cover-off="" disabled={disabled || busy} onClick={() => { setNote(null); onChange(null); }}>{words.off}</button> : null}
        </span>
        <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void take(file); }} />
      </div>
      {busy || note ? <p className="sn-note" data-bad={note && !busy ? true : undefined} role={note && !busy ? 'alert' : 'status'}>{busy ? QA_SETUP.coverUploading : note}</p> : null}
    </>
  );
}
