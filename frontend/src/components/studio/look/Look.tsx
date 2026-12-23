/**
 * «Оформление» (konstr/DESIGN.md §3, §4): the pupil's live page and the settings beside it; on a phone the page stands
 * above them. «Страница теста» is how the page looks, «После теста» is what a pupil sees at the end, with a slider for
 * the result. Everything pressed here is on the live page at once and is one step of the common history.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LookProps, Place, SheetPage } from '../../../types/sheet';
import { coverUrl } from '../../../api/itemPictures';
import { sheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';
import { draggingFiles, pictureFiles } from '../pictures';
import { useDark } from '../useDark';
import { AfterPart } from './AfterPart';
import { Devices, type Device } from './Devices';
import { livePage, resultAt, sampleAnswer, shortened, withSample } from './lookModel';
import { PagePart } from './PagePart';
import { PupilPage, PupilResult } from './PupilPage';
import './look.css';

interface Kept {
  part: 'page' | 'after';
  device: Device;
  percent: number;
  /** «Подробнее» is open. */
  more: boolean;
}
/** «Вопросы» and back: the same part, the same slider. */
const KEPT = new WeakMap<Place, Kept>();
const START: Kept = { part: 'page', device: 'desktop', percent: 80, more: false };

const hasQuestions = (page: SheetPage) => page.items.length > 0;

export default function Look({ data, place, pictures, size }: LookProps) {
  const [kept, setKept] = useState(() => KEPT.get(place) ?? START);
  const keep = (patch: Partial<Kept>) => setKept((was) => ({ ...was, ...patch }));
  useEffect(() => { KEPT.set(place, kept); }, [place, kept]);
  const { part, percent, more } = kept;
  const device = size.phone ? 'phone' : kept.device;

  const exam = useSheet(data, (now) => now.exam);
  const words = sheetWords(exam);
  const dark = useDark();
  // What a pupil has now; while no question is finished, what is written: a colour needs something to be seen on.
  const page = useSheet(data, () => (hasQuestions(data.seen()) ? data.seen() : data.written()));
  const live = useMemo(() => withSample(livePage(page)), [page]);
  const result = useMemo(() => resultAt(live.doc, live.items, percent), [live, percent]);
  const first = useMemo(() => sampleAnswer(live), [live]);
  // Drawn again when a picture of the page comes up.
  const imageUrl = (path: string) => pictures.urlOf(path) ?? coverUrl(path);

  // Each part begins at its top, and so does the page: its heading has asked for the focus and moved it.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const box of root.current?.querySelectorAll('.kl-side, .kl-scroll') ?? []) box.scrollTop = 0;
  }, [part]);

  // A picture pasted or dropped past its place has one place to go: the background while its pictures are open, else the
  // cover. After the test every message has its own, so there it goes only into the one it is given to.
  const give = (file: File | undefined) => {
    if (!file || part !== 'page') return;
    pictures.take(root.current?.querySelector('[data-use="background"]') ? { kind: 'background' } : { kind: 'cover', blockId: 'cover' }, file);
  };
  const given = useRef(give);
  useEffect(() => { given.current = give; });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = pictureFiles(event.clipboardData?.files)[0];
      if (!file || event.defaultPrevented) return;
      event.preventDefault();
      given.current(file);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);

  return (
    <div
      ref={root}
      className="kl-look"
      data-phone={size.phone || undefined}
      // Without this the browser would leave the test and open the file.
      onDragOver={(event) => { if (draggingFiles(event.dataTransfer)) event.preventDefault(); }}
      onDrop={(event) => {
        if (!draggingFiles(event.dataTransfer)) return;
        event.preventDefault();
        give(pictureFiles(event.dataTransfer.files)[0]);
      }}
    >
      <div className="kl-live">
        {size.phone && part === 'page' ? null : (
          <div className="kl-tools">
            {size.phone ? null : <Devices words={words.look} device={device} onDevice={(next) => keep({ device: next })} />}
            {part === 'after' ? (
              <label className="kl-got">
                <span>{words.after.got(result.percent)}</span>
                <input type="range" min={0} max={100} step={5} value={percent} aria-label={words.after.slider} aria-valuetext={words.after.got(result.percent)} onChange={(event) => keep({ percent: Number(event.target.value) })} />
              </label>
            ) : null}
          </div>
        )}
        <div className="kl-frame" role="group" aria-label={words.view.title} data-device={device}>
          <div className="kl-scroll">
            {part === 'after' ? (
              <PupilResult live={live} dark={dark} result={result} calm imageUrl={imageUrl} />
            ) : (
              <PupilPage key={live.doc.layout} live={live} dark={dark} given={first} cut={shortened} calm imageUrl={imageUrl} onFinish={(got) => keep({ part: 'after', percent: got.percent })} />
            )}
          </div>
        </div>
      </div>
      <div className="kl-side" data-scroller="">
        <div className="sh-few" data-fill="" role="group" aria-label={words.look.partsLabel}>
          {(['page', 'after'] as const).map((one) => (
            <button key={one} type="button" aria-pressed={part === one} onClick={() => keep({ part: one })}>{words.look.parts[one]}</button>
          ))}
        </div>
        {part === 'page' ? (
          <PagePart data={data} pictures={pictures} words={words} dark={dark} more={more} onMore={(open) => keep({ more: open })} />
        ) : (
          <AfterPart data={data} pictures={pictures} words={words} onBand={(band) => { if (percent < band.from || percent > band.to) keep({ percent: Math.round((band.from + band.to) / 2) }); }} />
        )}
      </div>
    </div>
  );
}
