import type { ReactNode } from 'react';
import { Sheet } from '../../containers/ui';
import '../../containers/containers.css';
import '../kit/kit.css';
import './frame.css';

/** A dialog of the constructor: the app's own sheet (a panel at the bottom of a phone), as wide as its text, its buttons in one line. */
export function Dialog({ title, foot, onClose, children }: { title: string; foot?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet title={title} onClose={onClose} className="kf-dlg" actions={foot ? <div className="kf-foot">{foot}</div> : undefined}>
      {children}
    </Sheet>
  );
}
