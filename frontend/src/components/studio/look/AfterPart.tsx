import { useEffect, useRef, useState } from 'react';
import type { LookProps } from '../../../types/sheet';
import { DOC_MAX_BANDS, DOC_TEXT_MAX, DOC_TITLE_MAX, DOC_URL_MAX, type DocResults, type ResultBand } from '../../../types/testDoc';
import { typingKey } from '../../../lib/studio/history';
import type { SheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { BlockIcon, UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { pictureFiles } from '../pictures';
import { addBand, bandOrder, ctaWhole, dropBand, moveBorder, withScheme } from './lookModel';
import { PictureSpot } from './PictureSpot';

/**
 * «После теста»: a message for each part of the scale and a button with a link. The borders follow each other, so there
 * is no message for nobody and no percent with two. What is written here is on the page beside it at once: `onBand`
 * brings the slider to the percents of the message one writes in.
 */
export function AfterPart({ data, pictures, words, onBand }: Pick<LookProps, 'data' | 'pictures'> & { words: SheetWords; onBand: (band: ResultBand) => void }) {
  const { bands, cta } = useSheet(data, (now) => now.doc.results);
  const { after, look } = words;
  const set = (change: (results: DocResults) => DocResults, key: string | null = null) => data.change((doc) => ({ ...doc, results: change(doc.results) }), key);
  const patch = (at: number, field: 'title' | 'text' | 'image', value: string | null) =>
    set((now) => ({ ...now, bands: now.bands.map((band, k) => (k === at ? { ...band, [field]: value } : band)) }), value === null ? null : typingKey(`band:${at}`, field));
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(false);
  // A new message is written at once: the caret stands in its title.
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    list.current?.querySelector<HTMLElement>('.kl-band:last-child [data-band-title]')?.focus();
  }, [bands]);
  const more = bands.length < DOC_MAX_BANDS && addBand(bands) !== null;

  return (
    <>
      <p className="kl-note">{after.note}</p>
      <div className="kl-bands" ref={list}>
        {bandOrder(bands).map((at) => {
          const band = bands[at];
          return (
            <div
              key={at}
              className="kl-band"
              onFocus={(event) => { if (event.target.matches('.kl-in')) onBand(band); }}
              onPaste={(event) => {
                const file = pictureFiles(event.clipboardData.files)[0];
                if (!file) return;
                event.preventDefault();
                pictures.take({ kind: 'band', index: at }, file);
              }}
            >
              <div className="kl-band-head">
                {band.from === 0 ? <p>{after.first(band.to)}</p> : (
                  <label>
                    {after.from}
                    <Percent label={after.fromLabel} value={band.from} onPick={(from) => set((now) => ({ ...now, bands: moveBorder(now.bands, at, from) }))} />
                    {after.to(band.to)}
                  </label>
                )}
                <button type="button" className="sh-icon" aria-label={after.off} title={after.off} onClick={() => set((now) => ({ ...now, bands: dropBand(now.bands, at) }))}><UiIcon name="close" /></button>
              </div>
              <textarea className="kl-in" rows={1} data-band-title="" value={band.title} maxLength={DOC_TITLE_MAX} placeholder={after.title} aria-label={after.title} onChange={(event) => patch(at, 'title', event.target.value.replace(/\n/g, ' '))} />
              {band.text.trim() && !band.title.trim() ? <p className="kl-note" role="status">{STUDIO.bandNoTitle}</p> : null}
              <textarea className="kl-in" rows={2} value={band.text} maxLength={DOC_TEXT_MAX} placeholder={after.words} aria-label={after.words} onChange={(event) => patch(at, 'text', event.target.value)} />
              <PictureSpot pictures={pictures} target={{ kind: 'band', index: at }} path={band.image} words={words} empty={<><BlockIcon type="image" />{look.grounds.image}</>} quiet onOff={() => patch(at, 'image', null)} />
            </div>
          );
        })}
      </div>
      {more ? (
        <button type="button" className="sh-words kl-add" data-quiet="" onClick={() => { added.current = true; set((now) => ({ ...now, bands: addBand(now.bands) ?? now.bands })); }}>
          <UiIcon name="plus" />
          {after.add}
        </button>
      ) : null}
      <Link words={words} cta={cta} set={set} />
    </>
  );
}

/** A percent is taken when the field is left: half of a number is no border. */
function Percent({ label, value, onPick }: { label: string; value: number; onPick: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const take = () => {
    setTyped(null);
    if (typed && Number(typed) !== value) onPick(Number(typed));
  };
  return (
    <input
      className="kl-in kl-percent"
      inputMode="numeric"
      aria-label={label}
      value={typed ?? value}
      onChange={(event) => setTyped(event.target.value.replace(/\D/g, '').slice(0, 3))}
      onBlur={take}
      onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) take(); }}
    />
  );
}

function Link({ words: { after }, cta, set }: { words: SheetWords; cta: DocResults['cta']; set: (change: (results: DocResults) => DocResults, key?: string | null) => void }) {
  const { label = '', url = '' } = cta ?? {};
  const [left, setLeft] = useState(true);
  const put = (next: { label: string; url: string }, field: string | null) =>
    set((now) => ({ ...now, cta: next.label || next.url ? next : null }), field === null ? null : typingKey('results', field));
  // Not while it is being typed: «htt» is not a mistake yet.
  const bad = left && url !== '' && !ctaWhole({ label: '-', url });
  return (
    <div className="kl-set" role="group" aria-label={after.button}>
      <p className="kl-name">{after.button}</p>
      <input className="kl-in" value={label} maxLength={DOC_TITLE_MAX} placeholder={after.buttonName} aria-label={after.buttonNameLabel} onChange={(event) => put({ label: event.target.value, url }, 'label')} />
      <input
        className="kl-in"
        type="url"
        inputMode="url"
        value={url}
        maxLength={DOC_URL_MAX}
        placeholder="https://"
        aria-label={after.buttonUrl}
        aria-invalid={bad || undefined}
        onChange={(event) => put({ label, url: event.target.value }, 'url')}
        onFocus={() => setLeft(false)}
        onBlur={() => {
          setLeft(true);
          const whole = withScheme(url);
          if (whole !== url) put({ label, url: whole }, null);
        }}
      />
      {bad ? <p className="kl-note" data-bad="" role="alert">{STUDIO.ctaBad}</p> : null}
    </div>
  );
}
