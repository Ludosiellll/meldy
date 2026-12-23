/**
 * What a step costs React, counted and not timed: the commits, and in each the names of the components that rendered, as
 * React itself reports them to its devtools. It has to stand before React is loaded: `await vi.hoisted(…)`.
 */
export function watchCommits() {
  type Fiber = { tag: number; elementType: unknown; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null };
  type Named = { displayName?: string; name?: string; type?: { name?: string }; render?: { name?: string } };
  let on = false;
  let commits: string[][] = [];
  /** Function, class, forwardRef, memo and simple-memo components. */
  const COMPONENTS = new Set([0, 1, 11, 14, 15]);
  const nameOf = (type: unknown) => {
    const named = type as Named | null;
    return (named?.displayName ?? named?.name ?? named?.type?.name ?? named?.render?.name ?? 'Anonymous').replace(/\d+$/, '');
  };
  const walk = (root: Fiber): string[] => {
    const out: string[] = [];
    const stack = [root];
    while (stack.length > 0) {
      const fiber = stack.pop()!;
      const before = fiber.alternate;
      if (COMPONENTS.has(fiber.tag) && (!before || (fiber.flags & 1) === 1)) out.push(nameOf(fiber.elementType));
      if (before && fiber.child === before.child) continue; // not cloned: nothing below rendered
      for (let child = fiber.child; child; child = child.sibling) stack.push(child);
    }
    return out;
  };
  (globalThis as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, setStrictMode() {},
    onCommitFiberRoot(_id: number, root: { current: Fiber }) { if (on) commits.push(walk(root.current)); },
  };
  return {
    async counted(what: () => void | Promise<void>): Promise<string[][]> {
      // Brings React with it, so it is asked for only now.
      const { act } = await import('@testing-library/react');
      commits = [];
      on = true;
      await act(async () => { await what(); });
      on = false;
      return commits;
    },
  };
}
