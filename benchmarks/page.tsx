/**
 * Renders the same list of sections with one of three ways to detect the
 * viewport. `run.mjs` drives it and takes the measurements.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useViewportActivation } from "react-viewport-lazy";

const MARGIN = "200px";

declare global {
  interface Window {
    bench: {
      observers: number;
      renders: number;
      activatedAt: Map<number, number>;
      mount: (variant: string, count: number) => number;
      unmount: () => void;
    };
  }
}

let observers = 0;
const Native = window.IntersectionObserver;
window.IntersectionObserver = class extends Native {
  constructor(...args: ConstructorParameters<typeof Native>) {
    super(...args);
    observers++;
  }
};

/** Hand-written: the least code that shares one observer. No options, no cleanup of the observer. */
const callbacks = new WeakMap<Element, () => void>();
let shared: IntersectionObserver | undefined;
function useNative() {
  const ref = useRef<HTMLDivElement>(null);
  const [isActive, setActive] = useState(false);
  useEffect(() => {
    const node = ref.current!;
    shared ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) callbacks.get(entry.target)?.();
      },
      { rootMargin: MARGIN },
    );
    callbacks.set(node, () => {
      setActive(true);
      shared!.unobserve(node);
    });
    shared.observe(node);
    return () => shared!.unobserve(node);
  }, []);
  return { ref, isActive };
}

/** The common approach: every component creates an observer of its own. */
function useIndividual() {
  const ref = useRef<HTMLDivElement>(null);
  const [isActive, setActive] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setActive(true);
        observer.disconnect();
      },
      { rootMargin: MARGIN },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, isActive };
}

const OPTIONS = { rootMargin: MARGIN };
const useLibrary = () => useViewportActivation(OPTIONS);

const activatedAt = new Map<number, number>();
let renders = 0;

function createSection(useActivation: () => { ref: React.Ref<HTMLDivElement>; isActive: boolean }) {
  return memo(function Section({ index }: { index: number }) {
    const { ref, isActive } = useActivation();
    renders++;
    useLayoutEffect(() => {
      if (isActive) activatedAt.set(index, performance.now());
    }, [isActive, index]);
    return <div ref={ref}>{isActive ? `Section ${index}` : null}</div>;
  });
}

const variants: Record<string, ReturnType<typeof createSection>> = {
  native: createSection(useNative),
  individual: createSection(useIndividual),
  library: createSection(useLibrary),
};

const root = createRoot(document.getElementById("root")!);

window.bench = {
  get observers() {
    return observers;
  },
  get renders() {
    return renders;
  },
  activatedAt,
  mount(variant, count) {
    const Section = variants[variant]!;
    const start = performance.now();
    // The second flush runs the passive effects, where observing starts.
    flushSync(() =>
      root.render(Array.from({ length: count }, (_, i) => <Section key={i} index={i} />)),
    );
    flushSync(() => {});
    return performance.now() - start;
  },
  unmount() {
    flushSync(() => root.render(null));
    flushSync(() => {});
    shared = undefined;
  },
};
