/** The system asks for less motion: no shake of the camera, no turns in the air, no dips and leans of the characters. */
export function prefersLessMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
