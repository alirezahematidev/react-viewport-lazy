import { useViewportQuery } from "react-viewport-lazy/query";
import { ItemList, type Item } from "../ItemList";

export default function Reviews({ productId }: { productId: string }) {
  const { data, status, refetch } = useViewportQuery(
    async ({ signal }): Promise<Item[]> => {
      const response = await fetch(`/api/reviews?product=${productId}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
    { deps: [productId], retry: 2 },
  );
  if (status === "error") return <button onClick={refetch}>Could not load reviews. Retry</button>;
  return <ItemList title="Reviews" items={data} />;
}
