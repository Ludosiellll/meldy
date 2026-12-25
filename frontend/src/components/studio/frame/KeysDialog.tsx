import { sheetWords } from '../copySheet';
import { Dialog } from './Dialog';

/** «Горячие клавиши»: what the keyboard does on the sheet. */
export function KeysDialog({ exam, onClose }: { exam: boolean; onClose: () => void }) {
  const { keys } = sheetWords(exam);
  return (
    <Dialog title={keys.title} onClose={onClose}>
      <dl className="kf-keys">
        {keys.list.map(([does, key]) => <div key={does}><dt>{does}</dt><dd><kbd>{key}</kbd></dd></div>)}
      </dl>
    </Dialog>
  );
}
