import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TO_EXAMS } from '../../components/containers/copy';
import { NEW_TEST_PATH, studioPath } from '../../components/quick/paths';
import { isSendPath } from '../../components/send/paths';
import { sheetWords } from '../../components/studio/copySheet';
import { NEW_ID } from '../../components/studio/data/newTest';
import { Frame } from '../../components/studio/frame/Frame';
import { createPlace } from '../../components/studio/frame/place';
import { useSheet } from '../../components/studio/kit/useSheet';
import { usePictures } from '../../components/studio/look/usePictures';
import { useNewSheet, useSheetData } from '../../components/studio/useSheetData';
import { goneWords } from '../../components/test/copyTest';
import { KEYS } from '../../components/containers/copyImport';
import { useAuth } from '../../hooks/useAuth';
import { rememberContainerTitle } from '../../lib/containers/titleCache';
import { clearDraftValue, readDraftValue } from '../../lib/urlState';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import type { Place, PlaceState, SheetData, SheetLoad } from '../../types/sheet';
import type { Uuid } from '../../types/container';
import '../../components/exams/exams.css';

/** The constructor as it was before the sheet: kept for a while under ?old=1, with no link to it. */
const OldStudio = lazy(() => import('./OldStudio'));

/** Where each test was left in this tab: the way back from the sending, or from the lists, finds the same question. */
const left = new Map<Uuid, PlaceState>();

/** The place the address asks for (?view=list and ?view=text of the old links, ?block=), else the one the test was left at. */
function openPlace(data: SheetData, search: URLSearchParams, sending: boolean): Place {
  const { doc, testId } = data.get();
  const has = (id: string | null | undefined): id is string => doc.blocks.some((block) => block.id === id);
  const view = search.get('view');
  const block = search.get('block');
  const was = left.get(testId);
  const place = createPlace(data, view === 'list' ? { contents: true } : view === 'text' ? { tab: 'text' } : view || block || !was ? (sending ? { tab: 'send' } : {}) : { tab: sending ? 'send' : 'write', page: was.page, contents: was.contents, scroll: was.scroll, at: has(was.at) ? was.at : null });
  if (sending) return place;
  const open = has(block) ? block : !view && !block && has(was?.open) ? was.open : null;
  if (open) place.goTo(open);
  return place;
}

/** Where a test is written, and where it is sent from: two addresses of one sheet, which stays open between them. */
const writePath = (id: Uuid) => (id === NEW_ID ? NEW_TEST_PATH : studioPath(id));

function Ready({ data, userId, startPaste = null }: { data: SheetData; userId: string | null; startPaste?: string | null }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const sending = isSendPath(useLocation().pathname);
  const pictures = usePictures(data);
  // The address is read once: from then on the person goes where they go.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const place = useMemo(() => openPlace(data, search, sending), [data]);
  const title = useSheet(data, (now) => now.doc.title.trim());
  const exam = useSheet(data, (now) => now.exam);
  const testId = useSheet(data, (now) => now.testId);
  const tab = useSheet(place, (now) => now.tab);
  const words = sheetWords(exam);
  useDocumentTitle(tab === 'send' ? `${words.bar.sendShort}: ${title || words.bar.untitled}` : title || words.bar.untitled);
  useEffect(() => { if (title && testId !== NEW_ID) rememberContainerTitle(testId, title); }, [testId, title]);
  useEffect(() => () => { left.set(testId, place.get()); }, [testId, place]);

  // The address leads to the sending and back from it; a press that opens a question there leads the address.
  const address = useRef(sending);
  useLayoutEffect(() => {
    address.current = sending;
    if (sending) place.tab('send');
    else if (place.get().tab === 'send') place.tab('write');
  }, [sending, place]);
  useEffect(() => {
    if (tab !== 'send' && address.current && place.get().tab !== 'send') navigate(writePath(data.get().testId), { replace: true });
  }, [tab, place, data, navigate]);

  const go = useCallback((to: string) => navigate(to), [navigate]);
  return <Frame data={data} place={place} pictures={pictures} userId={userId} go={go} startPaste={startPaste} />;
}

const said = (words: ReactNode) => <div className="sf-page kf-said">{words}</div>;
/** The test once it is open; before that, and when it cannot be, the words about it. */
function Opened({ load: { phase, data, error, again }, startPaste }: { load: SheetLoad; startPaste?: string | null }) {
  const { user } = useAuth();
  if (phase === 'ready' && data) return <Ready data={data} userId={user?.id ?? null} startPaste={startPaste} />;
  if (phase === 'loading') return said(<p role="status">{sheetWords(false).bar.opening}</p>);
  if (phase === 'gone') {
    const gone = goneWords(null);
    return said(<p className="ex-note">{gone.title}. {gone.text} <Link className="sf-link" to="/exams">{TO_EXAMS}</Link></p>);
  }
  return said(<p className="ex-note" role="alert">{error ?? KEYS.loadFailed} <button type="button" className="sf-link" onClick={again}>{KEYS.retry}</button></p>);
}

/** /exams/c/:id/studio and /send: a test on one sheet (konstr/DESIGN.md). What it is made of: components/studio/frame/Frame.tsx. */
const TheTest = ({ id }: { id: Uuid }) => <Opened key={id} load={useSheetData(id)} />;

/** The quick test that was here before kept its text in the tab: one that was not sent yet goes on in the dialog. */
const QUICK_DRAFT = 'quick-test';
const quickText = () => readDraftValue(QUICK_DRAFT, (value): value is { text: string } => typeof (value as { text?: unknown } | null)?.text === 'string')?.text ?? '';

/** /tests/new: an empty sheet. It becomes a test with the first word, and the address with it; ?paste=1 begins with ready questions. */
function NewTest({ onMade }: { onMade: (id: Uuid) => void }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [text] = useState(() => (search.get('paste') === '1' ? quickText() : null));
  return <Opened load={useNewSheet((id) => { onMade(id); clearDraftValue(QUICK_DRAFT); navigate(studioPath(id), { replace: true }); })} startPaste={text} />;
}

function Sheet() {
  const { id } = useParams();
  // A test made here stays the same open sheet when the address becomes its own; a second /tests/new is another one.
  const [now, setNow] = useState({ id, made: null as Uuid | null, nth: 0 });
  if (now.id !== id) setNow({ id, made: id === undefined ? null : now.made, nth: now.nth + (id === undefined ? 1 : 0) });
  if (id === undefined || id === now.made) return <NewTest key={now.nth} onMade={(made) => setNow((was) => ({ ...was, made }))} />;
  return <TheTest id={id as Uuid} />;
}

export default function StudioPage() {
  const [search] = useSearchParams();
  const { id } = useParams();
  return id !== undefined && search.get('old') === '1' ? <Suspense fallback={null}><OldStudio /></Suspense> : <Sheet />;
}
