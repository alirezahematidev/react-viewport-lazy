# react-viewport-lazy

Defer rendering, code loading and data fetching until a section of the page is near the viewport.

- Works with TanStack Query, SWR, Axios, `fetch` or any hook: you get a boolean, you decide what waits for it.
- One shared `IntersectionObserver` per configuration, however many sections there are.
- Activating one section never re-renders another.
- React 18 and 19, server rendering, Strict Mode. No dependencies. 2.6 kB for the main entry, brotlied.

```sh
npm install react-viewport-lazy
```

## Quick start

```tsx
import { ViewportLazy } from "react-viewport-lazy";

<ViewportLazy
  loader={() => import("./Reviews")}
  componentProps={{ productId }}
  fallback={<ReviewsSkeleton />}
  rootMargin="400px"
/>;
```

Nothing in `./Reviews` is downloaded until the section is within 400px of the viewport.

If you use a component in several places, define it once, as you would with `React.lazy`. It then takes
its own props, fully typed:

```tsx
import { lazyInViewport } from "react-viewport-lazy";

const Reviews = lazyInViewport(() => import("./Reviews"), {
  fallback: <ReviewsSkeleton />,
  rootMargin: "400px",
});

<Reviews productId={productId} />;
```

**Give the fallback the size of the content.** Empty sections have no height, so they all sit near the
viewport at once and all activate together. A sized fallback also prevents layout shift.

### Fetch data on activation

Inside a section, `useViewportActivation()` tells you whether it is active:

```tsx
import { useQuery } from "@tanstack/react-query";
import { useViewportActivation } from "react-viewport-lazy";

function ProductSection() {
  const { isActive } = useViewportActivation();
  const { data } = useQuery({ queryKey: ["products"], queryFn: fetchProducts, enabled: isActive });
  return <ProductList products={data} />;
}
```

### Deferring rendering is not code splitting

```tsx
import { Chart } from "./Chart"; // in your bundle, whatever happens below

<ViewportLazy fallback={<ChartSkeleton />}>
  {() => <Chart points={expensivePoints()} />}
</ViewportLazy>;
```

With children, only the rendering is deferred. `Chart` was imported statically, so users download it
either way. To defer the download as well, use `loader` with a dynamic `import()`.

## What to defer, and when

`strategy` is what waits for activation:

| Strategy          | Import        | Render        | On leaving, with `once={false}`           |
| ----------------- | ------------- | ------------- | ----------------------------------------- |
| `"all"` (default) | on activation | on activation | unmounts                                  |
| `"render"`        | on mount      | on activation | unmounts                                  |
| `"import"`        | on activation | once loaded   | stays mounted, `isActive` becomes `false` |
| `"data"`          | on mount      | on mount      | stays mounted, `isActive` becomes `false` |

`timing` is when activation happens:

| Timing               | Activates                                               |
| -------------------- | ------------------------------------------------------- |
| `"nearby"` (default) | within `rootMargin` of the viewport, `200px` unless set |
| `"visible"`          | when it enters the viewport                             |
| `"manual"`           | when you call `activate()`                              |
| `"immediate"`        | on the first render, including on the server            |

Code and data can have their own timing. This loads the component early, but holds its requests back
until it is on screen:

```tsx
<ViewportLazy
  loader={() => import("./Banner")}
  rootMargin="600px"
  dataActivation={{ timing: "visible" }}
/>
```

## Documentation

- [API reference](./docs/api.md)
- [Recipes](./docs/recipes.md): TanStack Query, SWR, Axios, `fetch`, manual activation, scroll containers, Next.js, DOM attributes
- [Architecture](./docs/architecture.md): how it works, and the edge cases it handles
- [E-commerce example](./examples/ecommerce) and [Next.js example](./examples/nextjs)

## Performance

What you gain comes from the work you defer, not from the library being faster than a hook you would write
yourself. With 1000 sections in Chrome, it creates 1 observer instead of 1000. Activation latency and time
spent scrolling are about the same as with one observer per component. Mounting costs roughly
2 µs and 2 KB of memory more per section than a minimal hand-written hook.
See the [full results](./benchmarks/RESULTS.md), or run `pnpm build && pnpm bench`.

## Browser support

Any browser React supports. Without `IntersectionObserver`, sections activate on mount; set
`whenUnsupported="ignore"` to wait for `activate()` instead.

## Contributing

```sh
pnpm install
pnpm check          # format, lint, types, tests on React 18 and 19, build, size, package
pnpm test:browser   # runs the examples in your installed Chrome
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the details. Report vulnerabilities privately, as described in
[SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
