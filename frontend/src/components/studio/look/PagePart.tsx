import { useState, type CSSProperties } from 'react';
import type { LookProps } from '../../../types/sheet';
import type { CoverBlock, DocTheme } from '../../../types/testDoc';
import { QUIZ_ACCENTS } from '../../../types/quiz';
import { ACCENTS, FONT_STACKS, themeTokens } from '../../../lib/studio/contrast';
import { replaceBlock } from '../../../lib/studio/doc';
import { typingKey } from '../../../lib/studio/history';
import { headOf } from '../../../lib/studio/sheetModel';
import { READY_THEMES } from '../../../lib/studio/templates';
import type { SheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { useSheet } from '../kit/useSheet';
import { Few, Setting } from './Few';
import { Ground, type ThemeProps } from './Ground';
import { accentFill, ownAccent, sameTheme, withAccent, withOwnAccent } from './lookModel';
import { PictureSpot } from './PictureSpot';
import { Presets } from './Presets';

const COVER = { kind: 'cover', blockId: 'cover' } as const;
const FONTS: Record<DocTheme['font'], CSSProperties> = { onest: { fontFamily: FONT_STACKS.onest }, serif: { fontFamily: FONT_STACKS.serif }, mono: { fontFamily: FONT_STACKS.mono } };

type PartProps = Pick<LookProps, 'data' | 'pictures'> & { words: SheetWords; dark: boolean };

/** «Страница теста»: how the page looks and how one goes through it. */
export function PagePart({ data, pictures, words, dark, more, onMore }: PartProps & { more: boolean; onMore: (open: boolean) => void }) {
  const doc = useSheet(data, (now) => now.doc);
  const { theme, layout } = doc;
  const look = words.look;
  const set = (change: (theme: DocTheme) => DocTheme, key: string | null = null) => data.change((now) => ({ ...now, theme: change(now.theme) }), key);

  return (
    <>
      <Setting name={look.themes}>
        <div className="kl-themes">
          {READY_THEMES.map((ready) => {
            const tokens = themeTokens(ready.theme, dark);
            const style = { background: tokens['--doc-bg'], fontFamily: tokens['--doc-font'], '--kl-field': tokens['--doc-surface'], '--kl-line': tokens['--doc-line'], '--kl-fill': tokens['--qt-fill'], '--kl-corner': tokens['--doc-radius-field'] } as CSSProperties;
            return (
              <button key={ready.id} type="button" className="kl-theme" data-theme-id={ready.id} aria-pressed={sameTheme(theme, ready.theme)} onClick={() => set(() => ready.theme)}>
                <span className="kl-theme-page" style={style} aria-hidden="true"><b>Аа</b><i /><i data-fill="" /></span>
                {ready.title}
              </button>
            );
          })}
        </div>
      </Setting>

      <Colour theme={theme} words={words} dark={dark} set={set} />
      <Ground data={data} pictures={pictures} theme={theme} words={words} dark={dark} set={set} />
      <Cover data={data} pictures={pictures} words={words} cover={headOf(doc).cover} />

      <Few name={look.layout} values={look.layouts} value={layout} onPick={(next) => data.change((now) => ({ ...now, layout: next }))} />
      {layout === 'pages' && !doc.blocks.some((block) => block.type === 'page') ? <p className="kl-note">{look.noPages}</p> : null}

      <details className="kl-more" open={more} onToggle={(event) => onMore(event.currentTarget.open)}>
        <summary>{look.more}<Chevron /></summary>
        <div className="kl-more-in">
          <Few name={look.font} values={look.fonts} styles={FONTS} value={theme.font} onPick={(font) => set((now) => ({ ...now, font }))} />
          <Few name={look.radius} values={look.radii} value={theme.radius} onPick={(radius) => set((now) => ({ ...now, radius }))} />
          <Few name={look.density} values={look.densities} value={theme.density} onPick={(density) => set((now) => ({ ...now, density }))} />
          <Few name={look.answers} values={look.answersAs} value={theme.answers} onPick={(answers) => set((now) => ({ ...now, answers }))} />
          <Few name={look.buttons} values={look.buttonsAs} value={theme.buttons} onPick={(buttons) => set((now) => ({ ...now, buttons }))} />
        </div>
      </details>
    </>
  );
}

const Chevron = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Colour({ theme, words: { look }, dark, set }: ThemeProps) {
  const own = ownAccent(theme);
  // The colour as it was picked: the page's one may have moved from it, so that white words are read on it.
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Setting name={look.colour}>
      <div className="kl-dots">
        {QUIZ_ACCENTS.map((accent) => (
          <button key={accent} type="button" className="kl-dot" data-accent={accent} aria-pressed={theme.accent === accent} aria-label={look.colours[accent]} title={look.colours[accent]} style={{ '--kl-dot': ACCENTS[accent][dark ? 'dark' : 'light'].fill } as CSSProperties} onClick={() => set((now) => withAccent(now, accent))} />
        ))}
        <label className="kl-dot" data-own="" data-on={own ? '' : undefined} title={look.ownColour}>
          <input
            type="color"
            aria-label={look.ownColour}
            value={(own && picked) || accentFill(theme)}
            onChange={(event) => {
              const hex = event.target.value.toLowerCase();
              setPicked(hex);
              set((now) => withOwnAccent(now, hex), typingKey('theme', 'accent'));
            }}
          />
        </label>
      </div>
      {own && picked && picked !== own ? <p className="kl-note" role="status">{STUDIO.nudged}</p> : null}
    </Setting>
  );
}

function Cover({ data, pictures, words, cover }: Pick<PartProps, 'data' | 'pictures' | 'words'> & { cover: CoverBlock | null }) {
  const path = cover?.image ?? null;
  const [ready, setReady] = useState(false);
  return (
    <Setting name={words.look.cover}>
      <PictureSpot pictures={pictures} target={COVER} path={path} words={words} empty={words.look.coverUpload} onOff={() => data.setHead({ image: null })} />
      <div className="kl-ready">
        <button type="button" className="sh-words" data-quiet="" aria-expanded={ready} onClick={() => setReady(!ready)}>{STUDIO.presetsCover}<Chevron /></button>
        {ready ? <Presets use="cover" label={STUDIO.presetsCover} path={path} onPick={(blob) => pictures.take(COVER, blob)} /> : null}
      </div>
      {cover ? (
        <div className="kl-line" role="group" aria-label={STUDIO.align}>
          <span>{STUDIO.align}</span>
          <div className="sh-few">
            {(['left', 'center'] as const).map((align) => (
              <button key={align} type="button" aria-pressed={cover.align === align} onClick={() => data.change((doc) => { const now = headOf(doc).cover; return now ? replaceBlock(doc, { ...now, align }) : doc; })}>{words.part.aligns[align]}</button>
            ))}
          </div>
        </div>
      ) : null}
    </Setting>
  );
}
