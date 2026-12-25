import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { mayLeave } from '../../../lib/leaveCheck';
import { TEMPLATES } from '../../../lib/studio/templates';
import type { Place, SheetData, SheetPictures, SheetTab, SheetTools } from '../../../types/sheet';
import { sendPath } from '../../send/paths';
import ExportSheet from '../../port/ExportSheet';
import GenerateSheet from '../../port/GenerateSheet';
import Contents from '../contents/Contents';
import { lackAct, sheetWords } from '../copySheet';
import LeaveSheet from '../data/LeaveSheet';
import { Menu } from '../kit/Menu';
import { useSheet, useSheetSize } from '../kit/useSheet';
import { useSheetLeave, type HeldText } from '../leave';
import Look from '../look/Look';
import View from '../look/View';
import { createActs } from '../write/acts';
import { AddMenu } from '../write/Menus';
import Page from '../write/Page';
import { CheckDialog } from './CheckDialog';
import type { CheckRow } from './checkList';
import { Dialog } from './Dialog';
import { KeysDialog } from './KeysDialog';
import { MoreMenu, type MoreAct } from './MoreMenu';
import { PasteDialog } from './PasteDialog';
import { PhoneBar } from './PhoneBar';
import { putPasted } from './readPaste';
import { TextPage } from './TextPage';
import { Toast } from './Toast';
import { TopBar } from './TopBar';
import { useKeys } from './useKeys';
import './frame.css';

const SendPage = lazy(() => import('../../send/SendPage'));

type Over = { kind: 'paste'; text: string } | { kind: 'check' | 'keys' | 'lecture' | 'file' | 'view' } | { kind: 'held'; then: () => void };
type OpenMenu = { kind: 'more' | 'examples' | 'add'; anchor: HTMLElement };

interface FrameProps {
  data: SheetData;
  place: Place;
  pictures: SheetPictures;
  userId: string | null;
  /** Goes to an address of the app. */
  go: (to: string) => void;
  /** «Вставить готовые вопросы» is open from the start, with this text in it. */
  startPaste?: string | null;
}
/** The constructor around the sheet: the bar, the tabs, «Ещё» with its dialogs, saving, leaving. */
function FrameOf({ data, place, pictures, userId, go, startPaste = null }: FrameProps) {
  const size = useSheetSize();
  const exam = useSheet(data, (now) => now.exam);
  const tab = useSheet(place, (now) => now.tab);
  const words = sheetWords(exam);
  const [over, setOver] = useState<Over | null>(startPaste === null ? null : { kind: 'paste', text: startPaste });
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [held, setHeld] = useState<HeldText | null>(null);
  const [saved, setSaved] = useState(0);
  const [acts] = useState(() => createActs(data, place));
  const row = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const leaving = useSheetLeave(data, go, held);

  // On a phone the constructor has the whole screen: the site's own bar would take a tenth of it (frame.css).
  useEffect(() => {
    document.documentElement.dataset.sheet = '';
    return () => { delete document.documentElement.dataset.sheet; };
  }, []);

  /** A dialog gives the focus back to its opener as it goes; what comes after it may send the focus further. */
  const closeThen = (then: () => void) => { flushSync(() => setOver(null)); then(); };
  /** What would take the text's words away asks about them first. */
  const free = (then: () => void) => { if (held) setOver({ kind: 'held', then }); else then(); };

  // — the tabs —
  const toTab = (next: SheetTab) => free(() => place.tab(next));
  const shown = useRef(tab);
  useEffect(() => {
    if (shown.current === tab) return;
    shown.current = tab;
    // What was pressed may have gone with its tab; «Править текстом» and «Отправить» put the focus on their own heading.
    if (document.activeElement === document.body && tab !== 'text' && tab !== 'send') document.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus({ preventScroll: true });
  }, [tab]);

  // — saving and sending —
  /** Everything to the server, the text of its page first. True when it is all there. */
  const saveAll = async (): Promise<boolean> => {
    if (held && !(await held.apply())) return false;
    const outcome = await data.save();
    if (outcome.kind === 'waits') place.ask(outcome.id);
    return outcome.kind === 'saved';
  };
  const save = () => {
    void saveAll().then((done) => {
      if (!done) return;
      setSaved((n) => n + 1);
      data.say(words.bar.savedNow);
    });
  };
  const send = () => {
    void saveAll().then((done) => {
      if (!done) return;
      if (data.seen().items.length) { go(sendPath(data.get().testId)); return; }
      const first = [...data.get().questions.values()].find((question) => question.lack !== null);
      if (!first) { data.tell(words.check.empty); place.tab('write'); return; }
      data.tell(lackAct(first.lack!, data.get().numbers.get(first.id)!, first.kind, exam));
      place.goTo(first.id);
    });
  };
  /** The question being written is left first: a pupil sees it as it will be. */
  const view = () => free(() => {
    const { open } = place.get();
    if (open) data.leave(open);
    setOver({ kind: 'view' });
  });
  const ask = (id: string) => free(() => place.ask(id));

  // — ready questions —
  const tools = useMemo<SheetTools>(() => ({
    openPaste: (text = '') => setOver({ kind: 'paste', text }),
    openExamples: (anchor) => setMenu({ kind: 'examples', anchor }),
    openLecture: () => setOver({ kind: 'lecture' }),
  }), []);
  const example = (id: (typeof TEMPLATES)[number]['id'], title: string) => {
    const first = data.get().doc.blocks.length === 0;
    place.tab('write');
    const added = data.addTemplate(id);
    if (!added) return;
    data.tell(words.start.exampleTaken(title), { back: true });
    // Added to a written test it stands at its end.
    if (first) place.open(null);
    else place.goTo(added.ids[0]);
  };

  const act = (what: MoreAct) => {
    switch (what) {
      case 'view': view(); return;
      case 'sheet': toTab('write'); return;
      case 'text': place.tab('text'); return;
      case 'home': void mayLeave().then(async (ok) => { if (ok) go(`/exams/c/${await data.ownId()}`); }); return;
      case 'keys': setOver({ kind: 'keys' }); return;
      case 'example': { const { anchor } = menu!; free(() => setMenu({ kind: 'examples', anchor })); return; }
      case 'paste': free(() => setOver({ kind: 'paste', text: '' })); return;
      default: free(() => setOver({ kind: what }));
    }
  };
  const toCheck = (check: CheckRow) => {
    if (check.act === 'name') { name.current?.focus(); name.current?.select(); }
    else if (check.act === 'answer') place.ask(check.id!);
    else if (check.id) place.goTo(check.id, data.get().questions.get(check.id)?.lack === 'stem' ? 'stem' : undefined);
  };
  const fromCheck = (check: CheckRow) => closeThen(() => toCheck(check));

  useKeys({ save, undo: data.undo, redo: data.redo, busy: over !== null || leaving !== null, typing: tab === 'text' });
  const closeMenu = useCallback(() => setMenu(null), []);
  const close = () => setOver(null);

  return (
    <div className="kf" data-tab-now={tab}>
      <TopBar data={data} place={place} size={size} saved={saved} held={held !== null} back={exam ? '/exams' : '/exams?view=tests'} nameRef={name} onTab={toTab} onAsk={ask} onSave={save} onView={view} onMore={(anchor) => setMenu({ kind: 'more', anchor })} onSend={send} />
      {tab === 'write' ? (
        <div ref={row} className="kf-row">
          <Contents data={data} place={place} size={size} />
          <Page data={data} place={place} tools={tools} pictures={pictures} size={size} />
        </div>
      ) : tab === 'send' ? (
        <div className="kf-row"><Suspense fallback={null}><SendPage data={data} onGo={toCheck} onWrite={() => place.tab('write')} /></Suspense></div>
      ) : (
        <div className="kf-row">{tab === 'look' ? <Look data={data} place={place} pictures={pictures} size={size} /> : <TextPage data={data} onHeld={setHeld} onDone={() => place.tab('write')} />}</div>
      )}
      {size.phone && tab === 'write' ? <PhoneBar data={data} place={place} sheet={row} onAdd={() => acts.add(null, acts.endOfPage())} onOther={(anchor) => setMenu({ kind: 'add', anchor })} onSend={send} /> : null}

      {menu?.kind === 'more' ? <MoreMenu data={data} place={place} size={size} anchor={menu.anchor} held={held !== null} onAct={act} onClose={closeMenu} /> : null}
      {menu?.kind === 'add' ? <AddMenu data={data} place={place} anchor={menu.anchor} phone={size.phone} onClose={closeMenu} onPicture={(id) => pictures.pick({ kind: 'image', blockId: id })} /> : null}
      {menu?.kind === 'examples' ? (
        <Menu
          anchor={menu.anchor} title={words.start.examples} phone={size.phone} onClose={closeMenu}
          parts={[TEMPLATES.map(({ id, title, lead, questions }) => ({ key: id, words: title, note: words.start.exampleOf(questions, lead), act: () => example(id, title) }))]}
        />
      ) : null}

      {over?.kind === 'paste' ? <PasteDialog data={data} start={over.text} onClose={close} onAdd={(read) => closeThen(() => { place.tab('write'); putPasted(data, place, read, acts.endOfPage()); })} /> : null}
      {over?.kind === 'lecture' ? (
        <GenerateSheet
          userId={userId} exam={exam} onClose={close}
          onAdd={async (inputs) => {
            closeThen(() => { place.tab('write'); putPasted(data, place, { made: inputs, bare: 0, skipped: [] }, acts.endOfPage()); });
            return inputs.length;
          }}
        />
      ) : null}
      {over?.kind === 'check' ? <CheckDialog data={data} onClose={close} onGo={fromCheck} /> : null}
      {over?.kind === 'keys' ? <KeysDialog exam={exam} onClose={close} /> : null}
      {over?.kind === 'file' ? <Files data={data} onClose={close} /> : null}
      {over?.kind === 'view' ? <View data={data} at={place.get().open ?? place.get().at} onClose={close} /> : null}
      {over?.kind === 'held' ? (
        <Dialog
          title={words.text.held} onClose={close}
          foot={
            <>
              <button type="button" className="sh-line" data-held-act="back" onClick={close}>{words.text.back}</button>
              <button type="button" className="sh-line" data-held-act="drop" onClick={() => { const { then } = over; flushSync(() => { setOver(null); held?.drop(); }); then(); }}>{words.text.drop}</button>
              <button type="button" className="sh-ink" data-held-act="go" data-autofocus="" onClick={() => { const { then } = over; setOver(null); void held?.apply().then((applied) => { if (applied) then(); }); }}>{words.text.go}</button>
            </>
          }
        >
          <p>{words.text.heldNote}</p>
        </Dialog>
      ) : null}
      {leaving ? <LeaveSheet {...leaving} /> : null}
      <Toast data={data} />
    </div>
  );
}
export const Frame = memo(FrameOf);

/** «Скачать файлом»: the test as it stands on the sheet now, by the numbers it has there. */
function Files({ data, onClose }: { data: SheetData; onClose: () => void }) {
  const [page] = useState(() => {
    const { doc, items } = data.written();
    return { exam: data.get().exam, title: doc.title, items, numbers: new Map(items.map((item, at) => [item.id, at + 1])) };
  });
  return <ExportSheet {...page} onClose={onClose} />;
}
