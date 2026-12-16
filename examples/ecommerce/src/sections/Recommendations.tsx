import { useQuery } from "@tanstack/react-query";
import { useViewportActivation } from "react-viewport-lazy";
import { ItemList, type Item } from "../ItemList";

export default function Recommendations({ productId }: { productId: string }) {
  const { isActive } = useViewportActivation();
  const { data } = useQuery({
    queryKey: ["recommendations", productId],
    queryFn: async ({ signal }): Promise<Item[]> => {
      const response = await fetch(`/api/recommendations?product=${productId}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
    enabled: isActive,
  });
  return <ItemList title="Recommended for you" items={data} />;
}
