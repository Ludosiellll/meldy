import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ContainerData } from '../../lib/containers/hooks';
import { updateContainer } from '../../api/containers';
import { listQuizzes } from '../../api/quizzes';
import { usePhone } from '../../lib/usePhone';
import type { QuizListRow } from '../../types/quiz';
import PageHead, { type HeadAction } from './PageHead';
import { renamer, useExamActions } from './actions';
import { nb } from './copyImport';
import { TEST_HOME } from '../test/copyTest';
import { challengePath, duelPath, keyCounts, liveGameOpen, liveGamePath, liveGameWhy } from '../test/gameEntry';
import ChallengeList from '../challenge/ChallengeList';
import { studioPath, TESTS_PATH } from '../quick/paths';
import { sendWords, TESTS } from '../send/copySend';
import { LinkRows } from '../send/LinkRows';
import { newLinkPath, sendPath } from '../send/paths';
import TipCard from '../tips/TipCard';
import { TIPS } from '../tips/tips';
import { useFirstUseTip } from '../tips/useFirstUseTip';
import './testHome.css';

/**
 * The test's own page for its author, /exams/c/:id (konstr/DESIGN.md §2, decision 13): the name, «Тест · 6 вопросов ·
 * 3 ссылки», the ways to the questions, to the sending and to the game; every link of the test; and under «Что ещё
 * можно» what is needed less often, each with a line of what it is. A member of a test studies it on the exam's page
 * (ContainerPage).
 */
export default function TestHome({ containerId, data, reload }: { containerId: string; data: ContainerData; reload: () => void }) {
  const { summary } = data;
  const phone = usePhone();
  const ids = useId();
  const { actions, dialogs } = useExamActions({ summary, planInput: data.planInput ?? null, reload, test: true });

  const [rows, setRows] = useState<QuizListRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    listQuizzes(containerId).then(
      (list) => setRows(list),
      () => setFailed(true),
    );
  }, [containerId]);
  useEffect(() => {
    load();
  }, [load]);

  const words = sendWords(false);
  const { page } = words;
  const counts = keyCounts(summary.subjects);
  const whyId = `${ids}-why`;
  const headingId = `${ids}-links`;
  const why = liveGameWhy(counts);
  const playing = liveGameOpen();
  const gameRef = useRef<HTMLAnchorElement | null>(null);
  // The first time a test can be played (its links read, the page settled), a card with the guide's clip of the game
  // points at the button (tips.ts «game»), on that one visit only.
  const gameTip = useFirstUseTip('game', { enabled: playing && !why && rows !== null, visits: 1 });
  const gamePath = liveGamePath(containerId);
  const lead = (
    <>
      <Link className="sh-ink" to={studioPath(containerId)}>{page.edit}</Link>
      <Link className="sh-line" to={rows?.length ? newLinkPath(containerId) : sendPath(containerId)}>{rows?.length ? words.another : words.title}</Link>
      {!playing ? null : why ? <button type="button" className="sh-line" disabled aria-describedby={whyId}>{words.ways.game}</button> : (
        <>
          <Link ref={gameRef} className="sh-line" to={gamePath} onClick={gameTip.done}>{words.ways.game}</Link>
          {/* Right after the button, so Tab goes from it to its tip; the card lies over the page. */}
          {gameTip.show ? <TipCard tip={TIPS.game} anchor={gameRef} to={gamePath} onAction={gameTip.done} onDismiss={gameTip.dismiss} /> : null}
        </>
      )}
    </>
  );

  // The page's words over the actions of actions.tsx: what waits in «Вопросы и ключи» is said in its own name there.
  const of = (key: string) => actions.find((action) => action.key === key);
  const way = (key: string, title: HeadAction['label'], note: string, action: Pick<HeadAction, 'to' | 'onSelect' | 'haspopup'> | undefined) => {
    if (!action) return null;
    const said = <><b>{title}</b><small>{note}</small></>;
    return (
      <li key={key} data-way={key}>
        {action.to ? <Link to={action.to}>{said}</Link> : <button type="button" aria-haspopup={action.haspopup} onClick={action.onSelect}>{said}</button>}
      </li>
    );
  };

  return (
    // «?» here opens the guide on «Игра в классе» (the address /exams/c/:id is an exam's as well): the page's own news,
    // its game; «Тесты» is a step back in the guide.
    <div className="sf-page ct-page th-page" data-view="test" data-guide-chapter="game">
      <PageHead
        title={summary.title}
        meta={TEST_HOME.meta(counts.total, rows ? rows.length : null)}
        crumb={{ to: TESTS_PATH, label: TESTS.title }}
        actions={[]}
        menuLabel={TEST_HOME.menuLabel}
        phone={phone}
        pills={0}
        lead={lead}
        onRename={renamer((title) => updateContainer(containerId, { title }), reload)}
      />
      {why && playing ? <p id={whyId} className="th-why">{nb(why)}</p> : null}
      <section className="th-card" aria-labelledby={headingId}>
        <h2 id={headingId}>{page.links}</h2>
        {failed ? (
          <p role="alert">{words.failed} <button type="button" className="sh-link" onClick={load}>{words.again}</button></p>
        ) : rows === null ? (
          <p role="status">{words.loading}</p>
        ) : rows.length === 0 ? (
          <p>{page.noLinks}</p>
        ) : (
          <LinkRows testId={containerId} rows={rows} label={page.links} />
        )}
      </section>
      {/* This test's challenges by a link, when it has any: their state and leader, each to its results. */}
      {playing ? <ChallengeList container={containerId} className="th-challenges" /> : null}
      <section className="th-card" aria-labelledby={`${ids}-more`}>
        <h2 id={`${ids}-more`}>{page.more}</h2>
        <ul className="th-ways">
          {way('keys', of('keys')?.label ?? page.keys, page.keysNote, of('keys'))}
          {way('invite', page.group, page.groupNote, of('invite'))}
          {playing && !why ? way('challenge', page.contest, page.contestNote, { to: challengePath(containerId) }) : null}
          {playing && !why ? way('duel', page.duel, page.duelNote, { to: duelPath(containerId) }) : null}
          {way('settings', page.settings, page.settingsNote, of('settings'))}
          {way('delete', page.remove, page.removeNote, of('delete'))}
        </ul>
      </section>
      {dialogs}
    </div>
  );
}
