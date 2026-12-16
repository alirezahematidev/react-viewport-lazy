import { act, render } from "@testing-library/react";
import { StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { ViewportLazy } from "../src";
import {
  useViewportQuery,
  type ViewportQueryOptions,
  type ViewportQueryResult,
} from "../src/query";
import { deferred } from "./helpers";
import { scrollThrough, scrollTo, settle } from "./intersection-observer";

type Fn = (context: { signal: AbortSignal }) => Promise<string> | string;

function setup(queryFn: Fn, options: ViewportQueryOptions = {}, strict = false) {
  const statuses: string[] = [];
  let result!: ViewportQueryResult<string>;
  function Section(props: { queryFn: Fn; options: ViewportQueryOptions }) {
    result = useViewportQuery(props.queryFn, { activation: {}, ...props.options });
    if (statuses.at(-1) !== result.status) statuses.push(result.status);
    return <div ref={result.ref} data-top="2000" />;
  }
  const ui = (o: ViewportQueryOptions) => <Section queryFn={queryFn} options={o} />;
  const view = render(ui(options), strict ? { wrapper: StrictMode } : {});
  return {
    statuses,
    view,
    update: (next: ViewportQueryOptions) => view.rerender(ui(next)),
    get result() {
      return result;
    },
  };
}

afterEach(() => void vi.useRealTimers());

describe("useViewportQuery", () => {
  it("runs on activation, once", async () => {
    const queryFn = vi.fn(async () => "data");
    const harness = setup(queryFn);
    await settle();
    expect(queryFn).not.toHaveBeenCalled();
    await scrollTo(1500);
    await scrollTo(0);
    await scrollTo(1500);
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(harness.statuses).toEqual(["idle", "pending", "success"]);
    expect(harness.result.data).toBe("data");
  });

  it("sends one request in Strict Mode, even when mounted active", async () => {
    const queryFn = vi.fn(async () => "data");
    const harness = setup(queryFn, { activation: { timing: "immediate" } }, true);
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(harness.result.status).toBe("success");
  });

  it("accepts synchronous functions and reports synchronous errors", async () => {
    const ok = setup(() => "sync", { activation: { timing: "immediate" } });
    const bad = setup(
      () => {
        throw new Error("sync");
      },
      { activation: { timing: "immediate" } },
    );
    await settle();
    expect(ok.result.data).toBe("sync");
    expect(bad.result).toMatchObject({ status: "error", error: new Error("sync") });
  });

  it("follows the parent section", async () => {
    const queryFn = vi.fn(async () => "data");
    function Content() {
      return <p>{useViewportQuery(queryFn).data}</p>;
    }
    const view = render(
      <ViewportLazy strategy="data" data-top="2000">
        <Content />
      </ViewportLazy>,
    );
    await settle();
    expect(queryFn).not.toHaveBeenCalled();
    await scrollTo(1500);
    expect(view.container.textContent).toBe("data");
  });

  it("holds back while disabled", async () => {
    const queryFn = vi.fn(async () => "data");
    const harness = setup(queryFn, { enabled: false });
    await scrollTo(1500);
    expect(harness.result).toMatchObject({ isActive: true, status: "idle" });
    harness.update({ enabled: true });
    await settle();
    expect(harness.result.data).toBe("data");
  });

  it("aborts on unmount and ignores the result", async () => {
    const request = deferred<string>();
    const queryFn = vi.fn<Fn>(() => request.promise);
    const harness = setup(queryFn);
    await scrollTo(1500);
    const { signal } = queryFn.mock.calls[0]![0];
    expect(signal.aborted).toBe(false);
    harness.view.unmount();
    expect(signal.aborted).toBe(true);
    request.resolve("late");
    await settle();
    expect(harness.statuses).toEqual(["idle", "pending"]);
  });

  it("aborts on deactivation and starts over on the next activation", async () => {
    const requests = [deferred<string>(), deferred<string>()];
    let calls = 0;
    const queryFn = vi.fn<Fn>(() => requests[calls++]!.promise);
    const harness = setup(queryFn, { activation: { once: false } });
    await scrollTo(1500);
    await scrollTo(0);
    expect(queryFn.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(harness.result.status).toBe("idle");
    await scrollTo(1500);
    requests[1]!.resolve("second");
    requests[0]!.resolve("first");
    await settle();
    expect(harness.result.data).toBe("second");
    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it("does not request again when reactivated after success", async () => {
    const queryFn = vi.fn(async () => "data");
    setup(queryFn, { activation: { once: false } });
    await scrollTo(1500);
    await scrollTo(0);
    await scrollTo(1500);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it("settles on a single request after rapid toggling", async () => {
    const queryFn = vi.fn<Fn>(async () => "data");
    const harness = setup(queryFn, { activation: { once: false } });
    await settle();
    await scrollThrough(1500, 0, 1500, 0, 1500);
    await settle();
    expect(harness.result.data).toBe("data");
    expect(queryFn.mock.calls.filter(([c]) => !c.signal.aborted)).toHaveLength(1);
  });

  it("discards results of previous deps, whatever order they arrive in", async () => {
    const requests: Record<string, ReturnType<typeof deferred<string>>> = {
      a: deferred(),
      b: deferred(),
    };
    let id = "a";
    const harness = setup(() => requests[id]!.promise, { deps: [id] });
    await scrollTo(1500);
    id = "b";
    harness.update({ deps: [id] });
    await settle();
    requests["b"]!.resolve("B");
    await settle();
    requests["a"]!.resolve("A");
    await settle();
    expect(harness.result.data).toBe("B");
    harness.update({ deps: ["c"] });
    expect(harness.result).toMatchObject({ data: undefined, status: "pending" });
  });

  it("discards a result that arrives between rendering new deps and their effects", async () => {
    // act() would run the effects right after the commit, and hide the gap.
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    const requests = { a: deferred<string>(), b: deferred<string>() };
    const seen: unknown[] = [];
    function Section({ id }: { id: "a" | "b" }) {
      const { data } = useViewportQuery(() => requests[id].promise, {
        deps: [id],
        activation: { timing: "immediate" },
      });
      seen.push([id, data]);
      useLayoutEffect(() => {
        if (id === "b") requests.a.resolve("A");
      }, [id]);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    const pause = () => new Promise((resolve) => setTimeout(resolve, 30));
    root.render(<Section id="a" />);
    await pause();
    root.render(<Section id="b" />);
    await pause();
    expect(seen).not.toContainEqual(["b", "A"]);
    requests.b.resolve("B");
    await pause();
    expect(seen.at(-1)).toEqual(["b", "B"]);
    root.unmount();
    await pause();
    vi.unstubAllGlobals();
  });

  it("retries according to the policy", async () => {
    vi.useFakeTimers();
    const queryFn = vi.fn<Fn>().mockRejectedValue(new Error("down"));
    const harness = setup(queryFn, { retry: 2, activation: { timing: "immediate" } });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(queryFn).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(harness.result.status).toBe("pending");
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(queryFn).toHaveBeenCalledTimes(3);
    expect(harness.result.status).toBe("error");
  });

  it("stops retrying once unmounted", async () => {
    vi.useFakeTimers();
    const queryFn = vi.fn<Fn>().mockRejectedValue(new Error("down"));
    const harness = setup(queryFn, { retry: () => true, activation: { timing: "immediate" } });
    await act(() => vi.advanceTimersByTimeAsync(0));
    harness.view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it("refetches keeping data, but not while a request is in flight", async () => {
    const second = deferred<string>();
    const queryFn = vi.fn<Fn>().mockResolvedValueOnce("one").mockReturnValueOnce(second.promise);
    const harness = setup(queryFn);
    act(() => harness.result.refetch());
    await settle();
    expect(queryFn).not.toHaveBeenCalled();
    await scrollTo(1500);
    await act(async () => harness.result.refetch());
    expect(harness.result).toMatchObject({ data: "one", status: "pending" });
    await act(async () => harness.result.refetch());
    expect(queryFn).toHaveBeenCalledTimes(2);
    second.resolve("two");
    await settle();
    expect(harness.result).toMatchObject({ data: "two", status: "success" });
  });

  it("infers the result type", () => {
    const check = () => useViewportQuery(async () => ({ id: 1 }));
    expectTypeOf<ReturnType<typeof check>["data"]>().toEqualTypeOf<{ id: number } | undefined>();
  });
});
