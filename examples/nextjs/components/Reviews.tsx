"use client";

import { useViewportQuery } from "react-viewport-lazy/query";

export default function Reviews({ productId }: { productId: string }) {
  const { data, status } = useViewportQuery(
    async ({ signal }): Promise<string[]> => {
      const response = await fetch(`/api/reviews?product=${productId}`, { signal });
      return response.json();
    },
    { deps: [productId] },
  );
  return (
    <section style={{ height: 300 }}>
      <h2>Reviews</h2>
      {status === "success" ? data?.map((text) => <p key={text}>{text}</p>) : <p>Loading</p>}
    </section>
  );
}
