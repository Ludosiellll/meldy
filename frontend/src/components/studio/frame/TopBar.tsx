import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { DOC_TITLE_MAX } from '../../../types/testDoc';
import type { Place, SheetData, SheetSize, SheetTab } from '../../../types/sheet';
import { headOf } from '../../../lib/studio/sheetModel';
import { saveWords, sheetWords } from '../copySheet';
import { UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { chevron } from '../write/QuestionFoot';
import '../kit/kit.css';
import './frame.css';

/** Always true, and the way on where there is one: to the question that waits, to a second try. */
function SaveLine({ data, saved, onAsk, onSave }: { data: SheetData; saved: number; onAsk: (id: string) => void; onSave: () => void }) {
  const line = useSheet(data, (now) => now.save);
  const exam = useSheet(data, (now) => now.exam);
  const { bar } = sheetWords(exam);
  const words = saveWords(line);
  const bad = line.kind === 'offline' || line.kind === 'failed' || line.kind === 'stale';
  return (
    <div key={saved} className="kf-save" role="status" title={bad ? words : undefined} data-save-line={line.kind} data-bad={bad || undefined} data-flash={saved > 0 || undefined}>
      {line.kind === 'waits' ? <button type="button" className="sh-link" onClick={() => onAsk(line.id)}>{words}</button> : <span>{words}</span>}
      {line.kind === 'failed' ? <button type="button" className="sh-link" onClick={onSave}>{bar.again}</button> : null}
      {line.kind === 'stale' ? <button type="button" className="sh-link" onClick={data.reload}>{bar.reload}</button> : null}
    </div>
  );
}

interface TopBarProps {
  data: SheetData;
  place: Place;
  size: SheetSize;
  /** Counts the presses of «Сохранить» that ended well: the line flashes. */
  saved: number;
  /** «Править текстом» holds words of its own: undo is the field's. */
  held: boolean;
  back: string;
  nameRef: RefObject<HTMLInputElement>;
  onTab: (tab: SheetTab) => void;
  onAsk: (id: string) => void;
  onSave: () => void;
  onView: () => void;
  onMore: (anchor: HTMLElement) => void;
  onSend: () => void;
}
/** The one line over everything: back and the name, the two tabs, saving, looking, sending. Two lines on a phone. */
export function TopBar({ data, place, size, saved, held, back, nameRef, onTab, onAsk, onSave, onView, onMore, onSend }: TopBarProps) {
  const title = useSheet(data, (now) => headOf(now.doc).title);
  const exam = useSheet(data, (now) => now.exam);
  const canUndo = useSheet(data, (now) => now.canUndo);
  const canRedo = useSheet(data, (now) => now.canRedo);
  const tab = useSheet(place, (now) => now.tab);
  const { bar } = sheetWords(exam);
  return (
    <div className="kf-bar" role="group" aria-label={bar.label}>
      <div className="kf-bar-a">
        <Link className="sh-icon" to={back} data-back="" aria-label={bar.back} title={bar.back}><UiIcon name="back" /></Link>
        {/* The line under the name belongs to it: two rows of 26 and 18 px are one target for a finger. */}
        <div className="kf-name" onClick={(event) => { if (!(event.target as Element).closest('button, input')) nameRef.current?.focus(); }}>
          <input
            ref={nameRef} data-name="" aria-label={bar.name} placeholder={bar.untitled} maxLength={DOC_TITLE_MAX} autoComplete="off" value={title}
            onChange={(event) => data.setHead({ title: event.target.value }, 'title')}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); }}
          />
          <SaveLine data={data} saved={saved} onAsk={onAsk} onSave={onSave} />
        </div>
      </div>
      <div className="kf-bar-b">
        <div className="sh-few" role="group" aria-label={bar.tabsLabel}>
          {(['write', 'look'] as const).map((one) => <button key={one} type="button" data-tab={one} aria-pressed={tab === one} onClick={() => onTab(one)}>{bar.tabs[one]}</button>)}
        </div>
        {size.phone ? null : (
          <span className="kf-steps">
            <button type="button" className="sh-icon" data-act="undo" aria-label={bar.undo} title={bar.undo} disabled={held || !canUndo} onClick={data.undo}><UiIcon name="undo" /></button>
            <button type="button" className="sh-icon" data-act="redo" aria-label={bar.redo} title={bar.redo} disabled={held || !canRedo} onClick={data.redo}><UiIcon name="redo" /></button>
          </span>
        )}
        <button type="button" className="sh-line" data-act="save" onClick={onSave}>{bar.save}</button>
        {size.view ? <button type="button" className="sh-words" data-act="view" title={bar.viewHint} onClick={onView}>{bar.view}</button> : null}
        <button type="button" className="sh-words" data-act="more" aria-haspopup="menu" onClick={(event) => onMore(event.currentTarget)}>{bar.more}{size.phone ? null : chevron}</button>
        {size.phone || tab === 'send' ? null : <button type="button" className="sh-blue" data-act="send" aria-label={bar.send} onClick={onSend}>{size.wide ? bar.send : bar.sendShort}</button>}
      </div>
    </div>
  );
}
