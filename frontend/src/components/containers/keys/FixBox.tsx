import type { TestItem } from '../../../types/container';
import type { ItemKeyPatch } from '../../../api/containers';
import { holdWords, RECOUNTED, thereWords } from './copyRule';
import RuleBox, { ChangedBox } from './RuleBox';
import { agreedTo, keyIn, recounted, type Agreed, type Hold } from './sendChange';

/** A right answer that waits for its author. */
export interface KeyWait {
  hold: Hold;
  patch: ItemKeyPatch;
  agreed: Agreed;
}

/**
 * What waits in «Ключ неверный?» (RoomParts.KeyFix). A file of its own: its sentences come with the constructor's words,
 * which nobody else on the study page needs, so it is fetched when the panel opens.
 */
export default function FixBox({
  item,
  wait: { hold, patch, agreed },
  exam,
  busy,
  onSave,
  onBack,
  onTheirs,
}: {
  item: TestItem;
  wait: KeyWait;
  exam: boolean;
  busy: boolean;
  /** Send it again: with the author's yes, or over another tab's row. `also`: what to add once it is saved. */
  onSave: (patch: ItemKeyPatch, agreed: Agreed, from: TestItem, also?: string) => void;
  onBack: () => void;
  onTheirs: (row: TestItem) => void;
}) {
  if (hold.status === 'changed') {
    const mine = keyIn(item, hold.row, patch);
    return <ChangedBox there={thereWords(hold.row)} busy={busy} onMine={mine ? () => onSave(mine, agreed, hold.row) : undefined} onTheirs={() => onTheirs(hold.row)} />;
  }
  const yes = () => {
    const next = agreedTo(agreed, hold);
    onSave(patch, next, item, recounted(next) ? RECOUNTED : undefined);
  };
  return <RuleBox words={holdWords(hold, item, exam)} busy={busy} onYes={yes} onNo={onBack} />;
}
