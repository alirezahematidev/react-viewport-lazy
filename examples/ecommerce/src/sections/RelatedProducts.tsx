import axios from "axios";
import { useViewportQuery } from "react-viewport-lazy/query";
import { ItemList, type Item } from "../ItemList";

export default function RelatedProducts({ productId }: { productId: string }) {
  const { data } = useViewportQuery(
    ({ signal }) =>
      axios
        .get<Item[]>("/api/related", { params: { product: productId }, signal })
        .then((response) => response.data),
    { deps: [productId] },
  );
  return <ItemList title="Related products" items={data} />;
}
