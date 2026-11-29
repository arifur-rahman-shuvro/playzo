/**
 * Tracks everything a game sets up (timers, animation frames, listeners, custom
 * disposers) so the platform can tear it all down when the game unmounts.
 */
export interface Cleanup {
  addListener: <K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) => () => void;
  addEventListener: (
    target: EventTarget,
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions,
  ) => () => void;
  setTimeout: (fn: () => void, ms: number) => number;
  setInterval: (fn: () => void, ms: number) => number;
  requestFrame: (fn: FrameRequestCallback) => number;
  cancelFrame: (id: number) => void;
  /** Register any custom disposer (worker.terminate, audio close, ...). */
  add: (dispose: () => void) => () => void;
  /** Number of live resources, useful for tests and dev checks. */
  readonly size: number;
  dispose: () => void;
}

export function createCleanup(): Cleanup {
  const disposers = new Set<() => void>();
  let disposed = false;

  const add = (dispose: () => void) => {
    if (disposed) {
      dispose();
      return () => undefined;
    }
    disposers.add(dispose);
    return () => {
      if (disposers.delete(dispose)) dispose();
    };
  };

  const addEventListener: Cleanup['addEventListener'] = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    return add(() => target.removeEventListener(type, handler, options));
  };

  const frames = new Map<number, () => void>();

  return {
    addListener: (target, type, handler, options) =>
      addEventListener(target, type, handler as EventListener, options),
    addEventListener,
    setTimeout: (fn, ms) => {
      let remove: () => void = () => undefined;
      const id = window.setTimeout(() => {
        remove();
        fn();
      }, ms);
      remove = add(() => window.clearTimeout(id));
      // timers that already fired are removed from the set; clear is a no-op after that
      return id;
    },
    setInterval: (fn, ms) => {
      const id = window.setInterval(fn, ms);
      add(() => window.clearInterval(id));
      return id;
    },
    requestFrame: (fn) => {
      let id = 0;
      const wrapped: FrameRequestCallback = (t) => {
        frames.delete(id);
        fn(t);
      };
      id = window.requestAnimationFrame(wrapped);
      frames.set(id, () => window.cancelAnimationFrame(id));
      return id;
    },
    cancelFrame: (id) => {
      frames.get(id)?.();
      frames.delete(id);
    },
    add,
    get size() {
      return disposers.size + frames.size;
    },
    dispose: () => {
      disposed = true;
      for (const d of [...disposers]) d();
      disposers.clear();
      for (const cancel of frames.values()) cancel();
      frames.clear();
    },
  };
}
