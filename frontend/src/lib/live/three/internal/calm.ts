/** Whether the system asks for less motion (accessibility audit 07.11, A11Y-6): no jolts of the camera, no paper. */
export function prefersLessMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
