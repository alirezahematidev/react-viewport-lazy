export interface ObserverConfig {
  root: Element | Document | null;
  rootMargin: string;
  threshold: number;
}

type Listener = (isIntersecting: boolean) => void;

interface Target {
  listeners: Set<Listener>;
  last?: boolean;
}

interface Pool {
  observer: IntersectionObserver;
  targets: Map<Element, Target>;
}

/** Live observers by root, then by margin and threshold. Entries exist only while in use. */
const pools = new Map<Element | Document | null, Map<string, Pool>>();

function createPool({ root, rootMargin, threshold }: ObserverConfig): Pool {
  const targets: Pool["targets"] = new Map();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const target = targets.get(entry.target);
        if (!target) continue;
        // The spec lets `isIntersecting` be true below the threshold, so check the ratio too.
        const hit = entry.isIntersecting && entry.intersectionRatio >= threshold;
        target.last = hit;
        // Copied because listeners may subscribe or unsubscribe while being notified.
        for (const listener of Array.from(target.listeners)) {
          if (target.listeners.has(listener)) listener(hit);
        }
      }
    },
    { root, rootMargin, threshold },
  );
  return { observer, targets };
}

/**
 * Observes an element through an observer shared by everything with the same
 * config. Returns an idempotent cleanup that also disconnects unused observers.
 */
export function observe(element: Element, config: ObserverConfig, listener: Listener): () => void {
  const { root } = config;
  const key = `${config.rootMargin}|${config.threshold}`;

  const group = pools.get(root) ?? new Map<string, Pool>();
  let pool = group.get(key);
  if (!pool) {
    // An invalid rootMargin throws here, before anything has been stored.
    pool = createPool(config);
    group.set(key, pool);
    pools.set(root, group);
  }
  const { observer, targets } = pool;

  let target = targets.get(element);
  if (!target) {
    target = { listeners: new Set() };
    targets.set(element, target);
    target.listeners.add(listener);
    observer.observe(element);
  } else {
    target.listeners.add(listener);
    // Browsers report the initial state only once per element, so replay it.
    const existing = target;
    if (existing.last !== undefined) {
      queueMicrotask(() => {
        if (existing.listeners.has(listener)) listener(existing.last === true);
      });
    }
  }

  const { listeners } = target;
  return () => {
    if (!listeners.delete(listener) || listeners.size > 0) return;
    targets.delete(element);
    observer.unobserve(element);
    if (targets.size > 0) return;
    observer.disconnect();
    group.delete(key);
    if (group.size === 0) pools.delete(root);
  };
}
