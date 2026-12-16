import { useMemo } from "react";
import { Activation, type ActivationSource } from "./activation";
import { warnOnce } from "./env";
import type { ActivationOptions, ViewportActivation } from "./types";
import { useActivationState } from "./use-viewport-activation";

const ATTRIBUTE = "data-viewport-lazy";
const SELECTOR = `[${ATTRIBUTE}]`;

interface Entry {
  activation: Activation;
  element: Element | null;
  subscribers: number;
}

/** Named targets. An entry exists only while it has an element or a subscriber. */
const entries = new Map<string, Entry>();

function getEntry(id: string): Entry {
  let entry = entries.get(id);
  if (!entry) {
    entry = { activation: new Activation({}), element: null, subscribers: 0 };
    entries.set(id, entry);
  }
  return entry;
}

function release(id: string, entry: Entry): void {
  if (!entry.element && entry.subscribers === 0 && entries.get(id) === entry) entries.delete(id);
}

const noop = (): void => {};

/**
 * Registers an element under a name that components can follow with
 * `useViewportTarget`. Names are unique: a second element is ignored.
 *
 * @returns A function that unregisters the element.
 */
export function registerViewportTarget(
  id: string,
  element: Element,
  options: ActivationOptions = {},
): () => void {
  const entry = getEntry(id);
  if (entry.element) {
    if (process.env.NODE_ENV !== "production" && entry.element !== element) {
      warnOnce(`Viewport target "${id}" is already registered. The second element is ignored.`);
    }
    return noop;
  }
  const { activation } = entry;
  activation.ref(element);
  activation.configure(options);
  const disconnect = activation.connect();
  // Last, so that an invalid rootMargin, which throws above, does not take the name.
  entry.element = element;

  return () => {
    if (entry.element !== element) return;
    entry.element = null;
    activation.ref(null);
    disconnect();
    release(id, entry);
  };
}

/** Activates a named target. Returns `false` if nothing is registered or listening under it. */
export function activateViewportTarget(id: string): boolean {
  const entry = entries.get(id);
  entry?.activation.activate();
  return entry !== undefined;
}

/** Deactivates a named target registered with `once: false`. */
export function deactivateViewportTarget(id: string): boolean {
  const entry = entries.get(id);
  entry?.activation.deactivate();
  return entry !== undefined;
}

export interface ScanOptions extends ActivationOptions {
  /** Keep following elements that are added, removed or renamed later. Defaults to `false`. */
  watch?: boolean | undefined;
}

/**
 * Registers every element with a `data-viewport-lazy="name"` attribute inside `container`.
 * The container is queried once; with `watch`, only added subtrees are searched after that.
 *
 * @returns A function that unregisters everything that was found.
 */
export function scanViewportTargets(
  container: ParentNode & Node = document,
  { watch = false, ...options }: ScanOptions = {},
): () => void {
  const registered = new Map<Element, () => void>();

  const remove = (element: Element) => {
    registered.get(element)?.();
    registered.delete(element);
  };
  const add = (element: Element) => {
    const id = element.getAttribute(ATTRIBUTE);
    if (id && !registered.has(element)) {
      registered.set(element, registerViewportTarget(id, element, options));
    }
  };

  container.querySelectorAll(SELECTOR).forEach(add);

  let observer: MutationObserver | undefined;
  if (watch) {
    observer = new MutationObserver((records) => {
      // Removals first, so that a replacement can take over the name.
      for (const record of records) {
        if (record.type === "attributes") remove(record.target as Element);
      }
      for (const element of Array.from(registered.keys())) {
        if (!container.contains(element)) remove(element);
      }
      for (const record of records) {
        if (record.type === "attributes") {
          if (container.contains(record.target)) add(record.target as Element);
          continue;
        }
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element) || !container.contains(node)) return;
          add(node);
          node.querySelectorAll(SELECTOR).forEach(add);
        });
      }
    });
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [ATTRIBUTE],
    });
  }

  return () => {
    observer?.disconnect();
    Array.from(registered.keys()).forEach(remove);
  };
}

/** Follows whatever is registered under `id`, without creating an entry while rendering. */
function createTargetSource(id: string): ActivationSource {
  let demanded = 0;
  return {
    initial: 0,
    getState: () => entries.get(id)?.activation.getState() ?? 0,
    subscribe: (listener) => {
      const entry = getEntry(id);
      entry.subscribers++;
      entry.activation.demand(demanded);
      const unsubscribe = entry.activation.subscribe(listener);
      return () => {
        unsubscribe();
        entry.subscribers--;
        release(id, entry);
      };
    },
    demand: (bits) => {
      demanded |= bits;
      entries.get(id)?.activation.demand(demanded);
    },
    activate: () => void activateViewportTarget(id),
    deactivate: () => void deactivateViewportTarget(id),
    ref: noop,
  };
}

/**
 * Follows a named target from anywhere in the tree. The target can be
 * registered before or after the component mounts.
 *
 * @example
 * const { isActive } = useViewportTarget("products");
 */
export function useViewportTarget(id: string): Omit<ViewportActivation, "ref"> {
  return useActivationState(useMemo(() => createTargetSource(id), [id]));
}
