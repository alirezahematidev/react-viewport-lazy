import useSWR from "swr";
import { useViewportActivation } from "react-viewport-lazy";
import { ItemList, type Item } from "../ItemList";

const fetcher = async (url: string): Promise<Item[]> => (await fetch(url)).json();

export default function RecentlyViewed() {
  const { isActive } = useViewportActivation();
  const { data } = useSWR(isActive ? "/api/recently-viewed" : null, fetcher);
  return <ItemList title="Recently viewed" items={data} />;
}
