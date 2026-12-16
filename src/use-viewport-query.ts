import { useCallback, useEffect, useRef, useState } from "react";
import { withRetry } from "./retry";
import type { RetryOptions, ViewportActivation, ViewportActivationOptions } from "./types";
import { useViewportActivation } from "./use-viewport-activation";

export interface ViewportQueryContext {
  /** Aborted on unmount, on deactivation, and when `deps` change. Pass it to `fetch` or Axios. */
  signal: AbortSignal;
}

export interface ViewportQueryOptions extends RetryOptions {
  /** Values the query depends on. A change discards the result and runs the query again. */
  deps?: readonly unknown[] | undefined;
  /** Set to `false` to hold the query back even when active. Defaults to `true`. */
  enabled?: boolean | undefined;
  /** Observe an element of your own rather than following the parent `ViewportLazy`. */
  activation?: ViewportActivationOptions | undefined;
}

export type ViewportQueryStatus = "idle" | "pending" | "success" | "error";

export interface ViewportQueryResult<T> extends Pick<
  ViewportActivation,
  "isActive" | "ref" | "activate" | "deactivate"
> {
  /** Latest successful result. Kept while refetching, discarded when `deps` change. */
  data: T | undefined;
  error: unknown;
  /** `"idle"` until activation, then `"pending"`, then `"success"` or `"error"`. */
  status: ViewportQueryStatus;
  /** Runs the query again. Ignored while one is in flight; waits for activation if inactive. */
  refetch: () => void;
}

interface State<T> {
  /** The deps this state is for, by identity. A refetch keeps them. */
  deps: readonly unknown[];
  data: T | undefined;
  error: unknown;
  status: ViewportQueryStatus;
}

const NO_DEPS: readonly unknown[] = [];

function idle(deps: readonly unknown[]): State<never> {
  return { deps, data: undefined, error: undefined, status: "idle" };
}

function sameDeps(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a === b || (a.length === b.length && a.every((value, i) => Object.is(value, b[i])));
}

/**
 * Runs an async function once its section activates, and aborts it when the
 * result is no longer wanted.
 *
 * This is a convenience for one-off requests. It has no cache and does not
 * deduplicate across components. For that, pass `isActive` to TanStack Query or SWR.
 *
 * @example
 * const { data, status } = useViewportQuery(
 *   ({ signal }) => fetch(`/api/reviews/${id}`, { signal }).then((r) => r.json()),
 *   { deps: [id], retry: 2 },
 * );
 */
export function useViewportQuery<T>(
  queryFn: (context: ViewportQueryContext) => Promise<T> | T,
  options: ViewportQueryOptions = {},
): ViewportQueryResult<T> {
  const { deps = NO_DEPS, enabled = true, retry, retryDelay } = options;
  const { isActive, ref, activate, deactivate } = useViewportActivation(options.activation);

  // Each request is a new object, so its identity says which run a result belongs to.
  const [request, setRequest] = useState({ deps });
  const [stored, setState] = useState<State<T>>(() => idle(deps));
  let state = stored;
  if (!sameDeps(request.deps, deps)) {
    // Adjusting state while rendering means a stale result is never shown for new deps.
    setRequest({ deps });
    state = idle(deps);
    setState(state);
  }

  const latest = useRef({ queryFn, retry, retryDelay });
  useEffect(() => {
    latest.current = { queryFn, retry, retryDelay };
  });

  const settled = useRef<object | null>(null);
  const inFlight = useRef(false);
  const run = isActive && enabled;

  useEffect(() => {
    if (!run || settled.current === request) return;
    const controller = new AbortController();
    const { signal } = controller;
    inFlight.current = true;
    setState((prev) => ({ ...prev, error: undefined, status: "pending" }));

    const finish = (update: (prev: State<T>) => State<T>) => {
      if (signal.aborted) return;
      settled.current = request;
      inFlight.current = false;
      // New deps may have rendered already, with the effect that aborts this run still to come.
      setState((prev) => (prev.deps === request.deps ? update(prev) : prev));
    };

    // Starting in a microtask lets Strict Mode's immediate unmount cancel the first run
    // before it sends anything, so development also makes a single request.
    queueMicrotask(() => {
      if (signal.aborted) return;
      withRetry(() => latest.current.queryFn({ signal }), latest.current, signal).then(
        (data) => finish((prev) => ({ ...prev, data, error: undefined, status: "success" })),
        (error: unknown) => finish((prev) => ({ ...prev, error, status: "error" })),
      );
    });

    return () => {
      controller.abort();
      if (settled.current === request) return;
      inFlight.current = false;
      setState((prev) =>
        prev.status === "pending"
          ? { ...prev, status: prev.data === undefined ? "idle" : "success" }
          : prev,
      );
    };
  }, [run, request]);

  const refetch = useCallback(() => {
    if (!inFlight.current) setRequest((prev) => ({ deps: prev.deps }));
  }, []);

  return {
    data: state.data,
    error: state.error,
    // The request starts in an effect; report it from the render that triggers it.
    status: run && state.status === "idle" ? "pending" : state.status,
    isActive,
    ref,
    activate,
    deactivate,
    refetch,
  };
}
