import { useState } from 'react';
import { copyText } from '../../lib/clipboard';
import { nb } from '../containers/copyImport';

/**
 * The earlier view (`?old=1`) cannot open the questions left unfinished in the new constructor: they are no rows yet.
 * One line says how many there are; it opens to their words, to read and to copy. They stay where they are.
 */
export default function Unfinished({ words }: { words: readonly string[] }) {
  const [copied, setCopied] = useState(false);
  if (!words.length) return null;
  const text = words.join('\n\n');
  return (
    <details className="st-line" style={{ maxHeight: '40vh', overflow: 'auto' }}>
      <summary style={{ cursor: 'pointer' }}>{nb(`Недописанное из нового вида: ${words.length}`)}</summary>
      <p style={{ margin: '10px 0', whiteSpace: 'pre-wrap', userSelect: 'text' }}>{text}</p>
      <button type="button" className="sf-link" onClick={() => void copyText(text).then(setCopied)}>
        {copied ? 'Скопировано' : 'Скопировать'}
      </button>
    </details>
  );
}
