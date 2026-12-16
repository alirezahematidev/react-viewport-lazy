import type { RefObject } from "react";
import { warnOnce } from "./env";
import { observe } from "./observer";
import type { ViewportActivationOptions } from "./types";

// State is a bitmask, so snapshots are primitives and comparing them is free.
export const ACTIVE = 1;
export const INTERSECTING = 2;
export const VISIBLE = 4;

/** What hooks need from an activation. Implemented by `Activation` and by named DOM targets. */
export interface ActivationSource {
  /** State rendered by the server and during hydration. */
  readonly initial: number;
  getState: () => number;
  subscribe: (listener: () => void) => () => void;
  /** Declares that someone reads these bits, so they have to be kept up to date. */
  demand: (bits: number) => void;
  activate: () => void;
  deactivate: () => void;
  ref: (element: Element | null) => void;
}

interface Observation {
  node: Element;
  root: Element | Document | null;
  rootMargin: string;
  threshold: number;
  stop: () => void;
}

const DEFAULT_ROOT_MARGIN = "200px";

function resolve<T extends object>(value: T | RefObject<T | null> | null | undefined): T | null {
  return value ? ("current" in value ? value.current : value) : null;
}

/** Activation state of one element: the bridge between the observer pool and React. */
export class Activation implements ActivationSource {
  readonly initial: number;
  readonly node: { current: Element | null } = { current: null };

  private state: number;
  private options: ViewportActivationOptions;
  private demanded = 0;
  private connected = false;
  /** Activated by the caller while outside the area, so being outside must not undo it. */
  private forced = false;
  /** The element taken to be inside because there is no `IntersectionObserver` to ask. */
  private assumed: Element | null = null;
  private area: Observation | undefined;
  private viewport: Observation | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(options: ViewportActivationOptions) {
    this.options = options;
    this.initial = this.state = options.timing === "immediate" ? ACTIVE : 0;
  }

  getState = (): number => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  activate = (): void => {
    this.forced = !(this.state & INTERSECTING);
    this.update(ACTIVE, true);
    this.sync();
  };

  deactivate = (): void => {
    if (this.once) {
      if (process.env.NODE_ENV !== "production") {
        warnOnce("deactivate() has no effect while `once` is true. Pass `once={false}`.");
      }
      return;
    }
    this.forced = false;
    this.update(ACTIVE, false);
  };

  ref = (element: Element | null): void => {
    this.node.current = element;
    // Wait for the commit to finish: a parent's `root` ref attaches after this one.
    if (this.connected) queueMicrotask(() => this.sync());
  };

  demand(bits: number): void {
    if ((this.demanded | bits) === this.demanded) return;
    this.demanded |= bits;
    this.sync();
  }

  /** Applies new options. Cheap when nothing changed, so it can run after every render. */
  configure(options: ViewportActivationOptions): void {
    const previous = this.options.timing;
    this.options = options;
    if (options.timing === "immediate" && previous !== "immediate") this.update(ACTIVE, true);
    this.sync();
  }

  /** Starts observing. Returns a cleanup; connecting again afterwards is supported. */
  connect(): () => void {
    this.connected = true;
    this.sync();
    return () => {
      this.connected = false;
      this.forced = false;
      this.leave();
    };
  }

  private get once(): boolean {
    return this.options.once ?? true;
  }

  /** Whether the viewport, rather than the caller, drives `ACTIVE`. */
  private get automatic(): boolean {
    const { timing } = this.options;
    return timing !== "manual" && timing !== "immediate";
  }

  private update(bits: number, on: boolean): void {
    const next = on ? this.state | bits : this.state & ~bits;
    if (next === this.state) return;
    this.state = next;
    for (const listener of Array.from(this.listeners)) listener();
  }

  private onArea = (inside: boolean): void => {
    if (inside) this.forced = false;
    const drivesActive = this.automatic && (inside || !(this.once || this.forced));
    this.update(drivesActive ? INTERSECTING | ACTIVE : INTERSECTING, inside);
    if (inside) this.sync();
  };

  private onViewport = (inside: boolean): void => this.update(VISIBLE, inside);

  /** The element is gone, which counts as leaving every area. */
  private leave(): void {
    this.assumed = null;
    this.area = this.observe(this.area, null);
    this.viewport = this.observe(this.viewport, null);
    this.onArea(false);
    this.onViewport(false);
  }

  /** Brings the observations in line with the options, the element and what is being read. */
  private sync(): void {
    if (!this.connected) return;
    const { target, root: rootOption, timing, threshold = 0, rootMargin } = this.options;
    const node = target === undefined ? this.node.current : resolve<Element>(target);
    if (!node) return this.leave();

    if (typeof IntersectionObserver === "undefined") {
      const assume = this.automatic && this.options.whenUnsupported !== "ignore";
      // Once per element, or the next render would undo a deactivate().
      const entered = assume && this.assumed !== node;
      this.assumed = assume ? node : null;
      if (entered) this.update(ACTIVE | INTERSECTING | VISIBLE, true);
      return;
    }

    const root = resolve<Element | Document>(rootOption);
    if (process.env.NODE_ENV !== "production") {
      if (rootOption && !root) {
        warnOnce("The `root` ref was empty, so the browser viewport is observed instead.");
      }
      if (timing === "visible" && rootMargin !== undefined) {
        warnOnce('`rootMargin` is ignored with timing "visible". Use "nearby" to apply it.');
      }
    }

    const margin = timing === "visible" ? 0 : (rootMargin ?? DEFAULT_ROOT_MARGIN);
    const base = { node, root, threshold };
    const waiting = this.automatic && !(this.once && this.state & ACTIVE);

    this.area = this.observe(
      this.area,
      waiting || this.demanded & INTERSECTING
        ? { ...base, rootMargin: typeof margin === "number" ? `${margin}px` : margin }
        : null,
      this.onArea,
    );
    this.viewport = this.observe(
      this.viewport,
      this.demanded & VISIBLE ? { ...base, rootMargin: "0px" } : null,
      this.onViewport,
    );
  }

  /** Replaces an observation, or keeps it when nothing about it changed. */
  private observe(
    current: Observation | undefined,
    next: Omit<Observation, "stop"> | null,
    listener?: (inside: boolean) => void,
  ): Observation | undefined {
    if (
      current &&
      next &&
      current.node === next.node &&
      current.root === next.root &&
      current.rootMargin === next.rootMargin &&
      current.threshold === next.threshold
    ) {
      return current;
    }
    // Start before stopping, so a shared observer is not torn down just to be recreated.
    const observation = next && listener && { ...next, stop: observe(next.node, next, listener) };
    current?.stop();
    return observation || undefined;
  }
}
