import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type Context,
} from "react";
import { ACTIVE, Activation, INTERSECTING, VISIBLE, type ActivationSource } from "./activation";
import { warnOnce } from "./env";
import type { ViewportActivation, ViewportActivationOptions } from "./types";

/**
 * Carries the activation itself, never its state. The value is stable, so
 * activating one section cannot re-render the consumers of another.
 */
export const ActivationContext: Context<ActivationSource | null> =
  /* @__PURE__ */ createContext<ActivationSource | null>(null);

/** Creates an activation that lives as long as the component. */
export function useActivation(options: ViewportActivationOptions): Activation {
  const [activation] = useState(() => new Activation(options));
  useEffect(() => activation.configure(options));
  useEffect(() => activation.connect(), [activation]);
  return activation;
}

function createTracker(source: ActivationSource, ref: ActivationSource["ref"]) {
  let tracked = 0;
  let last = source.getState();
  return {
    /** Returns the previous snapshot until a bit that was read changes. */
    getSnapshot: () => {
      const next = source.getState();
      if ((next ^ last) & tracked) last = next;
      return last;
    },
    getServerSnapshot: () => source.initial,
    commit: () => source.demand(tracked),
    view: (snapshot: number): ViewportActivation => {
      const read = (bit: number) => {
        tracked |= bit;
        return (snapshot & bit) !== 0;
      };
      return {
        get isActive() {
          return read(ACTIVE);
        },
        get isVisible() {
          return read(VISIBLE);
        },
        get isIntersecting() {
          return read(INTERSECTING);
        },
        ref,
        activate: source.activate,
        deactivate: source.deactivate,
      };
    },
  };
}

/** Subscribes to an activation, re-rendering only for the fields the caller reads. */
export function useActivationState(
  source: ActivationSource,
  ref: ActivationSource["ref"] = source.ref,
): ViewportActivation {
  const tracker = useMemo(() => createTracker(source, ref), [source, ref]);
  const snapshot = useSyncExternalStore(
    source.subscribe,
    // Deliberately a new function each time. If a component sets state while rendering, React 18
    // records the new snapshot only when getSnapshot has changed, and would miss later updates.
    () => tracker.getSnapshot(),
    tracker.getServerSnapshot,
  );
  // Reads happen during render, so what they need is only known afterwards.
  useEffect(() => tracker.commit());
  return useMemo(() => tracker.view(snapshot), [tracker, snapshot]);
}

function ignoredRef(element: Element | null): void {
  if (process.env.NODE_ENV !== "production" && element) {
    warnOnce(
      "useViewportActivation() is reading its parent's activation, so its `ref` is ignored. " +
        "Pass options (even `{}`) to observe an element of your own.",
    );
  }
}

/**
 * Reads activation state.
 *
 * Without options, inside a `ViewportLazy`, it returns that section's state.
 * With options, or outside any section, it creates an independent activation:
 * attach `ref` to the element to observe, or pass `target`.
 *
 * @example
 * const { isActive } = useViewportActivation();
 * const query = useQuery({ queryKey, queryFn, enabled: isActive });
 *
 * @example
 * const { ref, isActive } = useViewportActivation({ rootMargin: "400px" });
 * return <section ref={ref}>{isActive && <Chart />}</section>;
 */
export function useViewportActivation(options?: ViewportActivationOptions): ViewportActivation {
  const parent = useContext(ActivationContext);
  const inherited = options ? null : parent;

  // Most callers only read their parent, so an activation is created only when needed.
  const [created, setCreated] = useState(() => (inherited ? null : new Activation(options ?? {})));
  const own = inherited ? null : (created ?? new Activation(options ?? {}));
  if (own && own !== created) setCreated(own);
  const source = inherited ?? (own as Activation);

  // Once this render commits, `created` is `own`, unless the parent's activation is in use.
  const observing = inherited === null;
  useEffect(() => {
    if (observing) created?.configure(options ?? {});
  });
  useEffect(() => (observing ? created?.connect() : undefined), [created, observing]);

  const hasOptions = options !== undefined;
  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" &&
      observing &&
      !hasOptions &&
      !created?.node.current
    ) {
      warnOnce(
        "useViewportActivation() has no parent <ViewportLazy> and its `ref` is not attached, " +
          "so nothing can activate it.",
      );
    }
  }, [created, observing, hasOptions]);

  return useActivationState(source, inherited ? ignoredRef : source.ref);
}
