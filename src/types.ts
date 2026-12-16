import type { RefCallback, RefObject } from "react";

/**
 * When activation happens.
 *
 * - `"nearby"`: when the element comes within `rootMargin` of the viewport.
 * - `"visible"`: when the element enters the viewport itself; `rootMargin` is ignored.
 * - `"manual"`: only when `activate()` is called.
 * - `"immediate"`: from the first render, including on the server.
 */
export type ActivationTiming = "visible" | "nearby" | "manual" | "immediate";

export interface ActivationOptions {
  /** When to activate. Defaults to `"nearby"`. */
  timing?: ActivationTiming | undefined;
  /**
   * Stay active after the first activation. Defaults to `true`.
   * With `false`, leaving the activation area deactivates again.
   */
  once?: boolean | undefined;
  /**
   * How far outside the root an element may be and still activate. Accepts the
   * `IntersectionObserver` syntax (`"400px 0px"`, `"50%"`) or a number of pixels.
   * Defaults to `"200px"`.
   */
  rootMargin?: string | number | undefined;
  /** Fraction of the element, 0 to 1, that must be inside the area. Defaults to `0`. */
  threshold?: number | undefined;
  /**
   * Scroll container to observe against. Defaults to the browser viewport.
   * Prefer a ref object: it is read after the container has mounted.
   */
  root?: Element | Document | RefObject<Element | null> | null | undefined;
  /**
   * What to do when the browser has no `IntersectionObserver`. `"activate"` (the
   * default) activates on mount; `"ignore"` waits for a manual `activate()`.
   */
  whenUnsupported?: "activate" | "ignore" | undefined;
}

export interface ViewportActivationOptions extends ActivationOptions {
  /** Element to observe instead of the one that receives the returned `ref`. */
  target?: Element | RefObject<Element | null> | null | undefined;
}

export interface ActivationControls {
  /** Activate now, whatever the viewport state. */
  activate: () => void;
  /** Deactivate. Has no effect while `once` is `true`. */
  deactivate: () => void;
}

/**
 * Activation state. The booleans are tracked: a component re-renders only when
 * one it has actually read changes.
 */
export interface ViewportActivation extends ActivationControls {
  /** Whether deferred work should run. */
  readonly isActive: boolean;
  /** Whether the element is inside the root itself, with no margin applied. */
  readonly isVisible: boolean;
  /** Whether the element is inside the activation area, i.e. the root plus `rootMargin`. */
  readonly isIntersecting: boolean;
  /** Attach to the element to observe. Stable across renders. */
  readonly ref: RefCallback<Element>;
}

export interface RetryOptions {
  /**
   * Extra attempts after a failure, or a function that decides. `failureCount`
   * is 1 after the first failure. Defaults to `0`.
   */
  retry?: number | ((failureCount: number, error: unknown) => boolean) | undefined;
  /** Delay in ms before a retry. Defaults to exponential backoff: 1s, 2s, 4s… up to 30s. */
  retryDelay?: number | ((failureCount: number) => number) | undefined;
}
