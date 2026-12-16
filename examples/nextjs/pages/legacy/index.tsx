import Head from "next/head";
import { LazyReviews } from "../../components/LazyReviews";

export default function LegacyPage() {
  return (
    <main>
      <Head>
        <link rel="icon" href="data:," />
      </Head>
      <h1>Page Router</h1>
      <div style={{ height: "150vh" }}>Scroll down</div>
      <LazyReviews productId="42" />
    </main>
  );
}
