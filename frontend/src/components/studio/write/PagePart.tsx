import { memo, useState, type ReactNode } from 'react';
import type { BlockOf } from '../../../lib/studio/doc';
import { cleanVideoUrl, videoEmbed } from '../../../lib/studio/video';
import { DOC_CAPTION_MAX, DOC_TEXT_MAX, DOC_TITLE_MAX, DOC_URL_MAX, type DocBlock, type QuestionBlock } from '../../../types/testDoc';
import { PART_WORDS } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { BlockIcon, uiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import Rich from '../Rich';
import { Field } from './Field';
import { Picture, pictureIcon, PictureOnWay } from './Picture';
import { footTools } from './QuestionFoot';
import { useRoom } from './room';

export type Part = Exclude<DocBlock, QuestionBlock>;
interface PartProps {
  block: Part;
  open: boolean;
  first: boolean;
  last: boolean;
}

const pale = (words: string) => <span className="kw-pale" data-pale="">{words}</span>;

/** A part of the page that is no question: print at rest, its fields and its few settings while it is open. */
export const PagePart = memo(function PagePart({ block, open, first, last }: PartProps) {
  const room = useRoom();
  const { size, words } = room;
  return (
    <>
      <span className="kw-no" data-dot="" data-drag={block.id} title={size.phone ? undefined : words.question.drag} aria-hidden="true">{uiIcon('grip')}</span>
      <div className="kw-part">
        <Body block={block} open={open} />
        {open ? (
          <div className="kw-foot" data-foot="" data-part="">
            <span className="kw-foot-kind">{PART_WORDS[block.type]}</span>
            <Settings block={block} />
            {footTools(room, block.id, first, last)}
          </div>
        ) : null}
      </div>
    </>
  );
});

/** The words of a part: print, or its field in the same letters. */
function Words({ block, field, value, open, hint, max, className, rich = false }: { block: Part; field: 'text' | 'ptitle' | 'title' | 'sub' | 'caption'; value: string; open: boolean; hint: string; max: number; className: string; rich?: boolean }) {
  if (open) return <div className="kw-fw"><Field id={block.id} name={field} value={value} label={hint} hint={hint} max={max} className={className} long={rich} /></div>;
  return <p className={className} data-to={field}>{value.trim() ? rich ? <Rich text={value} /> : value : pale(hint)}</p>;
}

function Body({ block, open }: { block: Part; open: boolean }): ReactNode {
  const { data, pictures, words } = useRoom();
  const { part, picture, bar, head } = words;
  switch (block.type) {
    case 'cover':
      return (
        <div className="kw-coverb" data-align={block.align}>
          {block.image ? <Picture path={block.image} onOff={open ? () => data.setPart({ ...block, image: null }) : undefined} offLabel={head.coverOff} /> : null}
          <Words block={block} field="title" value={block.title} open={open} hint={bar.name} max={DOC_TITLE_MAX} className="kw-h-l" />
          <Words block={block} field="sub" value={block.subtitle} open={open} hint={head.sub} max={DOC_CAPTION_MAX} className="kw-sub" />
        </div>
      );
    case 'heading':
      return <Words block={block} field="text" value={block.text} open={open} hint={part.heading} max={DOC_TITLE_MAX} className={block.size === 'l' ? 'kw-h-l' : 'kw-h-m'} />;
    case 'text':
      return <div className="kw-text" data-align={block.align}><Words block={block} field="text" value={block.text} open={open} hint={part.words} max={DOC_TEXT_MAX} className="kw-para" rich /></div>;
    case 'note':
      return <div className="kw-noteb" data-tone={block.tone}><Words block={block} field="text" value={block.text} open={open} hint={part.note} max={DOC_TEXT_MAX} className="kw-para" rich /></div>;
    case 'image':
      return (
        <div className="kw-imgb" data-w={block.width}>
          {block.path ? <Picture path={block.path} /> : (
            <button type="button" className="kw-drop" onClick={() => pictures.pick({ kind: 'image', blockId: block.id })}>{pictureIcon}{picture.pick}<small>{picture.paste}</small></button>
          )}
          <PictureOnWay kind="image" id={block.id} />
          {block.path && (open || block.caption.trim()) ? <Words block={block} field="caption" value={block.caption} open={open} hint={part.caption} max={DOC_CAPTION_MAX} className="kw-cap" /> : null}
        </div>
      );
    case 'video':
      return <Video block={block} open={open} />;
    case 'divider':
      return <hr className="kw-rule" />;
    case 'page':
      return <div className="kw-pageb"><span className="kw-note-l">{PART_WORDS.page}</span><Words block={block} field="ptitle" value={block.title} open={open} hint={part.pageName} max={DOC_TITLE_MAX} className="kw-h-m" /></div>;
  }
}

/**
 * The link of a video. The page takes only a link of the three sites, so words that are not one yet stay in the field
 * and say so; a player's code for embedding is read as its link.
 */
function Video({ block, open }: { block: BlockOf<'video'>; open: boolean }) {
  const { data, words: { part } } = useRoom();
  const [typed, setTyped] = useState<string | null>(null);
  const embed = videoEmbed(block.url);
  if (!open) {
    return (
      <div className="kw-vid" data-to="url">
        <BlockIcon type="video" />
        {embed ? <span>{block.caption.trim() || embed.name}<small>{block.url}</small></span> : pale(part.video)}
      </div>
    );
  }
  const words = typed ?? block.url;
  const bad = typed !== null && typed.trim() !== '' && !cleanVideoUrl(typed);
  return (
    <>
      <div className="kw-fw">
        <textarea
          className="kw-f" data-f="url" rows={1} value={words} placeholder={part.video} aria-label={part.video} aria-invalid={bad || undefined} inputMode="url" autoComplete="off" spellCheck={false}
          onChange={(event) => {
            const text = event.target.value.replace(/\n/g, ' ');
            const url = text.trim() ? cleanVideoUrl(text) : '';
            setTyped(url === null ? text : null);
            if (url !== null && url.length <= DOC_URL_MAX && url !== block.url) data.setPart({ ...block, url }, 'url');
          }}
        />
      </div>
      {bad ? <p className="kw-bad" role="alert">{STUDIO.videoBad}</p> : null}
      {embed ? <Words block={block} field="caption" value={block.caption} open hint={part.caption} max={DOC_CAPTION_MAX} className="kw-cap" /> : null}
    </>
  );
}

/** The few settings of a part: a size, a side, a tone, a width. One press, seen at once. */
function Settings({ block }: { block: Part }): ReactNode {
  const { data, pictures, words } = useRoom();
  const { part, contents } = words;
  const several = useSheet(data, (state) => state.subjects > 1);
  const few = <T extends string>(names: Record<T, string>, now: T, set: (value: T) => Part) => (
    <span className="sh-few" role="group" aria-label={PART_WORDS[block.type]}>
      {(Object.keys(names) as T[]).map((value) => <button key={value} type="button" aria-pressed={now === value} onClick={() => data.setPart(set(value))}>{names[value]}</button>)}
    </span>
  );
  switch (block.type) {
    case 'heading': return few(part.sizes, block.size, (size) => ({ ...block, size }));
    case 'text': return few(part.aligns, block.align, (align) => ({ ...block, align }));
    case 'note': return few(part.tones, block.tone, (tone) => ({ ...block, tone }));
    case 'image':
      return block.path ? (
        <>
          {few(part.widths, block.width, (width) => ({ ...block, width }))}
          <button type="button" className="sh-words" onClick={() => pictures.pick({ kind: 'image', blockId: block.id })}>{part.replace}</button>
        </>
      ) : null;
    case 'page':
      return several ? <button type="button" className="sh-words" title={contents.bySubjectNote} onClick={() => data.bySubject()}>{contents.bySubject}</button> : null;
    default: return null;
  }
}
