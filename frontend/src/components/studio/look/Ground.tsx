import { useEffect, useId, useState } from 'react';
import type { LookProps } from '../../../types/sheet';
import type { DocTheme } from '../../../types/testDoc';
import { typingKey } from '../../../lib/studio/history';
import type { SheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { Few } from './Few';
import { accentFill, firstColor, hexOf, toneOf } from './lookModel';
import { PictureSpot } from './PictureSpot';
import { Presets } from './Presets';

const GROUND = { kind: 'background' } as const;

export interface ThemeProps {
  theme: DocTheme;
  words: SheetWords;
  dark: boolean;
  set: (change: (theme: DocTheme) => DocTheme, key?: string | null) => void;
}

/** «Фон»: plain, soft, a colour of one's own or a picture. */
export function Ground({ data, pictures, theme, words, dark, set }: ThemeProps & Pick<LookProps, 'data' | 'pictures'>) {
  const { look } = words;
  const { background } = theme;
  const change = (next: DocTheme['background'], key: string | null = null) => set((now) => ({ ...now, background: next }), key);
  // «Картинка» before there is one: the pictures to choose from are shown, the page keeps its background until then.
  const [wanted, setWanted] = useState(false);
  useEffect(() => setWanted(false), [background]);
  const kind = wanted ? 'image' : background.kind;
  // Chosen again, «Цвет» comes back with the colour it had.
  const [last, setLast] = useState(background.kind === 'color' ? background.color : null);
  const colour = (color: string) => {
    setLast(color);
    change({ kind: 'color', color }, typingKey('theme', 'background'));
  };
  const picture = background.kind === 'image' ? background : null;
  return (
    <div className="kl-set">
      <Few
        name={look.ground}
        values={look.grounds}
        value={kind}
        onPick={(next) => {
          setWanted(next === 'image' && !picture);
          if (next === background.kind) return;
          if (next === 'plain') change({ kind: 'plain' });
          else if (next === 'soft') change({ kind: 'soft', tone: toneOf(theme) });
          else if (next === 'color') colour(last ?? firstColor(accentFill(theme), dark));
        }}
      />
      {kind === 'color' && background.kind === 'color' ? <GroundColour words={words} value={background.color} onPick={colour} /> : null}
      {kind === 'image' ? (
        <>
          <Presets use="background" label={STUDIO.presetsBackground} path={picture?.path ?? null} onPick={(blob) => pictures.take(GROUND, blob)} />
          <PictureSpot pictures={pictures} target={GROUND} path={picture?.path ?? null} words={words} empty={look.upload} onOff={() => change({ kind: 'plain' })} />
          {picture ? (
            <label className="kl-line">
              {look.dim}
              <input type="range" min={0} max={80} step={5} value={picture.dim} aria-valuetext={`${picture.dim} %`} onChange={(event) => change({ ...picture, dim: Number(event.target.value) }, typingKey('theme', 'dim'))} />
            </label>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The background's own colour: the browser's picker, and its code for a school that has one. */
function GroundColour({ words: { look }, value, onPick }: { words: SheetWords; value: string; onPick: (color: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const hex = typed === null ? value : hexOf(typed);
  const take = () => {
    setTyped(null);
    if (hex !== null && hex !== value) onPick(hex);
  };
  return (
    <div className="kl-line">
      <label htmlFor={id}>{look.groundColour}</label>
      <input
        className="kl-in kl-code"
        value={typed ?? value}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        aria-label={STUDIO.bgColorCode}
        aria-invalid={hex === null || undefined}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={take}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) take(); }}
      />
      <input id={id} className="kl-pick" type="color" value={value} onChange={(event) => onPick(event.target.value.toLowerCase())} />
    </div>
  );
}
