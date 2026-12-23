import { memo, useEffect, useState } from 'react';
import { listLectures, type LectureTitle } from '../../../api/materials';
import { useAuth } from '../../../contexts/AuthContext';
import { LIMITS } from '../../containers/keys/editorModel';
import { useRoom } from './room';

/** The words of the editor's own list of lectures (keys/KindFields.tsx), kept the same here. */
const LECTURES = {
  label: 'Лекции для проверки',
  none: 'У вас пока нет лекций. Ответы проверите сами.',
  loading: 'Загружаем лекции…',
  failed: 'Не удалось загрузить лекции.',
  untitled: 'Лекция без названия',
};

/** Who checks a long answer: its author, or Meldy by the lectures chosen here. No lecture chosen is still the author. */
export const Essay = memo(function Essay({ id, chosen }: { id: string; chosen: readonly string[] }) {
  const { data, words: { question: q } } = useRoom();
  const [asked, setAsked] = useState(false);
  const meldy = asked || chosen.length > 0;
  const take = (ids: string[]) => data.edit(id, (draft) => ({ ...draft, materialIds: ids }));
  return (
    <>
      <div className="kw-answer">
        <span className="kw-quiet">{q.checks}</span>
        <div className="sh-few" role="group" aria-label={q.checks}>
          <button type="button" aria-pressed={!meldy} onClick={() => { setAsked(false); if (chosen.length) take([]); }}>{q.checksMe}</button>
          <button type="button" aria-pressed={meldy} onClick={() => setAsked(true)}>{q.checksMeldy}</button>
        </div>
      </div>
      {meldy ? <Lectures chosen={chosen} onTake={take} /> : null}
    </>
  );
});

function Lectures({ chosen, onTake }: { chosen: readonly string[]; onTake: (ids: string[]) => void }) {
  const { words: { question: q } } = useRoom();
  const { user } = useAuth();
  const [lectures, setLectures] = useState<LectureTitle[] | 'loading' | 'failed'>('loading');
  useEffect(() => {
    if (!user?.id) return undefined;
    let live = true;
    listLectures(user.id).then((rows) => live && setLectures(rows), () => live && setLectures('failed'));
    return () => { live = false; };
  }, [user?.id]);
  if (lectures === 'loading' || lectures === 'failed') return <p className="kw-note-l" role={lectures === 'failed' ? 'alert' : 'status'}>{LECTURES[lectures]}</p>;
  if (!lectures.length) return <p className="kw-note-l">{LECTURES.none}</p>;
  return (
    <div className="kw-lectures">
      <ul aria-label={LECTURES.label}>
        {lectures.map((lecture) => {
          const on = chosen.includes(lecture.id);
          return (
            <li key={lecture.id}>
              <label className="kw-check">
                <input type="checkbox" checked={on} disabled={!on && chosen.length >= LIMITS.materials} onChange={() => onTake(on ? chosen.filter((one) => one !== lecture.id) : [...chosen, lecture.id])} />
                <span>{lecture.title.trim() || LECTURES.untitled}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="kw-note-l">{q.checksCost}</p>
    </div>
  );
}
