/**
 * Loading the heroes' and the bosses' pictures (lib/live/three/poses.ts). A picture is asked for when it is shown; until a new pose is in,
 * the one before it stays, so a change of pose never blinks.
 */
import { useEffect, useRef, useState } from 'react';
import { BOSS_POSES, bossPoseUrl, HERO_POSES, heroPoseUrl, iceUrl } from '../../../lib/live/three/poses';
import type { BossKind, Look } from '../../../lib/live/types';

const ready = new Set<string>();
const coming = new Map<string, Promise<boolean>>();

/** Asks for the picture; true once it can be drawn, false when it did not come (the next one to ask tries again). */
function loadPicture(url: string): Promise<boolean> {
  let p = coming.get(url);
  if (!p) {
    p = new Promise<boolean>((done) => {
      const img = new Image();
      img.onload = () => {
        ready.add(url);
        done(true);
      };
      img.onerror = () => {
        coming.delete(url);
        done(false);
      };
      img.src = url;
    });
    coming.set(url, p);
  }
  return p;
}

/** The picture to draw now for the one asked for. Renders again only when a picture that was not there has come. */
export function usePicture(url: string): string {
  const drawn = useRef(url);
  const [, redraw] = useState(0);
  if (ready.has(url)) drawn.current = url;
  useEffect(() => {
    if (ready.has(url)) return undefined;
    let live = true;
    void loadPicture(url).then((ok) => {
      if (ok && live && drawn.current !== url) redraw((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return drawn.current;
}

/**
 * The own hero's expressions, the ice and the boss's poses, asked for a moment after the battle opens: a hit or a fall
 * lasts under a second, its picture has to be there. Under 100 KB in all, kept by the browser for a year.
 */
export function useBattlePictures({ body, hat }: Pick<Look, 'body' | 'hat'>, kind: BossKind = 'clock'): void {
  useEffect(() => {
    const t = setTimeout(() => {
      for (const pose of HERO_POSES) void loadPicture(heroPoseUrl(body, hat, pose));
      for (const pose of BOSS_POSES) void loadPicture(bossPoseUrl(kind, pose));
      void loadPicture(iceUrl());
    }, 400);
    return () => clearTimeout(t);
  }, [body, hat, kind]);
}
