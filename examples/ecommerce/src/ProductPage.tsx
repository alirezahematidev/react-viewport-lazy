import { ViewportLazy, lazyInViewport } from "react-viewport-lazy";
import { Skeleton } from "./Skeleton";

// Defined once at module level, like React.lazy. Each takes its component's own props.
const Recommendations = lazyInViewport(() => import("./sections/Recommendations"), {
  fallback: <Skeleton title="Recommended for you" />,
  rootMargin: "400px",
});

const RelatedProducts = lazyInViewport(() => import("./sections/RelatedProducts"), {
  fallback: <Skeleton title="Related products" />,
  rootMargin: "400px",
});

export function ProductPage({ productId }: { productId: string }) {
  return (
    <main>
      <header className="hero">
        <h1>Trail Runner 4</h1>
        <p>A light shoe for long, wet descents.</p>
        <button>Add to cart</button>
      </header>

      {/* TanStack Query */}
      <Recommendations productId={productId} />

      {/* Code loads early, but the impression request waits until the banner is on screen. */}
      <ViewportLazy
        loader={() => import("./sections/MarketingBanner")}
        fallback={<Skeleton title="Offers" />}
        rootMargin="600px"
        dataActivation={{ timing: "visible", threshold: 0.5 }}
      />

      {/* SWR */}
      <ViewportLazy
        loader={() => import("./sections/RecentlyViewed")}
        fallback={<Skeleton title="Recently viewed" />}
        rootMargin="400px"
      />

      {/* Axios */}
      <RelatedProducts productId={productId} />

      {/* Native fetch, with loading errors handled in place */}
      <ViewportLazy
        as="section"
        aria-label="Reviews"
        loader={() => import("./sections/Reviews")}
        componentProps={{ productId }}
        fallback={<Skeleton title="Reviews" />}
        errorFallback={({ retry }) => <button onClick={retry}>Reviews failed. Try again</button>}
        retry={1}
        rootMargin="200px"
      />

      {/* Manual: nothing loads until it is asked for */}
      <ViewportLazy
        timing="manual"
        loader={() => import("./sections/SizeGuide")}
        fallback={({ activate }) => <button onClick={activate}>Show size guide</button>}
      />
    </main>
  );
}
