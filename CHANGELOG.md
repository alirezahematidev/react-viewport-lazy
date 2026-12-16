# Changelog

## [Unreleased]

## [0.1.1] - 2026-12-16

### Fixed

- `preload()` of a `lazyInViewport` component no longer causes an unhandled rejection when the import fails
  and nothing awaits it. Awaiting it still rejects.

## [0.1.0]

First release.

- `ViewportLazy` and `lazyInViewport`: defer rendering, imports and data until a section is near the viewport.
- `useViewportActivation`: read or create activation state.
- `react-viewport-lazy/query`: `useViewportQuery`, for one-off requests.
- `react-viewport-lazy/dom`: named targets through `data-viewport-lazy`.
