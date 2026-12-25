import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Uuid } from '../../types/container';
import type { SheetData } from '../../types/sheet';
import { kindSkip } from '../live/host/source';
import { useSheet } from '../studio/kit/useSheet';
import { liveGamePath } from '../test/gameEntry';
import type { SendWords } from './copySend';
import { Row } from './Row';

const SECONDS = [10, 20, 30] as const;

/** «Игра в классе»: how it goes, how long a question stands, how many of them can be played; the rest its own page asks. */
export function Game({ data, testId, words }: { data: SheetData; testId: Uuid; words: SendWords }) {
  const doc = useSheet(data, (now) => now.doc);
  const questions = useSheet(data, (now) => now.questions);
  const [seconds, setSeconds] = useState<number>(20);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => data.seen().items, [data, doc, questions]);
  const fit = items.filter((item) => kindSkip(item, true) === null).length;
  const { game } = words;
  return (
    <>
      <p>{game.how}</p>
      <div className="sn-rows">
        <Row id="seconds" label={game.time} value={seconds} choices={SECONDS.map((n) => ({ value: n as number, words: game.seconds(n) }))} onChange={setSeconds} />
      </div>
      <p className="sn-note">{fit ? `${game.fit(fit)}${fit < items.length ? ` ${game.unfit}` : ''}` : game.none}</p>
      {fit ? <Link className="sh-blue" data-game-start="" to={`${liveGamePath(testId)}&time=${seconds}`}>{game.start}</Link> : null}
    </>
  );
}
