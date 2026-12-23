import { useEffect, useRef, useState } from 'react';
import { fetchTestPeople } from '../../../api/itemRule';
import type { TestItem } from '../../../types/container';
import { putBack } from '../../../lib/studio/changeRule';
import { sheetDraft } from '../../../lib/studio/sheetModel';
import { errorText } from '../copyImport';
import { followLines, linesOf, matchLines, withoutClosed, type LineId } from './changeSteps';
import { backWords, holdWords, thereWords } from './copyRule';
import { draftOf, patchOf, type Draft } from './editorModel';
import QuestionEditor, { type EditorHandle } from './QuestionEditor';
import RuleBox, { ChangedBox } from './RuleBox';
import { agreedTo, changeKey, overTheirs, recounted, saveDraft, type Agreed, type Editing, type Hold, type Saved } from './sendChange';

/**
 * The editor of a saved question under the server's rule («Вопросы и ключи»): it follows each line of the question while
 * it is edited, saves in calls that cannot be misread (changeSteps.ts), and asks where pupils have met the question.
 * What cannot be done is put back in the fields, the corrected words stay, and the box says why.
 */
interface Props {
  containerId: string;
  item: TestItem;
  context: string;
  /** «участник» and «экзамен», not «ученик» and «тест». */
  exam: boolean;
  /** The row as the server has it now; `saved` is absent when another tab saved it. */
  onRow: (row: TestItem, saved: Saved | null) => void;
  /** Everything is saved. */
  onSaved: (end: { revChanged: boolean; recounted: boolean }) => void;
  /** Nothing was changed, or the other tab's version was taken. */
  onClose: () => void;
  /** «Сделать копию»: a new question of these words. */
  onCopy: (draft: Draft) => Promise<void>;
}

interface Waits {
  hold: Hold;
  /** The author's version, before what is not possible was put back: the copy is made of it. */
  mine: Draft;
  agreed: Agreed;
  revChanged: boolean;
  /** The words of the options that came back. */
  back: string[];
}

export default function RuleEditor({ containerId, item, context, exam, onRow, onSaved, onClose, onCopy }: Props) {
  const editor = useRef<EditorHandle>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waits, setWaits] = useState<Waits | null>(null);

  const lastLine = useRef(item.options.length);
  const fresh = useRef((): LineId => (lastLine.current += 1)).current;
  /** The draft with its lines, and the row they were last matched with. */
  const now = useRef<Editing | null>(null);
  useEffect(() => {
    const draft = editor.current?.draft() ?? draftOf(item);
    const row = draftOf(item);
    now.current = { row: item, rowLines: linesOf(row), draft, lines: matchLines(row, linesOf(row), draft, fresh) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the question as the editor opened it
  }, []);
  const putting = useRef(false);
  const follow = (draft: Draft) => {
    if (!now.current || putting.current) return;
    now.current = { ...now.current, draft, lines: followLines(now.current.draft, now.current.lines, draft, fresh) };
    // The answer would be about another draft: «Сохранить» asks again.
    setWaits(null);
  };
  const put = (next: Editing) => {
    putting.current = true;
    editor.current?.put(next.draft);
    putting.current = false;
    now.current = next;
  };

  const save = async (agreed: Agreed = new Map(), restarted = false) => {
    const start = now.current;
    if (!start || busy) return;
    setBusy(true);
    setError(null);
    let revChanged = restarted;
    const heard = (next: Editing, saved: Saved | null) => {
      revChanged = revChanged || Boolean(saved?.rev_changed);
      put(next);
      onRow(next.row, saved);
    };
    try {
      const sent = await saveDraft(start, agreed, fresh, heard);
      const hold = sent.hold === 'people' ? await sendAtOnce(sent.now, agreed, heard) : sent.hold;
      if (!hold) {
        onSaved({ revChanged, recounted: recounted(agreed) });
        return;
      }
      const mine = sent.now.draft;
      let back: string[] = [];
      if (hold.status === 'closed') {
        const left = withoutClosed(sent.now.row, sent.now.rowLines, mine, sent.now.lines, hold.what, hold.chosen);
        put({ ...sent.now, ...left });
        back = left.lines.flatMap((line, at) => (sent.now.lines.includes(line) ? [] : [left.draft.options[at].text.trim()])).filter(Boolean);
      }
      setWaits({ hold, mine, agreed, revChanged, back });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  /** No order of calls does it (changeSteps.ts): possible in one while the question has met nobody. */
  const sendAtOnce = async (at: Editing, agreed: Agreed, heard: (next: Editing, saved: Saved | null) => void): Promise<Hold | null> => {
    const people = (await fetchTestPeople(containerId)).items.find((one) => one.item_id === at.row.id);
    if (people && people.answered + people.writing > 0) return { status: 'closed', what: 'count', chosen: 0, ...people };
    const { row, saved, hold } = await changeKey(at.row, patchOf(at.row, at.draft) ?? {}, agreed);
    if (saved) heard({ ...at, row, rowLines: at.lines }, saved);
    return hold;
  };

  const undo = (what: 'key' | 'partial' | 'members') => {
    const at = now.current;
    if (!at) return;
    const draft = putBack(at.draft, sheetDraft(at.row), what);
    // The lines either stay the author's own or come from the row whole.
    const own = draft.options.every((option) => at.draft.options.includes(option));
    put({ ...at, draft, lines: own ? followLines(at.draft, at.lines, draft, fresh) : at.rowLines });
    setWaits(null);
  };

  let box = null;
  if (waits) {
    const { hold, mine, agreed, revChanged, back } = waits;
    if (hold.status === 'changed') {
      box = (
        <ChangedBox
          there={thereWords(hold.row)}
          busy={busy}
          onMine={() => {
            if (!now.current) return;
            const next = overTheirs(now.current, hold.row, fresh);
            put(next);
            onRow(next.row, null);
            void save(agreed, revChanged);
          }}
          onTheirs={() => {
            onRow(hold.row, null);
            onClose();
          }}
        />
      );
    } else if (hold.status === 'ask') {
      box = <RuleBox words={holdWords(hold, item, exam)} busy={busy} onYes={() => void save(agreedTo(agreed, hold), revChanged)} onNo={() => undo(hold.what)} />;
    } else {
      const copy = async () => {
        setBusy(true);
        setError(null);
        try {
          await onCopy(mine);
        } catch (failure) {
          setError(errorText(failure));
          setBusy(false);
        }
      };
      box = <RuleBox words={holdWords(hold, item, exam)} note={back.length ? backWords(back) : undefined} busy={busy} onNo={() => setWaits(null)} onCopy={() => void copy()} />;
    }
  }

  return (
    <QuestionEditor
      handle={editor}
      containerId={containerId}
      item={item}
      context={context}
      group={false}
      busy={busy}
      error={error}
      points
      onDraft={follow}
      waits={box}
      onSave={() => void save()}
      onCancel={onClose}
    />
  );
}
