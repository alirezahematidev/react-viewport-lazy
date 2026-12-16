import { useViewportQuery } from "react-viewport-lazy/query";
import { ItemList, type Item } from "../ItemList";

export default function MarketingBanner() {
  const { data } = useViewportQuery(async ({ signal }): Promise<Item[]> =>
    (await fetch("/api/banners", { signal })).json(),
  );
  return <ItemList title="Offers" items={data} />;
}
