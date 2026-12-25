import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { SheetField } from '../../../types/sheet';
import { DOC_TEXT_MAX, DOC_URL_MAX } from '../../../types/testDoc';
import { STUDIO } from '../copyStudio';
import { wrapMark } from '../Editable';
import { useRoom } from './room';
import { canScript, script, type ScriptPlace } from './scripts';
import { placeOfWords } from './view';

interface Chosen {
  id: string;
  field: SheetField;
  /** A text or a note: bold, italic, a link. A question: an index and a power. */
  rich: boolean;
  start: number;
  end: number;
  top: number;
  left: number;
}
type Mark = 'bold' | 'italic' | 'link';
/** Ctrl+B, I, K, by the place of the key: a Russian layout has other letters there. */
const MARK_KEYS: Partial<Record<string, Mark>> = { KeyB: 'bold', KeyI: 'italic', KeyK: 'link' };

/** The height of the bar and the room under it. */
const BAR = 54;

const fieldNow = () => (document.activeElement instanceof HTMLTextAreaElement && document.activeElement.dataset.f ? document.activeElement : null);

/**
 * The small bar over chosen words: x₂ and x² in a question, bold, italic and a link in a text of the page. It stands
 * right over them; on a phone under them, where the system's own bar takes the place above.
 */
export function Signs() {
  const { acts, size, words: { question: q } } = useRoom();
  const box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [link, setLink] = useState<{ href: string; bad: boolean } | null>(null);

  useEffect(() => {
    const look = () => {
      if (box.current?.contains(document.activeElement)) return;
      const field = fieldNow();
      const node = field?.closest<HTMLElement>('[data-id][data-open]');
      const rich = Boolean(field?.classList.contains('kw-para'));
      const words = field?.value.slice(field.selectionStart, field.selectionEnd) ?? '';
      setLink(null);
      if (!field || !node || !words || !(rich || canScript(words))) { setChosen(null); return; }
      const [frame, line] = [node.getBoundingClientRect(), field.getBoundingClientRect()];
      const at = placeOfWords(field, field.selectionStart, field.selectionEnd);
      setChosen({
        id: node.dataset.id!, field: field.dataset.f as SheetField, rich, start: field.selectionStart, end: field.selectionEnd,
        left: line.left - frame.left + at.left, top: line.top - frame.top + (size.phone ? at.bottom + 8 : at.top - BAR),
      });
    };
    const key = (event: KeyboardEvent) => {
      const kind = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey ? MARK_KEYS[event.code] : undefined;
      const field = fieldNow();
      if (!kind || !field?.classList.contains('kw-para')) return;
      event.preventDefault();
      if (kind === 'link') { if (field.selectionStart !== field.selectionEnd) setLink({ href: 'https://', bad: false }); } else put(field, kind);
    };
    document.addEventListener('selectionchange', look);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('selectionchange', look); document.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `put` reads only the acts, which stay
  }, [acts, size.phone]);

  // Words at the end of a line: the bar stays inside the question.
  useLayoutEffect(() => {
    const bar = box.current;
    if (bar && chosen) bar.style.left = `${Math.max(0, Math.min(chosen.left, (bar.offsetParent?.clientWidth ?? 0) - bar.offsetWidth - 8))}px`;
  }, [chosen, link]);

  /** New words into the field, drawn at once, and the same words chosen again. */
  const write = (field: HTMLTextAreaElement, value: string, start: number, end: number) => {
    flushSync(() => acts.write(field.closest<HTMLElement>('[data-id]')!.dataset.id!, field.dataset.f as SheetField, value));
    field.focus({ preventScroll: true });
    field.setSelectionRange(start, end);
  };
  const put = (field: HTMLTextAreaElement, mark: Mark, href = '', from = field.selectionStart, to = field.selectionEnd) => {
    const made = wrapMark(field.value, from, to, mark, href);
    if (made.value.length <= DOC_TEXT_MAX) write(field, made.value, made.start, made.end);
  };
  if (!chosen) return null;
  const field = () => document.querySelector<HTMLTextAreaElement>(`[data-open][data-id="${chosen.id}"] [data-f="${chosen.field}"]`)!;
  const move = (place: ScriptPlace) => {
    const { value } = field();
    const next = script(value.slice(chosen.start, chosen.end), place);
    write(field(), value.slice(0, chosen.start) + next + value.slice(chosen.end), chosen.start, chosen.start + next.length);
  };
  const putLink = () => {
    const href = link!.href.trim();
    if (!/^https:\/\/\S+$/.test(href) || href.length > DOC_URL_MAX) { setLink({ href, bad: true }); return; }
    setLink(null);
    put(field(), 'link', href, chosen.start, chosen.end);
  };
  return (
    <div ref={box} className="kw-signs" data-id-of={chosen.id} role="toolbar" aria-label={STUDIO.marksLabel} style={{ top: chosen.top }} onMouseDown={(event) => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); }}>
      {link ? (
        <>
          <input
            type="url" autoFocus value={link.href} aria-label={STUDIO.linkAsk} aria-invalid={link.bad || undefined} onChange={(event) => setLink({ href: event.target.value, bad: false })}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Enter') putLink();
              else { setLink(null); write(field(), field().value, chosen.start, chosen.end); }
            }}
          />
          <button type="button" onClick={putLink}>{STUDIO.linkPut}</button>
          {link.bad ? <span role="alert">{STUDIO.linkBad}</span> : null}
        </>
      ) : chosen.rich ? (
        <>
          <button type="button" aria-label={STUDIO.marks.bold} title={`${STUDIO.marks.bold} · Ctrl+B`} onClick={() => put(field(), 'bold')}><b aria-hidden="true">Ж</b></button>
          <button type="button" aria-label={STUDIO.marks.italic} title={`${STUDIO.marks.italic} · Ctrl+I`} onClick={() => put(field(), 'italic')}><i aria-hidden="true">К</i></button>
          <button type="button" title={`${STUDIO.marks.link} · Ctrl+K`} onClick={() => setLink({ href: 'https://', bad: false })}>{STUDIO.marks.link}</button>
        </>
      ) : (
        <>
          <button type="button" aria-label={q.below} title={q.below} onClick={() => move('below')}><span aria-hidden="true">x<sub>2</sub></span></button>
          <button type="button" aria-label={q.above} title={q.above} onClick={() => move('above')}><span aria-hidden="true">x<sup>2</sup></span></button>
        </>
      )}
    </div>
  );
}
