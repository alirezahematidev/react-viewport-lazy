# Recipes

1. [Lazy rendering](#1-lazy-rendering)
2. [Dynamic imports](#2-dynamic-imports)
3. [TanStack Query](#3-tanstack-query)
4. [SWR](#4-swr)
5. [Axios](#5-axios)
6. [Native fetch](#6-native-fetch)
7. [An e-commerce page](#7-an-e-commerce-page)
8. [Manual activation](#8-manual-activation)
9. [Scroll containers](#9-scroll-containers)
10. [Next.js](#10-nextjs)
11. [DOM data attributes](#11-dom-data-attributes)
12. [Effects and computations](#12-effects-and-computations)
13. [Repeated activation](#13-repeated-activation)
14. [Testing your components](#14-testing-your-components)

## 1. Lazy rendering

```tsx
<ViewportLazy fallback={<ChartSkeleton />}>
  {() => <Chart points={expensivePoints()} />}
</ViewportLazy>
```

The function runs only once active, so `expensivePoints()` waits too. With `<Chart />` as a plain child,
its props would be computed right away. `Chart` itself is still in your bundle.

## 2. Dynamic imports

```tsx
<ViewportLazy
  loader={() => import("./Reviews")}
  componentProps={{ productId }}
  fallback={<ReviewsSkeleton />}
  retry={2}
  errorFallback={({ retry }) => <button onClick={retry}>Could not load reviews. Try again</button>}
/>
```

For a named export: `loader={() => import("./Reviews").then((m) => ({ default: m.Reviews }))}`.

## 3. TanStack Query

```tsx
function Recommendations() {
  const { isActive } = useViewportActivation();
  const { data } = useQuery({
    queryKey: ["recommendations"],
    queryFn: ({ signal }) => fetchRecommendations({ signal }),
    enabled: isActive,
  });
  return <ProductList products={data} />;
}
```

If `Recommendations` is inside a `ViewportLazy` with the default strategy, it mounts only when active, so
`enabled` is already satisfied. You need it with `strategy="data"`, with `dataActivation`, or when the
section stays mounted.

In development, Strict Mode makes TanStack Query send a request twice if it mounts enabled and `queryFn`
uses `signal`. That is its normal behavior, and does not happen in production.

## 4. SWR

```tsx
const { isActive } = useViewportActivation();
const { data } = useSWR(isActive ? "/api/recently-viewed" : null, fetcher);
```

## 5. Axios

```tsx
import { useViewportQuery } from "react-viewport-lazy/query";

const { data } = useViewportQuery(
  ({ signal }) =>
    axios
      .get<Product[]>("/api/related", { params: { id }, signal })
      .then((response) => response.data),
  { deps: [id] },
);
```

## 6. Native fetch

```tsx
const { data, status, refetch } = useViewportQuery(
  async ({ signal }) => {
    const response = await fetch(`/api/reviews/${id}`, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as Review[];
  },
  { deps: [id], retry: 2 },
);
```

It works outside a `ViewportLazy` as well, observing an element of its own:

```tsx
const { ref, data } = useViewportQuery(loadStats, { activation: { rootMargin: "300px" } });
return <section ref={ref}>{data && <Stats {...data} />}</section>;
```

## 7. An e-commerce page

[`examples/ecommerce`](../examples/ecommerce) is a complete product page with recommendations, recently viewed
products, related products, reviews and a marketing banner. Each section loads its own code and data, and
each uses a different data library. Run it with `pnpm example:ecommerce` and watch the network panel while
you scroll.

```tsx
<ProductDetails id={id} />
<Recommendations productId={id} />
<ViewportLazy
  loader={() => import("./MarketingBanner")}
  fallback={<BannerSkeleton />}
  rootMargin="600px"
  dataActivation={{ timing: "visible", threshold: 0.5 }}
/>
<RecentlyViewed />
<RelatedProducts productId={id} />
<Reviews productId={id} />
```

## 8. Manual activation

From the fallback:

```tsx
<ViewportLazy
  timing="manual"
  loader={() => import("./SizeGuide")}
  fallback={({ activate }) => <button onClick={activate}>Show size guide</button>}
/>
```

From anywhere else:

```tsx
const reviews = useRef<ActivationControls>(null);

<button onClick={() => reviews.current?.activate()}>Load reviews now</button>
<ViewportLazy activationRef={reviews} loader={() => import("./Reviews")} />
```

`activate()` works with every timing, so this section still loads by itself when it is near.

## 9. Scroll containers

Margins apply only to the observer's root. Inside a scrolling element, pass it as `root`, or content is
detected only when it is actually scrolled into view.

```tsx
const list = useRef<HTMLDivElement>(null);

<div ref={list} style={{ height: 400, overflow: "auto" }}>
  <ViewportLazy root={list} rootMargin="200px" fallback={<RowSkeleton />}>
    <Row />
  </ViewportLazy>
</div>;
```

Pass the ref object rather than `list.current`, which is `null` on the first render.

## 10. Next.js

The package is marked `"use client"`. Server Components can render `ViewportLazy` with elements as children:

```tsx
// app/page.tsx
<ViewportLazy fallback={<SpecsSkeleton />}>
  <Specs />
</ViewportLazy>
```

`Specs` still runs on the server, and its output is part of the page payload. Only showing it is deferred.

Functions cannot cross from server to client, so `loader` and function children belong in a Client Component:

```tsx
// components/LazyReviews.tsx
"use client";
import { lazyInViewport } from "react-viewport-lazy";

export const LazyReviews = lazyInViewport(() => import("./Reviews"), {
  fallback: <ReviewsSkeleton />,
});
```

The server renders the fallback, and hydration matches it. Deferred content is therefore **not in the
HTML**. For content that search engines must see, or that is above the fold, use `timing="immediate"` or
`strategy="data"`, or leave it out of `ViewportLazy`. No query runs on the server.

The Page Router works the same way, without `"use client"`. See [`examples/nextjs`](../examples/nextjs).

## 11. DOM data attributes

For markup React does not control, such as HTML from a CMS:

```html
<div data-viewport-lazy="products"></div>
```

```tsx
import { scanViewportTargets, useViewportTarget } from "react-viewport-lazy/dom";

function Products() {
  const { isActive } = useViewportTarget("products");
  return isActive ? <ProductList /> : null;
}

// Once, where your app starts. The cleanup unregisters everything.
useEffect(() => scanViewportTargets(document, { rootMargin: "400px", watch: true }), []);
```

The document is queried once. With `watch`, only added elements are searched after that. Leave it out if
the markup never changes.

## 12. Effects and computations

```tsx
const { isActive } = useViewportActivation();

useEffect(() => {
  if (!isActive) return;
  const map = createMap(element.current);
  return () => map.destroy();
}, [isActive]);

const layout = useMemo(() => (isActive ? computeLayout(nodes) : null), [isActive, nodes]);
```

## 13. Repeated activation

```tsx
<ViewportLazy once={false} strategy="import" loader={() => import("./LiveTicker")} />
```

`strategy="import"` keeps the ticker mounted and turns `isActive` off while it is away, so it can pause. With
the default strategy it would unmount, lose its state, and shift the layout if the fallback has
another size.

## 14. Testing your components

jsdom has no `IntersectionObserver`, so sections activate on mount and tests see the content without any setup. To
test the deferred state, use `timing="manual"`, or mock `IntersectionObserver`.
