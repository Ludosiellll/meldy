/**
 * Loading the heroes' and the bosses' pictures (lib/live/three/poses.ts). A picture is asked for when it is shown; until a new pose is in,
 * the one before it stays, so a change of pose never blinks. Everything asks in the CORS mode, as a CSS mask always does: a picture
 * asked for in another mode is loaded once more for the mask, and the clothes stay white for a few frames.
 */
import { useEffect, useRef, useState } from 'react';
import { BOSS_POSES, bossPoseUrl, HERO_POSES, heroPoseUrl, iceUrl } from '../../../lib/live/three/poses';
import type { BossKind, Look } from '../../../lib/live/types';

/** Held on to, so the browser does not let go of them between two poses. */
const ready = new Map<string, HTMLImageElement>();
const coming = new Map<string, Promise<boolean>>();

/** Asks for the picture; true once it can be drawn, false when it did not come (the next one to ask tries again). */
function loadPicture(url: string): Promise<boolean> {
  let p = coming.get(url);
  if (!p) {
    p = new Promise<boolean>((done) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ready.set(url, img);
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

/** Asked for a moment after the battle opens: a hit or a fall lasts under a second, its picture has to be there. */
function useSoon(urls: () => string[], key: string): void {
  useEffect(() => {
    const t = setTimeout(() => urls().forEach((url) => void loadPicture(url)), 400);
    return () => clearTimeout(t);
    // the key says what the pictures are
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Every pose of the boss in play: about 65 KB, kept by the browser for a year. */
export function useBossPictures(kind: BossKind = 'clock'): void {
  useSoon(() => BOSS_POSES.map((pose) => bossPoseUrl(kind, pose)), kind);
}

/** The own hero's expressions and the ice: about 35 KB. */
export function useHeroPictures({ body, hat }: Pick<Look, 'body' | 'hat'>): void {
  useSoon(() => [...HERO_POSES.map((pose) => heroPoseUrl(body, hat, pose)), iceUrl()], `${body}|${hat}`);
}
