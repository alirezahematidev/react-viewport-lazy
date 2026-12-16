import {
  Component,
  Suspense,
  createElement,
  lazy,
  useEffect,
  useImperativeHandle,
  useState,
  type ComponentProps,
  type ComponentType,
  type HTMLAttributes,
  type LazyExoticComponent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import type { Activation } from "./activation";
import { warnOnce } from "./env";
import { withRetry } from "./retry";
import type {
  ActivationControls,
  ActivationOptions,
  RetryOptions,
  ViewportActivation,
} from "./types";
import { ActivationContext, useActivation, useActivationState } from "./use-viewport-activation";

// `any` is what React.lazy uses as well: props are contravariant, so nothing
// narrower accepts every component. Inference at the call site is unaffected.
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyComponent = ComponentType<any>;

/** Same contract as `React.lazy`: resolves to a module with a default export. */
export type ComponentLoader<C extends AnyComponent> = () => Promise<{ default: C }>;

/**
 * What a section defers until activation.
 *
 * - `"all"`: importing, rendering and data. The default.
 * - `"render"`: rendering only. The module is imported on mount, ready to show.
 * - `"import"`: importing. Once loaded the component stays mounted, even when a
 *   repeatable section deactivates.
 * - `"data"`: data only. The component is imported and rendered right away,
 *   while `useViewportActivation()` inside it reports `isActive: false`.
 */
export type ViewportLazyStrategy = "render" | "import" | "data" | "all";

export interface ViewportLazyErrorProps {
  error: unknown;
  /** Clears the error and tries again, importing the module again if that failed. */
  retry: () => void;
}

export interface ViewportLazyOptions extends ActivationOptions, RetryOptions {
  /** What to defer. Defaults to `"all"`. */
  strategy?: ViewportLazyStrategy | undefined;
  /**
   * Shown until the content is ready. Give it roughly the size of the content:
   * empty sections collapse, and then all of them are near the viewport at once.
   */
  fallback?: ReactNode | ((controls: ActivationControls) => ReactNode);
  /** Shown when importing or rendering fails. Without it, errors reach your own error boundary. */
  errorFallback?: ReactNode | ((props: ViewportLazyErrorProps) => ReactNode);
  /** Called with every error that `errorFallback` handles. */
  onError?: ((error: unknown) => void) | undefined;
  /**
   * Separate activation settings for data, i.e. for `useViewportActivation()`
   * inside the content. Lets code load early and requests wait until visible.
   */
  dataActivation?: ActivationOptions | undefined;
  /** Element rendered around the content, and observed. Defaults to `"div"`. */
  as?: keyof HTMLElementTagNameMap | undefined;
}

type WrapperProps = Omit<HTMLAttributes<HTMLElement>, "children" | "onError">;

interface ViewportLazyBaseProps extends ViewportLazyOptions, WrapperProps {
  /** Receives `activate` and `deactivate`, to control the section from outside. */
  activationRef?: Ref<ActivationControls> | undefined;
}

interface ChildrenProps {
  loader?: undefined;
  componentProps?: undefined;
  /** Content to defer. A function also defers creating the elements. */
  children: ReactNode | ((activation: ViewportActivation) => ReactNode);
}

type LoaderProps<C extends AnyComponent> = {
  /** Imports the component. Called at most once per successful load. */
  loader: ComponentLoader<C>;
  children?: undefined;
} & ({} extends ComponentProps<C>
  ? { /** Props for the loaded component. */ componentProps?: ComponentProps<C> | undefined }
  : { /** Props for the loaded component. */ componentProps: ComponentProps<C> });

export type ViewportLazyProps<C extends AnyComponent = AnyComponent> = ViewportLazyBaseProps &
  (LoaderProps<C> | ChildrenProps);

interface LazyModule {
  Component: LazyExoticComponent<AnyComponent>;
  load: ComponentLoader<AnyComponent>;
  failed?: boolean;
}

/** Keyed by loader, so instances with a stable loader share one import and never flash. */
const modules = new WeakMap<ComponentLoader<AnyComponent>, LazyModule>();

function getModule(loader: ComponentLoader<AnyComponent>, retry: RetryOptions): LazyModule {
  const existing = modules.get(loader);
  if (existing) return existing;

  let promise: Promise<{ default: AnyComponent }> | undefined;
  const load = () => {
    module.failed = false;
    return (promise ??= withRetry(loader, retry).catch((error: unknown) => {
      // React.lazy remembers failures forever, so the next attempt needs a new one.
      promise = undefined;
      module.failed = true;
      if (modules.get(loader) === module) modules.delete(loader);
      throw error;
    }));
  };
  const module: LazyModule = { Component: lazy(load), load };
  modules.set(loader, module);
  return module;
}

interface BoundaryProps {
  fallback: NonNullable<ViewportLazyOptions["errorFallback"]> | null;
  onError: ViewportLazyOptions["onError"];
  retry: () => void;
  children: ReactNode;
}

class ErrorBoundary extends Component<BoundaryProps, { failure?: { error: unknown } }> {
  override state: { failure?: { error: unknown } } = {};

  static getDerivedStateFromError(error: unknown): { failure: { error: unknown } } {
    return { failure: { error } };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError?.(error);
  }

  override render(): ReactNode {
    const { failure } = this.state;
    const { fallback, retry, children } = this.props;
    if (!failure) return children;
    return typeof fallback === "function" ? fallback({ error: failure.error, retry }) : fallback;
  }
}

function DataScope(props: {
  section: Activation;
  options: ActivationOptions;
  children: ReactNode;
}): ReactElement {
  const activation = useActivation({ ...props.options, target: props.section.node });
  return (
    <ActivationContext.Provider value={activation}>{props.children}</ActivationContext.Provider>
  );
}

/**
 * Defers a section of the page until it is near the viewport.
 *
 * With `loader`, the component's code is not downloaded until activation.
 * With `children`, only rendering is deferred: a statically imported component
 * is still part of the bundle.
 *
 * @example
 * <ViewportLazy
 *   loader={() => import("./Reviews")}
 *   componentProps={{ productId }}
 *   fallback={<ReviewsSkeleton />}
 *   rootMargin="400px"
 * />
 *
 * @example
 * <ViewportLazy fallback={<ChartSkeleton />}>
 *   {() => <Chart points={expensivePoints()} />}
 * </ViewportLazy>
 */
export function ViewportLazy<C extends AnyComponent = AnyComponent>(
  props: ViewportLazyProps<C>,
): ReactElement {
  const {
    loader,
    componentProps,
    children,
    strategy = "all",
    fallback = null,
    errorFallback,
    onError,
    retry,
    retryDelay,
    dataActivation,
    activationRef,
    as = "div",
    timing,
    once,
    rootMargin,
    threshold,
    root,
    whenUnsupported,
    ...wrapperProps
  } = props as ViewportLazyBaseProps & {
    loader?: ComponentLoader<AnyComponent>;
    componentProps?: object;
    children?: ChildrenProps["children"];
  };

  const section = useActivation({ timing, once, rootMargin, threshold, root, whenUnsupported });
  const activation = useActivationState(section);
  const { activate, deactivate } = section;
  useImperativeHandle(activationRef, () => ({ activate, deactivate }), [activate, deactivate]);

  const preload = strategy === "render";
  // Kept for the life of the instance, because an inline `loader` is new on every render.
  const [held, setHeld] = useState(() =>
    preload && loader ? getModule(loader, { retry, retryDelay }) : null,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // A failure is not reported here: rendering the component tries again, and reports that.
    if (preload) held?.load().catch(() => {});
  }, [preload, held]);

  if (process.env.NODE_ENV !== "production" && strategy === "import" && !loader) {
    warnOnce('Strategy "import" needs a `loader`. Children are rendered immediately.');
  }

  let ready: boolean;
  if (strategy === "data" || (strategy === "import" && !loader)) ready = true;
  else ready = activation.isActive || (strategy === "import" && held !== null && !held.failed);

  // Deactivated after a failed import: let the next activation start over.
  if (!ready && held?.failed) setHeld(null);

  const placeholder =
    typeof fallback === "function" ? fallback({ activate, deactivate }) : fallback;

  let content: ReactNode = placeholder;
  if (ready) {
    let body: ReactNode;
    if (loader) {
      const module = held ?? getModule(loader, { retry, retryDelay });
      if (module !== held) setHeld(module);
      body = createElement(module.Component, componentProps);
    } else {
      body = typeof children === "function" ? children(activation) : children;
    }
    content = <Suspense fallback={placeholder}>{body}</Suspense>;
    if (errorFallback !== undefined) {
      content = (
        <ErrorBoundary
          key={attempt}
          fallback={errorFallback}
          onError={onError}
          retry={() => {
            setHeld(null);
            setAttempt((n) => n + 1);
          }}
        >
          {content}
        </ErrorBoundary>
      );
    }
  }

  if (dataActivation) {
    content = (
      <DataScope section={section} options={{ root, whenUnsupported, ...dataActivation }}>
        {content}
      </DataScope>
    );
  }

  return (
    <ActivationContext.Provider value={section}>
      {createElement(as, { ...wrapperProps, ref: section.ref }, content)}
    </ActivationContext.Provider>
  );
}

export type LazyInViewportComponent<C extends AnyComponent> = ((
  props: ComponentProps<C>,
) => ReactElement) & {
  /**
   * Imports the module ahead of activation, for example on hover. Safe to call without
   * awaiting: a failure is reported when the component renders, not as an unhandled rejection.
   */
  preload: () => Promise<void>;
};

/**
 * `React.lazy`, but the import waits until the component is near the viewport.
 * The result takes the component's own props.
 *
 * @example
 * const Reviews = lazyInViewport(() => import("./Reviews"), {
 *   fallback: <ReviewsSkeleton />,
 *   rootMargin: "400px",
 * });
 *
 * <Reviews productId={product.id} />
 */
export function lazyInViewport<C extends AnyComponent>(
  loader: ComponentLoader<C>,
  options: ViewportLazyOptions & WrapperProps = {},
): LazyInViewportComponent<C> {
  function LazyInViewport(props: ComponentProps<C>): ReactElement {
    return createElement(ViewportLazy<AnyComponent>, { ...options, loader, componentProps: props });
  }
  return Object.assign(LazyInViewport, {
    preload: () => {
      const loaded = getModule(loader, options)
        .load()
        .then(() => undefined);
      // Usually fired and forgotten (on hover): a failure must not surface as an unhandled
      // rejection. Rendering imports again, and reports there. Awaiting it still rejects.
      loaded.catch(() => {});
      return loaded;
    },
  });
}
