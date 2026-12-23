/** 0…1, cut off at the ends. */
export const share = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/** Starts and ends softly. */
export const soft = (v: number): number => {
  const k = share(v);
  return k * k * (3 - 2 * k);
};

export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 0…1 with a swing past the end: things that drop into place. */
export const settle = (v: number, over = 1.7): number => {
  const k = share(v) - 1;
  return 1 + (over + 1) * k * k * k + over * k * k;
};
