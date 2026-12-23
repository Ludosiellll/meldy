import { sheetPages } from '../../../lib/studio/sheetModel';
import { RULE } from '../copySheet';
import { uiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { chevron } from './QuestionFoot';
import { useRoom } from './room';

/** Under the last question: one more, another kind, a text or a picture; in a long test, the way to the other pages. */
export function End() {
  const { data, place, acts, menu, size, words: { add } } = useRoom();
  const page = useSheet(place, (state) => state.page);
  const blocks = useSheet(data, (state) => state.doc.blocks);
  const { paged, ranges } = sheetPages({ blocks });
  const nameOf = (at: number) => { const block = blocks[ranges[at].start]; return (block?.type === 'page' && block.title.trim()) || add.page(at + 1); };
  return (
    <div className="kw-end">
      {/* On a phone the bar at the bottom of the screen has them, and an open question its own «+ Вопрос». */}
      {size.phone ? null : (
        <div className="kw-addrow">
          <button type="button" className="sh-ink" data-add="question" onClick={() => acts.add(null, acts.endOfPage())}>{uiIcon('plus')}{add.question}</button>
          <button type="button" className="sh-words" data-add="other" aria-haspopup="menu" onClick={(event) => menu({ kind: 'add', index: acts.endOfPage(), only: 'question', anchor: event.currentTarget })}>{add.other}{chevron}</button>
          <button type="button" className="sh-words" data-add="part" aria-haspopup="menu" onClick={(event) => menu({ kind: 'add', index: acts.endOfPage(), only: 'part', anchor: event.currentTarget })}>{add.part}{chevron}</button>
        </div>
      )}
      {paged ? (
        <nav className="kw-pages" aria-label={add.pages}>
          {page > 0 ? <button type="button" className="sh-words" data-quiet="" onClick={() => place.page(page - 1)}>{add.back(nameOf(page - 1))}</button> : <span />}
          {page < ranges.length - 1 ? <button type="button" className="sh-line" onClick={() => place.page(page + 1)}>{add.next(nameOf(page + 1))}</button> : null}
        </nav>
      ) : null}
    </div>
  );
}

/** Something had no room: said over the sheet, wherever the person was, with the way out where there is one. */
export function Full() {
  const { data, place, words } = useRoom();
  const full = useSheet(data, (state) => state.full);
  if (!full) return null;
  const newPage = (index: number) => {
    data.clearFull();
    const id = data.addPart('page', index);
    if (id) place.goTo(id, 'ptitle');
  };
  return (
    <div className="kw-full" role="alert">
      <p>{words.full[full.kind]}</p>
      {full.kind === 'page' ? <button type="button" className="sh-ink" onClick={() => newPage(full.index)}>{words.full.pageNew}</button> : null}
      <button type="button" className="sh-line" onClick={data.clearFull}>{RULE.ok}</button>
    </div>
  );
}
