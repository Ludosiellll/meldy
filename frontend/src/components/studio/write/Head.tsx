import { DOC_CAPTION_MAX, DOC_TITLE_MAX } from '../../../types/testDoc';
import { headOf, sheetPages } from '../../../lib/studio/sheetModel';
import { useSheet } from '../kit/useSheet';
import { Field } from './Field';
import { Picture, PictureOnWay } from './Picture';
import { useRoom } from './room';

/** The top of the sheet: the name of the test, a line under it, its cover; on a later page, the page's own name. */
export function Head() {
  const { data, place, words } = useRoom();
  const { bar, head, part } = words;
  const at = useSheet(place, (state) => state.page);
  const title = useSheet(data, (state) => state.doc.title);
  const cover = useSheet(data, (state) => headOf(state.doc).cover);
  const empty = useSheet(data, (state) => state.doc.blocks.length === 0);
  const writing = useSheet(data, (state) => state.writing);
  const listName = useSheet(data, (state) => state.listName);
  // The «Новая страница» this page of a long test starts with: its name stands here, not once more among the parts.
  const page = useSheet(data, (state) => {
    const { paged, ranges } = sheetPages(state.doc);
    const block = paged ? state.doc.blocks[(ranges[at] ?? ranges[ranges.length - 1]).start] : null;
    return block?.type === 'page' ? block : null;
  });
  const pageName = page ? <div className="kw-fw" data-bare=""><Field id={page.id} name="ptitle" value={page.title} label={part.pageName} hint={part.pageName} max={DOC_TITLE_MAX} className={at > 0 ? 'kw-title' : 'kw-h-l'} /></div> : null;
  if (at > 0 && page) return <div className="kw-head">{pageName}</div>;
  return (
    <div className="kw-head">
      {writing ? <p className="kw-live">{head.writing(writing)}</p> : null}
      {cover?.image ? <div className="kw-cover"><Picture path={cover.image} onOff={() => data.setHead({ image: null })} offLabel={head.coverOff} /></div> : null}
      <PictureOnWay kind="cover" id="cover" />
      <div className="kw-fw" data-bare=""><Field id={null} name="title" value={title} label={bar.name} hint={bar.name} max={DOC_TITLE_MAX} className="kw-title" /></div>
      {listName ? <p className="kw-listname">{head.listName(listName)} <button type="button" className="sh-link" onClick={data.nameInList}>{head.sameName}</button></p> : null}
      {empty && !cover?.subtitle ? null : <div className="kw-fw" data-bare=""><Field id={null} name="sub" value={cover?.subtitle ?? ''} label={head.sub} hint={head.sub} max={DOC_CAPTION_MAX} className="kw-sub" /></div>}
      {pageName}
    </div>
  );
}
