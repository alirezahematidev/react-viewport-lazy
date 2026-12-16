# Architecture

```
observer.ts                 shares IntersectionObservers, knows nothing about React
activation.ts               state of one section, as a bitmask with subscribers
use-viewport-activation.ts  connects an activation to React
viewport-lazy.tsx           Suspense, errors and strategies, on top of the above
use-viewport-query.ts       optional, /query
dom-targets.ts              optional, /dom
```

## Decisions

**Context carries the activation, not its state.** The context value never changes. Each consumer subscribes to
the one activation it uses, through `useSyncExternalStore`, so there is nothing that could re-render the
consumers of another section.

**Reads are tracked.** `isActive`, `isVisible` and `isIntersecting` are getters that record what a component
uses. Snapshots stay equal until one of those changes. `isVisible` also needs an observation without
`rootMargin`, which is only made if somebody reads it.

**Observers are pooled** by root, margin and threshold, and disconnected when the last element leaves. After a
`once` activation an element is no longer observed.

## Lifecycle edge cases

| Situation                                                          | Handling                                                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| A `root` ref attaches after its children's refs                    | Observation starts in an effect, when all refs of the commit are set. Elements that appear later are picked up in a microtask. |
| Strict Mode mounts, unmounts and mounts again                      | Connecting is reversible. Queries start in a microtask, so the first mount is cancelled before it sends anything.              |
| A second observation of the same element                           | Browsers report the initial state once per element, so the last known state is replayed.                                       |
| `isIntersecting` is true below the threshold                       | The ratio is checked too.                                                                                                      |
| Enter and exit arrive in one batch                                 | Entries are handled in order. `once` activates if the element was inside at any point.                                         |
| `activate()` is called while outside the area, with `once: false`  | The activation is marked as forced, so an "outside" report does not undo it. Entering the area clears the mark.                |
| The observed element is removed                                    | Counts as leaving.                                                                                                             |
| An inline `loader` changes on every render                         | The first is kept.                                                                                                             |
| `React.lazy` remembers a failed import forever                     | A failed module is dropped. A retry, or the next activation, creates a new one.                                                |
| A response arrives after unmount, deactivation or a `deps` change  | Every run has its own `AbortController`. Results of aborted runs are ignored, even if the function does not use the signal.    |
| A response arrives after new `deps` rendered, before their effects | State records which `deps` it is for, and a result for other `deps` is dropped.                                                |
| A component sets state while rendering, on React 18                | `useSyncExternalStore` would lose track of its snapshot. A new `getSnapshot` per render avoids it.                             |

## Server rendering

Modules touch no browser API when loaded. Observation and queries start in effects, which do not run on the
server. The server snapshot is the initial state, and hydration uses it as well, so the first client render
always matches.

## Testing

- **Unit tests** run in jsdom on React 18 and 19. The mocked `IntersectionObserver` computes geometry, so margins,
  thresholds and roots are tested rather than assumed. After every test, no observer may be left.
- **Browser tests** run the built package in Chrome, inside both example apps: real chunks, requests and
  hydration.
- **React 18** comes from `compat/react-18`, a workspace package, so that every library that peers on React
  resolves to the right version.
