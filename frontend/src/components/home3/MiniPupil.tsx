/** The pupil's phone beside the sheet: the questions that are ready, answered for real, and the result by points. */
import { useState } from 'react';
import { GRAPH_URL, PAPER_URL } from './art';
import { ofPoints, questionsWord, resultOf, shownOptions, type MiniAnswer, type MiniQuestion } from './miniModel';

const NBSP = '\u00a0';

export function MiniPupil({ title, ready, waiting, paper }: { title: string; ready: MiniQuestion[]; /** The numbers of the questions that are not ready. */ waiting: number[]; paper: boolean }) {
  const [answers, setAnswers] = useState<Record<number, MiniAnswer>>({});
  // The result is of the test as it was: a question written after it opens the test again.
  const [finished, setFinished] = useState<string | null>(null);
  const now = JSON.stringify(ready);
  const answer = (id: number, value: MiniAnswer) => setAnswers((all) => ({ ...all, [id]: value }));
  const result = resultOf(ready, answers);
  return (
    <div className="ms-phone">
      <div className="ms-phone-in">
        {paper ? <span className="ms-bg"><img src={PAPER_URL} alt="" /></span> : null}
        <div className="ms-t-page">
          {finished === now ? (
            <div className="ms-t-card ms-t-result" role="status">
              <p className="ms-t-meta">{title}</p>
              <p className="ms-t-score">{result.right} из{NBSP}{ready.length}</p>
              <p className="ms-t-meta">{ofPoints(result.got, result.max)}, это {result.percent}{NBSP}%</p>
              <p className="ms-t-band">{result.title}</p>
              <button type="button" className="ms-t-go" onClick={() => { setAnswers({}); setFinished(null); }}>Пройти ещё раз</button>
            </div>
          ) : (
            <>
              <div className="ms-t-card ms-t-cover">
                <img src={GRAPH_URL} alt="" />
                <p>{title}</p>
                <small>{questionsWord(ready.length)}</small>
              </div>
              {ready.map((one) => (
                <fieldset key={one.id} className="ms-t-card ms-t-q">
                  <legend>{one.stem.trim()}</legend>
                  {one.kind === 'word' ? (
                    <input className="ms-t-in" type="text" maxLength={80} autoComplete="off" aria-label="Ваш ответ" placeholder="Ваш ответ" value={String(answers[one.id] ?? '')} onChange={(event) => answer(one.id, event.target.value)} />
                  ) : shownOptions(one).map(({ at, text }) => (
                    <label key={at} className="ms-t-opt" data-on={answers[one.id] === at ? '' : undefined}>
                      <input type="radio" name={`ms-q${one.id}`} checked={answers[one.id] === at} onChange={() => answer(one.id, at)} />
                      <i aria-hidden="true" />
                      {text}
                    </label>
                  ))}
                </fieldset>
              ))}
              {waiting.length ? <p className="ms-t-wait">Вопрос{NBSP}{waiting[0]} появится здесь, когда вы его допишете и отметите верный ответ.</p> : null}
              {ready.length ? <button type="button" className="ms-t-go" onClick={() => setFinished(now)}>Завершить</button> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
