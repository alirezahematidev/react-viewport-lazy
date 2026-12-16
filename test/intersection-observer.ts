import { act } from "@testing-library/react";

/**
 * An IntersectionObserver with geometry. Elements are placed on a vertical page
 * with `data-top` and `data-height`, and the window (800px tall) is scrolled with
 * `scrollTo`. Like the real one, it reports asynchronously, once on observe and
 * then only when a threshold is crossed.
 */
const VIEWPORT = 800;

interface Watch {
  reported: number | undefined;
}

export class MockIntersectionObserver implements IntersectionObserver {
  static created = 0;
  static live = new Set<MockIntersectionObserver>();

  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[];
  readonly watched = new Map<Element, Watch>();

  constructor(
    private readonly callback: IntersectionObserverCallback,
    options: IntersectionObserverInit = {},
  ) {
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? "0px";
    if (!/^(-?[\d.]+(px|%)\s*){1,4}$/.test(this.rootMargin)) {
      throw new SyntaxError("rootMargin must be specified in pixels or percent.");
    }
    this.thresholds = [options.threshold ?? 0].flat();
    MockIntersectionObserver.created++;
    MockIntersectionObserver.live.add(this);
  }

  observe(element: Element): void {
    if (!this.watched.has(element)) this.watched.set(element, { reported: undefined });
  }
  unobserve(element: Element): void {
    this.watched.delete(element);
  }
  disconnect(): void {
    this.watched.clear();
    MockIntersectionObserver.live.delete(this);
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  deliver(): void {
    const entries: IntersectionObserverEntry[] = [];
    for (const [element, watch] of this.watched) {
      const { isIntersecting, ratio } = this.measure(element);
      const index = isIntersecting ? 1 + this.thresholds.filter((t) => ratio >= t).length : 0;
      if (index === watch.reported) continue;
      watch.reported = index;
      entries.push({
        target: element,
        isIntersecting,
        intersectionRatio: ratio,
      } as IntersectionObserverEntry);
    }
    if (entries.length > 0) this.callback(entries, this);
  }

  private measure(element: Element): { isIntersecting: boolean; ratio: number } {
    const node = element as HTMLElement;
    if (!node.isConnected) return { isIntersecting: false, ratio: 0 };
    const top = Number(node.dataset.top ?? 5000) - scrollOffset(this.root);
    const height = Number(node.dataset.height ?? 100);
    const [value = "0px"] = this.rootMargin.split(" ");
    const margin = value.endsWith("%") ? (parseFloat(value) / 100) * VIEWPORT : parseFloat(value);
    const overlap = Math.min(top + height, VIEWPORT + margin) - Math.max(top, -margin);
    if (overlap < 0) return { isIntersecting: false, ratio: 0 };
    return { isIntersecting: true, ratio: height === 0 ? 1 : overlap / height };
  }
}

const offsets = new Map<Element | Document | null, number>();
const scrollOffset = (root: Element | Document | null) => offsets.get(root) ?? 0;

function deliverAll(): void {
  for (const observer of Array.from(MockIntersectionObserver.live)) observer.deliver();
}

/** Lets observers report, and React and pending promises settle. */
export async function settle(): Promise<void> {
  // Twice, because activating can mount or observe more, which reports on the next frame.
  await act(async () => deliverAll());
  await act(async () => deliverAll());
}

export async function scrollTo(offset: number, root: Element | null = null): Promise<void> {
  offsets.set(root, offset);
  await settle();
}

/** Scrolls several times within one task, so no render happens in between. */
export async function scrollThrough(...positions: number[]): Promise<void> {
  await act(async () => {
    for (const offset of positions) {
      offsets.set(null, offset);
      deliverAll();
    }
  });
}

export const observers = {
  get live(): MockIntersectionObserver[] {
    return Array.from(MockIntersectionObserver.live);
  },
  get created(): number {
    return MockIntersectionObserver.created;
  },
  get watched(): number {
    return this.live.reduce((sum, observer) => sum + observer.watched.size, 0);
  },
};

export function installIntersectionObserver(): void {
  offsets.clear();
  MockIntersectionObserver.created = 0;
  MockIntersectionObserver.live.clear();
  globalThis.IntersectionObserver = MockIntersectionObserver;
}
