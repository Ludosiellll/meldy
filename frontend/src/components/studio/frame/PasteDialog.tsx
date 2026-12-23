import { useEffect, useMemo, useRef, useState } from 'react';
import { parseBank } from '../../../api/containers';
import type { BankParseResult } from '../../../types/container';
import type { PasteRead, SheetData } from '../../../types/sheet';
import { errorText } from '../../containers/copyImport';
import { ACCEPT } from '../../containers/import/readFiles';
import { QUICK } from '../../quick/copyQuick';
import { usePasteParse } from '../../quick/usePasteParse';
import { sheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';
import { Dialog } from './Dialog';
import { pasteOf } from './readPaste';

/** So many of the lines that are no questions are shown. */
const SKIPPED = 20;
type FromFile = { name: string; result: BankParseResult | null; failed: string | null };

/** «Вставить готовые вопросы»: a text or a file, what was read in it, and one button that puts it on the sheet. */
export function PasteDialog({ data, start, onAdd, onClose }: { data: SheetData; start: string; onAdd: (read: PasteRead) => void; onClose: () => void }) {
  const exam = useSheet(data, (now) => now.exam);
  const { paste } = sheetWords(exam);
  const [text, setText] = useState(start);
  const [file, setFile] = useState<FromFile | null>(null);
  const parse = usePasteParse(file ? '' : text);
  const input = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  useEffect(() => () => reading.current?.abort(), []);

  const result = file ? file.result : text.trim() ? parse.result : null;
  const read = useMemo(() => (result ? pasteOf(result) : null), [result]);
  const busy = file ? !file.result && !file.failed : parse.reading || (text.trim() !== '' && parse.parsedText !== text && !parse.failed);
  const ready = !busy && read && read.made.length > 0 ? read : null;

  const take = (picked: File) => {
    reading.current?.abort();
    const own = new AbortController();
    reading.current = own;
    setText('');
    setFile({ name: picked.name, result: null, failed: null });
    parseBank({ file: picked, signal: own.signal }).then(
      (found) => { if (reading.current === own) setFile({ name: picked.name, result: found, failed: null }); },
      (error: unknown) => { if (reading.current === own) setFile({ name: picked.name, result: null, failed: errorText(error) }); },
    );
  };

  const said = busy ? paste.reading
    : file?.failed ? file.failed
    : !file && parse.failed ? <>{paste.offline} <button type="button" className="sh-link" onClick={() => parse.now()}>{paste.retry}</button></>
    : !read ? paste.how
    : !read.made.length ? paste.none
    : [paste.found(read.made.length), read.bare ? paste.bare(read.bare) : '', Object.keys(result?.pictures ?? {}).length ? paste.pictures : ''].filter(Boolean).join(' ');
  return (
    <Dialog
      title={sheetWords(exam).more.paste}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="sh-line" onClick={() => input.current?.click()}>{paste.file}</button>
          <button type="button" className="sh-blue" data-paste-add="" disabled={!ready} onClick={() => { if (ready) onAdd(ready); }}>{ready ? paste.add(ready.made.length) : paste.addNone}</button>
        </>
      }
    >
      <textarea
        className="kf-paste" data-autofocus="" rows={11} aria-label={paste.label} placeholder={file ? file.name : QUICK.textPlaceholder} value={text}
        onChange={(event) => { reading.current?.abort(); reading.current = null; setFile(null); setText(event.target.value); }}
        onPaste={(event) => { const picked = event.clipboardData.files[0]; if (picked && !picked.type.startsWith('image/')) { event.preventDefault(); take(picked); } }}
      />
      <input ref={input} type="file" hidden accept={ACCEPT} onChange={(event) => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) take(picked); }} />
      <p className="kf-line" role="status" data-paste-line="">{file ? <b>{file.name} </b> : null}{said}</p>
      {!busy && read?.made.length && read.skipped.length ? (
        <details className="kf-skipped">
          <summary>{paste.skipped(read.skipped.length)}</summary>
          <ul>{read.skipped.slice(0, SKIPPED).map((line, at) => <li key={at}>{line}</li>)}</ul>
        </details>
      ) : null}
    </Dialog>
  );
}
