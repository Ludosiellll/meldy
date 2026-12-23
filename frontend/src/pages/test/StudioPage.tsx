import { lazy, Suspense, useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TO_EXAMS } from '../../components/containers/copy';
import { sheetWords } from '../../components/studio/copySheet';
import { Frame } from '../../components/studio/frame/Frame';
import { createPlace } from '../../components/studio/frame/place';
import { useSheet } from '../../components/studio/kit/useSheet';
import { usePictures } from '../../components/studio/look/usePictures';
import { useSheetData } from '../../components/studio/useSheetData';
import { goneWords } from '../../components/test/copyTest';
import { KEYS } from '../../components/containers/copyImport';
import { useAuth } from '../../hooks/useAuth';
import { rememberContainerTitle } from '../../lib/containers/titleCache';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import type { Place, PlaceState, SheetData } from '../../types/sheet';
import type { Uuid } from '../../types/container';
import '../../components/exams/exams.css';

/** The constructor as it was before the sheet: kept for a while under ?old=1, with no link to it. */
const OldStudio = lazy(() => import('./OldStudio'));

/** Where each test was left in this tab: the way back from the sending, or from the lists, finds the same question. */
const left = new Map<Uuid, PlaceState>();

/** The place the address asks for (?view=list and ?view=text of the old links, ?block=), else the one the test was left at. */
function openPlace(data: SheetData, search: URLSearchParams): Place {
  const { doc, testId } = data.get();
  const has = (id: string | null | undefined): id is string => doc.blocks.some((block) => block.id === id);
  const view = search.get('view');
  const block = search.get('block');
  const was = left.get(testId);
  const place = createPlace(data, view === 'list' ? { contents: true } : view === 'text' ? { tab: 'text' } : view || block || !was ? {} : { page: was.page, contents: was.contents, scroll: was.scroll, at: has(was.at) ? was.at : null });
  const open = has(block) ? block : !view && !block && has(was?.open) ? was.open : null;
  if (open) place.goTo(open);
  return place;
}

function Ready({ data, userId }: { data: SheetData; userId: string | null }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const pictures = usePictures(data);
  // The address is read once: from then on the person goes where they go.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const place = useMemo(() => openPlace(data, search), [data]);
  const title = useSheet(data, (now) => now.doc.title.trim());
  const exam = useSheet(data, (now) => now.exam);
  const { testId } = data.get();
  useDocumentTitle(title || sheetWords(exam).bar.untitled);
  useEffect(() => { if (title) rememberContainerTitle(testId, title); }, [testId, title]);
  useEffect(() => () => { left.set(testId, place.get()); }, [testId, place]);
  const go = useCallback((to: string) => navigate(to), [navigate]);
  return <Frame data={data} place={place} pictures={pictures} userId={userId} go={go} />;
}

/** /exams/c/:id/studio: a test on one sheet (konstr/DESIGN.md). What it is made of: components/studio/frame/Frame.tsx. */
function NewStudio() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { phase, data, error, again } = useSheetData(id as Uuid);
  const { bar } = sheetWords(false);
  if (phase === 'ready' && data) return <Ready key={id} data={data} userId={user?.id ?? null} />;
  const said = (words: ReactNode) => <div className="sf-page kf-said">{words}</div>;
  if (phase === 'loading') return said(<p role="status">{bar.opening}</p>);
  if (phase === 'gone') {
    const gone = goneWords(null);
    return said(<p className="ex-note">{gone.title}. {gone.text} <Link className="sf-link" to="/exams">{TO_EXAMS}</Link></p>);
  }
  return said(<p className="ex-note" role="alert">{error ?? KEYS.loadFailed} <button type="button" className="sf-link" onClick={again}>{KEYS.retry}</button></p>);
}

export default function StudioPage() {
  const [search] = useSearchParams();
  return search.get('old') === '1' ? <Suspense fallback={null}><OldStudio /></Suspense> : <NewStudio />;
}
