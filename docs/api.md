# API reference

| Entry                       | Exports                                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `react-viewport-lazy`       | `ViewportLazy`, `lazyInViewport`, `useViewportActivation`                                                                  |
| `react-viewport-lazy/query` | `useViewportQuery`                                                                                                         |
| `react-viewport-lazy/dom`   | `useViewportTarget`, `scanViewportTargets`, `registerViewportTarget`, `activateViewportTarget`, `deactivateViewportTarget` |

## Activation options

Accepted by everything below.

| Option            | Default      |                                                                                                    |
| ----------------- | ------------ | -------------------------------------------------------------------------------------------------- |
| `timing`          | `"nearby"`   | `"nearby"`, `"visible"`, `"manual"` or `"immediate"`                                               |
| `once`            | `true`       | Stay active after the first activation. With `false`, leaving deactivates.                         |
| `rootMargin`      | `"200px"`    | Distance at which to activate. A CSS-like string, or a number of pixels. Ignored with `"visible"`. |
| `threshold`       | `0`          | Fraction of the element, 0 to 1, that must be inside the area.                                     |
| `root`            | viewport     | Scroll container: a ref object (preferred) or an element.                                          |
| `whenUnsupported` | `"activate"` | Without `IntersectionObserver`: `"activate"` on mount, or `"ignore"`.                              |

A `threshold` above 0 cannot be reached by an element much taller than the viewport. For long sections
leave it at 0.

## `<ViewportLazy>`

Takes the activation options, plus:

| Prop                  |                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `loader`              | `() => import("./X")`. The module needs a default export, as with `React.lazy`.                                             |
| `componentProps`      | Props for the loaded component. Required if the component has required props.                                               |
| `children`            | Instead of `loader`: content, or a function called once active.                                                             |
| `strategy`            | `"all"` (default), `"render"`, `"import"` or `"data"`.                                                                      |
| `fallback`            | Shown until the content is ready. A node, or a function that receives `{ activate, deactivate }`.                           |
| `errorFallback`       | Shown on failure. A node, or a function that receives `{ error, retry }`. Without it, errors go to your own error boundary. |
| `onError`             | Called with each error `errorFallback` handles.                                                                             |
| `retry`, `retryDelay` | Automatic attempts to import. See [retries](#retries).                                                                      |
| `dataActivation`      | Separate activation options for hooks inside the content.                                                                   |
| `activationRef`       | Ref that receives `{ activate, deactivate }`.                                                                               |
| `as`                  | Wrapper element. Defaults to `"div"`.                                                                                       |

Everything else (`className`, `style`, `id`, `aria-*`…) goes to the wrapper, which is the element observed.

An inline `loader` is fine: the first one is kept for the life of the component.

## `lazyInViewport(loader, options?)`

Returns a component that takes the loaded component's props. `options` are the `ViewportLazy` props, without
`loader`, `componentProps`, `children` and `activationRef`. Call it at module level.

`Component.preload()` imports the module ahead of time, for example on hover.

On React 18, `ref` is not forwarded. On React 19 it is an ordinary prop, so it is.

## `useViewportActivation(options?)`

```ts
const { isActive, isVisible, isIntersecting, ref, activate, deactivate } = useViewportActivation();
```

| Field            |                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| `isActive`       | Whether deferred work should run.                                                                        |
| `isIntersecting` | Whether the element is inside the activation area: the root plus `rootMargin`.                           |
| `isVisible`      | Whether the element is inside the root itself.                                                           |
| `ref`            | Attach to the element to observe.                                                                        |
| `activate()`     | Activate now. With `once: false`, lasts until the element enters and leaves the area, or `deactivate()`. |
| `deactivate()`   | Deactivate. Needs `once: false`.                                                                         |

- **Without options, inside a `ViewportLazy`**, it returns that section's state. `ref` is ignored.
- **With options, or outside any section**, it creates its own activation. Attach `ref`, or pass
  `target` (an element or ref object) to observe something else. `{}` counts as options.

Your component re-renders only for the booleans it reads. Reading `isVisible` adds an observation, so take
only what you need.

## `useViewportQuery(queryFn, options?)`

```ts
const { data, error, status, refetch, isActive, ref, activate, deactivate } = useViewportQuery(
  ({ signal }) => fetch(url, { signal }).then((response) => response.json()),
  { deps: [url], retry: 2 },
);
```

| Option                | Default        |                                                                                   |
| --------------------- | -------------- | --------------------------------------------------------------------------------- |
| `deps`                | `[]`           | Values the query depends on. A change aborts, discards the result and runs again. |
| `enabled`             | `true`         | Hold the query back even when active.                                             |
| `retry`, `retryDelay` | `0`            | See [retries](#retries).                                                          |
| `activation`          | parent section | Activation options, to observe an element of its own through `ref`.               |

`status` is `"idle"`, `"pending"`, `"success"` or `"error"`. The signal is aborted on unmount, on
deactivation and when `deps` change. A query aborted by deactivation runs again on the next activation;
one that finished does not.

There is no cache and no deduplication between components. If you need those, use a data-fetching library
with `isActive`.

## DOM targets

| Function                                        |                                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `useViewportTarget(id)`                         | Follow a named target. Same fields as `useViewportActivation`, without `ref`.                                    |
| `scanViewportTargets(container?, options?)`     | Register every `data-viewport-lazy` element inside. `watch: true` also follows later changes. Returns a cleanup. |
| `registerViewportTarget(id, element, options?)` | Register one element. Returns a cleanup.                                                                         |
| `activateViewportTarget(id)`                    | Returns `false` if nothing uses that name.                                                                       |
| `deactivateViewportTarget(id)`                  | Same. Needs `once: false`.                                                                                       |

Names are unique. A second element with a name in use is ignored, with a warning in development.

## Retries

- `retry`: number of extra attempts, or `(failureCount, error) => boolean`. Defaults to 0.
- `retryDelay`: milliseconds, or `(failureCount) => milliseconds`. Defaults to 1s, 2s, 4s… up to 30s.

Some browsers remember that a native `import()` failed and return the same failure for that URL until the page
reloads. Retrying cannot help there, so consider offering a reload in `errorFallback`.
