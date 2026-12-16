import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import useSWR, { SWRConfig } from "swr";
import { ViewportLazy, useViewportActivation } from "../src";
import { useViewportQuery } from "../src/query";
import { scrollTo, settle } from "./intersection-observer";

const fetcher = vi.fn(async () => "products");
afterEach(() => void fetcher.mockClear());

function TanStack() {
  const { isActive } = useViewportActivation();
  return <p>{useQuery({ queryKey: ["products"], queryFn: fetcher, enabled: isActive }).data}</p>;
}

function Swr() {
  const { isActive } = useViewportActivation();
  return <p>{useSWR(isActive ? "/products" : null, fetcher).data}</p>;
}

function NativeFetch() {
  const { data } = useViewportQuery(({ signal }) =>
    fetch("/products", { signal }).then((response) => response.text()),
  );
  return <p>{data}</p>;
}

it.each([
  ["TanStack Query", TanStack],
  ["SWR", Swr],
  ["fetch", NativeFetch],
])("gates %s until activation", async (_name, Content) => {
  vi.stubGlobal("fetch", async () => new Response(await fetcher()));
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <SWRConfig value={{ provider: () => new Map() }}>
        <ViewportLazy strategy="data" data-top="2000">
          <Content />
        </ViewportLazy>
      </SWRConfig>
    </QueryClientProvider>,
  );
  await settle();
  expect(fetcher).not.toHaveBeenCalled();
  await scrollTo(1500);
  await vi.waitFor(async () => {
    await settle();
    expect(view.container.textContent).toBe("products");
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  client.clear();
  vi.unstubAllGlobals();
});
