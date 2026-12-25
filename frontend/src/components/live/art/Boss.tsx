/**
 * The monster «Дедлайн» as the 3D kit's pictures (lib/live/three/poses.ts): the clock or the skeleton. Each phase of the
 * battle is a pose of its own: it stands, shakes its fists, threatens; then the hit, the roar and the fall. Moves are
 * CSS animations of transform and opacity (live-art.css).
 */
import type { CSSProperties } from 'react';
import { bossPoseUrl, type BossPose } from '../../../lib/live/three/poses';
import type { BossKind, BossPhase } from '../../../lib/live/types';
import { usePicture } from './pictures';
import './live-art.css';

/** `down`: it lies where it fell. */
export type BossMove = 'idle' | 'hit' | 'roar' | 'fall' | 'down' | 'none';

export const PHASE_POSE: Record<BossPhase, BossPose> = { 0: 'calm', 1: 'angry', 2: 'furious' };

export interface BossProps {
  size: number;
  phase: BossPhase;
  /** Whom the teacher picked; a game that does not say: the clock. */
  kind?: BossKind;
  hurt?: boolean;
  move?: BossMove;
  /** Change the key to replay a hit flash. */
  flashKey?: number;
  className?: string;
  style?: CSSProperties;
}

/** `decoding="sync"`: the new pose is drawn in the very frame it is set; a CSS background can miss it and leave a blank one. */
function Layer({ kind, pose, name }: { kind: BossKind; pose: BossPose; name: string }) {
  const url = usePicture(bossPoseUrl(kind, pose));
  return <img className={`lv-boss__layer lv-boss__${name}`} src={url} alt="" crossOrigin="anonymous" decoding="sync" draggable={false} />;
}

function poseOf(phase: BossPhase, hurt: boolean, move: BossMove): BossPose {
  if (move === 'down') return 'down';
  if (move === 'roar') return 'roar';
  return hurt || move === 'hit' || move === 'fall' ? 'hurt' : PHASE_POSE[phase];
}

export function Boss({ size, phase, kind = 'clock', hurt = false, move = 'idle', flashKey, className, style }: BossProps) {
  const pose = poseOf(phase, hurt, move);
  const lying = move === 'fall' || move === 'down';
  return (
    <div
      className={`lv-boss${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, ...style }}
      role="img"
      aria-label="Дедлайн"
      data-phase={phase}
      data-kind={kind}
      data-pose={pose}
    >
      <div className={`lv-boss__grow lv-boss__grow--p${lying ? 0 : phase}`}>
        {!lying && phase > 0 ? <span className="lv-boss__glow" /> : null}
        <div className={`lv-boss__in lv-boss-move-${move}`}>
          <div className={`lv-boss__pics${phase === 2 && !lying && !hurt && move !== 'none' ? ' lv-boss__pics--ring' : ''}`}>
            <Layer kind={kind} pose={pose} name="base" />
            {move === 'fall' ? (
              <>
                <Layer kind={kind} pose="tip" name="tip" />
                <Layer kind={kind} pose="down" name="down" />
              </>
            ) : null}
            {flashKey ? (
              <span key={flashKey} className="lv-boss__layer lv-boss__flash" style={{ '--pic': `url("${bossPoseUrl(kind, pose)}")` } as CSSProperties} />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
