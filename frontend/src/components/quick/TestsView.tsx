import { useCallback, useEffect, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { containerErrorText, deleteContainer, fetchUnfinished } from '../../api/containers';
import { listQuizzes } from '../../api/quizzes';
import { useConfirm } from '../../contexts/ConfirmContext';
import { forgetBank } from '../../lib/containers/bankCache';
import { track } from '../../lib/telemetry';
import { usePhone } from '../../lib/usePhone';
import type { OverviewContainer } from '../../types/container';
import type { QuizListRow } from '../../types/quiz';
import { MEMBERS_FIRST_OK, MEMBERS_WHO } from '../containers/copy';
import { SETTINGS } from '../containers/copyImport';
import { sendWords, TESTS } from '../send/copySend';
import { LinkRows } from '../send/LinkRows';
import { newLinkPath, sendPath } from '../send/paths';
import { UiIcon } from '../studio/icons';
import { Menu, type MenuItem } from '../studio/kit/Menu';
import { REMOVE_TEST } from '../test/copyTest';
import { keyCounts, liveGameOpen, liveGamePath, liveGameWhy } from '../test/gameEntry';
import { TESTS_VIEW } from './copyQuick';
import { NEW_TEST_PATH, studioPath } from './paths';
import './tests.css';

/** The links a card shows; the rest are on the test's page. */
export const CARD_LINKS = 2;

type Links = QuizListRow[] | 'failed';

/** The one way to begin a test: an empty sheet. */
export function NewTestButton() {
  return <Link className="sh-blue tv-new" to={NEW_TEST_PATH}><UiIcon name="plus" />{TESTS.add}</Link>;
}

function TestCard({ test, links, unfinished, onRetry, onMenu }: { test: OverviewContainer; links: Links | undefined; unfinished: number; onRetry: () => void; onMenu: (anchor: HTMLElement) => void }) {
  const page = `/exams/c/${encodeURIComponent(test.id)}`;
  const rows = Array.isArray(links) ? links : null;
  const words = sendWords(false);
  const more = rows ? rows.length - CARD_LINKS : 0;
  return (
    <li className="tv-card">
      <div className="tv-card-h">
        <div className="tv-card-w">
          <h2><Link to={page}>{test.title}</Link></h2>
          <p>
            <span>{[test.items > 0 ? TESTS.questions(test.items) : TESTS_VIEW.noQuestions, rows?.length === 0 ? TESTS.notSent : null].filter(Boolean).join(' · ')}</span>
            {unfinished > 0 ? <span className="tv-bad">{TESTS.unfinished(unfinished)}</span> : null}
          </p>
        </div>
        <div className="tv-card-b">
          <Link className="sh-words" to={studioPath(test.id)} aria-label={`${TESTS.edit}: ${test.title}`}>{TESTS.edit}</Link>
          {/* Its words are known once the links are read; it holds its place until then. */}
          <Link className="sh-line" data-wait={links === undefined || undefined} to={rows?.length ? newLinkPath(test.id) : sendPath(test.id)}>{rows?.length ? words.another : words.title}</Link>
          <button type="button" className="sh-icon" aria-label={TESTS_VIEW.moreOf(test.title)} title={TESTS_VIEW.more} aria-haspopup="menu" onClick={(event) => onMenu(event.currentTarget)}><MoreHorizontal aria-hidden="true" strokeWidth={1.75} /></button>
        </div>
      </div>
      {links === 'failed' ? <p className="tv-note" role="alert">{words.failed} <button type="button" className="sh-link" onClick={onRetry}>{words.again}</button></p> : null}
      {rows?.length ? <LinkRows testId={test.id} rows={rows.slice(0, CARD_LINKS)} label={words.page.links} after={more > 0 ? <Link className="sh-words tv-rest" to={page}>{TESTS.moreLinks(more)}</Link> : null} /> : null}
    </li>
  );
}

/**
 * «Тесты» on «Экзамены»: the author's tests as cards (konstr/DESIGN.md §2, decision 12). A card says how many questions
 * there are and how many wait to be finished, leads to them and to the sending, and has the two latest links; the game,
 * the test's page and the delete are in its «⋯».
 */
export default function TestsView({ tests, onRemoved }: { tests: OverviewContainer[]; onRemoved: (id: string) => void }) {
  const navigate = useNavigate();
  const { confirm, alert } = useConfirm();
  const phone = usePhone();
  const [links, setLinks] = useState<Record<string, Links>>({});
  const [menu, setMenu] = useState<{ test: OverviewContainer; anchor: HTMLElement } | null>(null);
  const [said, setSaid] = useState('');
  const ids = tests.map((test) => test.id).join(',');
  const keyless = tests.filter((test) => test.subjects.some((subject) => subject.no_key > 0)).map((test) => test.id).join(',');
  const [unfinished, setUnfinished] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    // Without the answer the cards say nothing of it: the sheet itself does.
    if (keyless) fetchUnfinished(keyless.split(',')).then(setUnfinished, () => undefined);
  }, [keyless]);
  const load = useCallback((id: string) => {
    listQuizzes(id).then(
      (rows) => setLinks((current) => ({ ...current, [id]: rows })),
      () => setLinks((current) => ({ ...current, [id]: 'failed' })),
    );
  }, []);
  useEffect(() => {
    if (!ids) return;
    for (const id of ids.split(',')) load(id);
  }, [ids, load]);

  const remove = async (test: OverviewContainer) => {
    setSaid('');
    const ok = await confirm({ title: TESTS.removeAsk(test.title), message: TESTS.removeText, confirmText: REMOVE_TEST.title, cancelText: SETTINGS.removeNo, type: 'danger' });
    if (!ok) return;
    try {
      await deleteContainer(test.id);
    } catch (error) {
      // People study it as a group: they are removed first, on the page of its settings.
      if ((error as { code?: unknown } | null)?.code === 'MC009') await alert({ title: REMOVE_TEST.title, message: TESTS_VIEW.membersFirst, confirmText: MEMBERS_FIRST_OK, secondaryText: MEMBERS_WHO, onSecondary: () => navigate(`/exams/c/${test.id}/settings?who=1#group`) });
      else await alert({ title: REMOVE_TEST.title, message: containerErrorText(error), confirmText: MEMBERS_FIRST_OK });
      return;
    }
    // The device's copy of the questions goes when the next overview no longer lists the test, if not now.
    await forgetBank(test.id).catch(() => undefined);
    track('container.deleted', { subjects: test.subjects.length, from: 'list' });
    onRemoved(test.id);
    setSaid(TESTS.removed(false));
  };
  const items = (test: OverviewContainer): MenuItem[][] => {
    const why = liveGameWhy(keyCounts(test.subjects));
    return [
      [
        ...(liveGameOpen() ? [{ key: 'game', words: TESTS.game, off: why !== null, ...(why ? { note: why } : {}), act: () => navigate(liveGamePath(test.id)) }] : []),
        { key: 'page', words: TESTS_VIEW.page, note: TESTS_VIEW.pageNote, act: () => navigate(`/exams/c/${test.id}`) },
      ],
      [{ key: 'remove', words: REMOVE_TEST.title, act: () => void remove(test) }],
    ];
  };

  return (
    <section className="tv" data-guide-chapter="tests" aria-label={TESTS_VIEW.title}>
      <p className={said ? 'tv-said' : 'tv-quiet'} role="status">{said}</p>
      {tests.length === 0 ? (
        <p className="tv-empty">{TESTS_VIEW.empty}</p>
      ) : (
        <ul className="tv-list" aria-label={TESTS_VIEW.listLabel}>
          {tests.map((test) => (
            <TestCard key={test.id} test={test} links={links[test.id]} unfinished={unfinished.get(test.id) ?? 0} onRetry={() => load(test.id)} onMenu={(anchor) => setMenu({ test, anchor })} />
          ))}
        </ul>
      )}
      {menu ? <Menu anchor={menu.anchor} title={menu.test.title} phone={phone} parts={items(menu.test)} onClose={() => setMenu(null)} /> : null}
    </section>
  );
}

/** «Экзамены 3 | Тесты 2»: which list the page shows. */
export function ViewSwitch({
  view,
  exams,
  tests,
  onChange,
}: {
  view: 'exams' | 'tests';
  /** null — not read yet. */
  exams: number | null;
  tests: number;
  onChange: (view: 'exams' | 'tests') => void;
}) {
  return (
    <div className="tv-switch" role="group" aria-label={TESTS_VIEW.switchLabel}>
      {(['exams', 'tests'] as const).map((name) => (
        <button key={name} type="button" className="tv-switch-b" aria-pressed={view === name} onClick={() => onChange(name)}>
          {name === 'exams' ? TESTS_VIEW.exams : TESTS_VIEW.tests}{' '}
          {name === 'tests' || exams !== null ? <span className="tv-switch-n">{name === 'exams' ? exams : tests}</span> : null}
        </button>
      ))}
    </div>
  );
}
