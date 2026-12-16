import { ViewportLazy } from "react-viewport-lazy";
import { LazyReviews } from "../components/LazyReviews";

// A Server Component. It can render ViewportLazy directly with elements as children,
// but a `loader` is a function, so that has to live in a Client Component.
export default function Page() {
  return (
    <main>
      <h1>App Router</h1>
      <div style={{ height: "150vh" }}>Scroll down</div>
      <LazyReviews productId="42" />
      <ViewportLazy fallback={<p style={{ height: 300 }}>Loading specifications</p>}>
        <p style={{ height: 300 }}>Specifications, rendered on the server and shown when near</p>
      </ViewportLazy>
    </main>
  );
}
