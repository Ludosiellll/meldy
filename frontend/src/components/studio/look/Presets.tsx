import { useEffect, useState } from 'react';
import { presetBlob, presetDataUrl, PRESETS, type PresetId, type PresetUse } from '../presets';

/** Drawn once: a colour dragged through the picker draws this part many times. */
const thumbs = new Map<string, string>();
function thumb(id: PresetId, use: PresetUse): string {
  const key = `${use}:${id}`;
  if (!thumbs.has(key)) thumbs.set(key, presetDataUrl(id, 160, use === 'cover' ? 64 : 100));
  return thumbs.get(key)!;
}

/** The ready pictures. A stored picture is only a hash of its bytes, so the mark stands on the one pressed here. */
export function Presets({ use, label, path, onPick }: { use: PresetUse; label: string; path: string | null; onPick: (picture: Blob) => void }) {
  const [asked, setAsked] = useState<{ id: PresetId; path: string | null } | null>(null);
  const [came, setCame] = useState<{ id: PresetId; path: string } | null>(null);
  useEffect(() => {
    if (!asked || !path || path === asked.path) return;
    setCame({ id: asked.id, path });
    setAsked(null);
  }, [asked, path]);
  return (
    <div className="kl-presets" data-use={use} role="group" aria-label={label}>
      {PRESETS.map(({ id, title }) => (
        <button
          key={id}
          type="button"
          aria-label={title}
          title={title}
          aria-pressed={came?.id === id && came.path === path}
          onClick={() => {
            setAsked({ id, path });
            void presetBlob(id, use).then(onPick, () => setAsked(null));
          }}
        >
          <img src={thumb(id, use)} alt="" loading="lazy" />
        </button>
      ))}
    </div>
  );
}
