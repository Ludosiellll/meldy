/**
 * A player's hero: the 3D kit's own picture for each expression (lib/live/three/poses.ts), the clothes in the player's
 * colour through the picture's mask. No canvas and no 3D scene. Every move is a CSS animation of transform and opacity
 * (live-art.css). Up to BUST_MAX px the head and shoulders fill the box: a whole hero there is a few dots.
 *
 * The saved look's `eyes` have no 3D counterpart (KIT_3D.md §3): they stay in the look and are not drawn.
 */
import { memo, useRef, type CSSProperties } from 'react';
import { clothesHex } from '../../../lib/live/three/look';
import { heroPoseUrl, iceUrl, type HeroPose } from '../../../lib/live/three/poses';
import type { Expression, Look } from '../../../lib/live/types';
import { usePicture } from './pictures';
import './live-art.css';

export type CharacterMove = 'idle' | 'bounce' | 'hit' | 'cheer' | 'none';

/** The largest size drawn as a head and shoulders, px. */
export const BUST_MAX = 44;

/** A frozen hero stands in the block of ice. */
export const FACE_POSE: Record<Expression, HeroPose> = { idle: 'idle', happy: 'happy', hurt: 'hurt', frozen: 'idle' };

const cssUrl = (url: string) => `url("${url}")`;

/** One pose, painted: the picture and the clothes are one element, so a change of face or ice repaints this one alone. */
const Pose = memo(function Pose({ body, hat, colour, pose, layer }: Pick<Look, 'body' | 'hat' | 'colour'> & { pose: HeroPose; layer: 'base' | 'leap' }) {
  const shown = usePicture(heroPoseUrl(body, hat, pose));
  return (
    <span className={`lv-hero lv-hero--${layer}`} style={{ '--pic': cssUrl(shown), '--clothes': clothesHex(colour) } as CSSProperties}>
      {/* an <img>, drawn in the very frame it is set; a CSS background can miss it and leave the hero out of that frame */}
      <img src={shown} alt="" crossOrigin="anonymous" decoding="sync" draggable={false} />
    </span>
  );
});

export interface CharacterProps {
  look: Look;
  /** Width and height in px. */
  size: number;
  face?: Expression;
  /** Shows the ice block (and the frozen face, unless `face` says otherwise). */
  frozen?: boolean;
  move?: CharacterMove;
  /** Name under the character (the teacher's screen). */
  name?: string;
  /** The own character: the name on a dark pill. */
  me?: boolean;
  className?: string;
  style?: CSSProperties;
  /** A different phase for the idle sway, so a crowd does not move in step (ms). */
  phaseMs?: number;
  title?: string;
}

/** The picture has no name of its own; the character's name (or `title`) is the accessible label. */
export function Character({ look, size, face, frozen = false, move = 'idle', name, me = false, className, style, phaseMs = 0, title }: CharacterProps) {
  const shown: Expression = face ?? (frozen ? 'frozen' : 'idle');
  // the ice's picture is asked for with the first freeze, and stays for the thaw
  const iced = useRef(false);
  if (frozen) iced.current = true;
  const { body, hat, colour } = look;
  return (
    <div
      className={`lv-char${me ? ' lv-char--me' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, ...style, ['--lv-delay' as string]: `${-phaseMs}ms` }}
      data-face={shown}
      data-frozen={frozen ? 'true' : 'false'}
      data-crop={size <= BUST_MAX ? 'bust' : undefined}
      role={name || title ? 'img' : undefined}
      aria-label={name || title || undefined}
      aria-hidden={name || title ? undefined : true}
    >
      <div className={`lv-char__in lv-move-${move}`}>
        <div className="lv-char__pic">
          <Pose body={body} hat={hat} colour={colour} pose={FACE_POSE[shown]} layer="base" />
          {move === 'cheer' || move === 'bounce' ? <Pose body={body} hat={hat} colour={colour} pose="leap" layer="leap" /> : null}
          <span className="lv-char__ice" style={iced.current ? { backgroundImage: cssUrl(iceUrl()) } : undefined} />
        </div>
      </div>
      {name && (
        <div className="lv-char__name" title={name}>
          {name}
        </div>
      )}
    </div>
  );
}
