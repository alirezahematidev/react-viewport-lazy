"use client";

import { lazyInViewport } from "react-viewport-lazy";

export const LazyReviews = lazyInViewport(() => import("./Reviews"), {
  fallback: <p style={{ height: 300 }}>Loading reviews</p>,
  rootMargin: "300px",
});
