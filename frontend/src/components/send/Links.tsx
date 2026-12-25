import { useEffect, useMemo, useRef, useState } from 'react';
import { copyText } from '../../lib/clipboard';
import { qrCode, shortLink } from '../../lib/quizzes/qr';
import type { QuizListRow } from '../../types/quiz';
import { QrScreen } from '../quiz/QuizShare';
import { Link } from 'react-router-dom';
import type { Uuid } from '../../types/container';
import { linkCounts, linkState, type SendWords } from './copySend';
import { resultsPath } from './paths';

const QUIET = 2;
const COPIED = 2500;

export function Qr({ url, label }: { url: string; label: string }) {
  const code = useMemo(() => qrCode(url), [url]);
  const side = code.size + QUIET * 2;
  return (
    <svg className="sn-qr" viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={code.path} fill="#0b121c" />
    </svg>
  );
}

/** «Скопировать ссылку», and the answer in the same place. */
function Copy({ url, words, focus }: { url: string; words: SendWords['link']; focus: boolean }) {
  const [said, setSaid] = useState<'copied' | 'failed' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (focus) button.current?.focus({ preventScroll: true }); }, [focus]);
  useEffect(() => {
    if (said !== 'copied') return undefined;
    const timer = window.setTimeout(() => setSaid(null), COPIED);
    return () => window.clearTimeout(timer);
  }, [said]);
  return (
    <>
      <button ref={button} type="button" className="sh-blue" data-copy="" onClick={() => void copyText(url).then((done) => setSaid(done ? 'copied' : 'failed'))}>{said === 'copied' ? words.copied : words.copy}</button>
      <span className="kf-sr" role="status">{said === 'copied' ? words.copied : ''}</span>
      {said === 'failed' ? <p className="sn-note" role="alert">{words.copyFailed}</p> : null}
    </>
  );
}

export type LinkAct = 'settings' | 'close' | 'remove';
interface LinksProps {
  testId: Uuid;
  rows: readonly QuizListRow[];
  words: SendWords;
  /** The one that is opened. */
  now: Uuid;
  /** It has just been made: the way on is to copy it. */
  fresh: boolean;
  /** The page has been written in since, and those who have not begun get it so. */
  onOpen: (id: Uuid) => void;
  onAct: (act: LinkAct, row: QuizListRow) => void;
}
/** Every link of the test, one of them opened: its code, its address, who has written, what can be done with it. */
export function Links({ testId, rows, words, now, fresh, onOpen, onAct }: LinksProps) {
  return (
    <ul className="sn-links">
      {rows.map((row) => {
        const open = row.id === now;
        return (
          <li key={row.id} data-link={row.id} data-open={open || undefined}>
            <h2>
              <button type="button" aria-expanded={open} onClick={() => onOpen(row.id)}>
                <span>{row.title}</span>
                <small>{[linkState(row), ...(open ? [] : linkCounts(row))].join(' · ')}</small>
              </button>
            </h2>
            {open ? <Opened testId={testId} row={row} words={words} fresh={fresh} onAct={onAct} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Opened({ testId, row, words, fresh, onAct }: { testId: Uuid; row: QuizListRow; words: SendWords; fresh: boolean; onAct: LinksProps['onAct'] }) {
  const { link } = words;
  const [big, setBig] = useState(false);
  const url = `${window.location.origin}/k/${row.code}`;
  const counts = linkCounts(row);
  const share = typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? () => { navigator.share({ title: row.title, url }).catch(() => undefined); } : null;
  return (
    <div className="sn-link">
      {row.state === 'closed' ? <p>{link.closed}</p> : (
        <div className="sn-got">
          <Qr url={url} label={link.qrLabel} />
          <div>
            <p className="sn-url">{shortLink(url)}</p>
            <div className="sn-got-b">
              <Copy url={url} words={link} focus={fresh} />
              <button type="button" className="sh-words" data-qr="" aria-haspopup="dialog" onClick={() => setBig(true)}>{link.qr}</button>
              {share ? <button type="button" className="sh-words" data-share="" onClick={share}>{link.share}</button> : null}
              <a className="sh-words" data-as-pupil="" href={`/k/${row.code}`} target="_blank" rel="noopener noreferrer">{link.asPupil}</a>
            </div>
          </div>
        </div>
      )}
      <p>{counts.length ? counts.join(' · ') : link.nobody[row.state]}</p>
      {row.state === 'closed' ? null : <p className="sn-note">{row.design === true ? link.edited : link.plain}</p>}
      <div className="sn-acts">
        <Link className="sh-words" data-link-act="results" to={resultsPath(testId, row.id)}>{link.results}</Link>
        <button type="button" className="sh-words" data-link-act="settings" onClick={() => onAct('settings', row)}>{link.settings}</button>
        {row.state === 'closed' ? null : <button type="button" className="sh-words" data-link-act="close" onClick={() => onAct('close', row)}>{link.close}</button>}
        <button type="button" className="sh-words" data-link-act="remove" onClick={() => onAct('remove', row)}>{link.remove}</button>
      </div>
      {big ? <QrScreen url={url} title={row.title} onClose={() => setBig(false)} /> : null}
    </div>
  );
}
